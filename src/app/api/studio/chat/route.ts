import { toBaseMessages, toUIMessageStream } from "@ai-sdk/langchain";
import { awaitAllCallbacks } from "@langchain/core/callbacks/promises";
import { HumanMessage } from "@langchain/core/messages";
import { Command } from "@langchain/langgraph";
import { createUIMessageStreamResponse, type UIMessage } from "ai";
import { after } from "next/server";
import { signedInUserId } from "@/lib/platform/auth";
import { ownerUserIds, platformReady } from "@/lib/platform/config";
import { billingSettings } from "@/lib/platform/billing";
import { createMeter, ensureSignupGrant } from "@/lib/platform/credits";
import { CHATS_PER_DAY } from "@/lib/platform/limits";
import { findModel } from "@/lib/platform/models";
import { buildModel, buildOrchestrator, buildToolbox, chatCheckpointer } from "@/lib/platform/orchestrator";
import { creditBalance, listMyAgents, takeQuota } from "@/lib/platform/store";
import type { UserAgent } from "@/lib/platform/types";
import { CHAT_LIMITS, DailyCounter } from "@/lib/studio/limits";
import { isOwnerRequest, isSameOrigin } from "@/lib/studio/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Backstop for the hub-token owner path, which has no per-user quota row. */
const ownerDaily = new DailyCounter();

type ApprovalPart = { type: string; state?: string; approval?: { id: string; approved?: boolean; reason?: string } };

/** The user's answers to a paused run, in the order the tools were requested. */
function approvalDecisions(messages: UIMessage[]) {
  const last = messages.at(-1);
  if (!last || last.role !== "assistant") return null;
  const answered = (last.parts as ApprovalPart[]).filter((part) => part.state === "approval-responded" && part.approval);
  if (answered.length === 0) return null;
  return answered.map((part) =>
    part.approval!.approved
      ? { type: "approve" as const }
      : { type: "reject" as const, message: part.approval!.reason || "The user declined this action. Do not retry it; offer another way." },
  );
}

function json(error: string, status: number) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return json("Cross-site request refused.", 403);
  if (process.env.STUDIO_CHAT_ENABLED === "false") return json("The chat is switched off on this deployment.", 503);

  // Who is asking: the hub owner (token session or listed Clerk user), or a signed-in user.
  const tokenOwner = isOwnerRequest(request);
  const clerkUser = platformReady().ready ? await signedInUserId() : null;
  const owner = tokenOwner || Boolean(clerkUser && ownerUserIds().has(clerkUser));
  const userId = clerkUser ?? (tokenOwner ? "owner" : null);
  if (!userId) return json("Sign in to use the chat.", 401);

  const raw = await request.text();
  if (raw.length > CHAT_LIMITS.maxRequestBytes) return json("This conversation is too long. Start a new chat.", 413);
  const body = JSON.parse(raw) as { id?: string; messages?: UIMessage[]; model?: string };
  const messages = body.messages;
  if (!Array.isArray(messages) || messages.length === 0) return json("No messages.", 400);
  if (messages.length > CHAT_LIMITS.maxMessages) return json(`Chats are limited to ${CHAT_LIMITS.maxMessages} messages. Start a new chat.`, 413);
  const chatId = typeof body.id === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(body.id) ? body.id : null;
  if (!chatId) return json("Missing chat id.", 400);

  const decisions = approvalDecisions(messages);
  const hasAccount = Boolean(clerkUser);

  // Models run on the hub's AI Gateway account; users pay in credits, owners don't.
  const model = await findModel(typeof body.model === "string" ? body.model : undefined);
  if (!model) return json("No model is available right now. Try again in a minute.", 503);
  const payer = owner ? null : clerkUser!;

  if (!decisions) {
    if (owner) {
      if (!ownerDaily.tryTake(CHAT_LIMITS.requestsPerDay)) return json("Today's chat limit is reached. It resets at midnight UTC.", 429);
    } else {
      await ensureSignupGrant(payer!);
      if ((await creditBalance(payer!)) < billingSettings().minCreditsToStart) {
        return json("You're out of credits. Buy more on the Billing page to keep chatting.", 402);
      }
      if (!(await takeQuota(payer!, "chat", CHATS_PER_DAY))) return json("You've reached today's chat limit.", 429);
    }
  }

  const meter = createMeter(payer, model);
  const userAgents: UserAgent[] = hasAccount ? await listMyAgents(clerkUser!) : [];
  const toolbox = await buildToolbox({ userAgents, meter: payer ? meter : undefined });

  let chatModel;
  try {
    chatModel = await buildModel(model.id);
  } catch (error) {
    return json(error instanceof Error ? error.message : "No model is available.", 503);
  }
  const agent = await buildOrchestrator(chatModel, toolbox, meter, model.id);

  const threadId = `${userId}:${chatId}`;
  const config = { configurable: { thread_id: threadId } };
  let input: unknown;
  if (decisions) {
    input = new Command({ resume: { decisions } });
  } else {
    const checkpoint = await (await chatCheckpointer()).getTuple(config);
    const last = messages.at(-1)!;
    const text = last.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
    // The thread already holds the history; otherwise (new chat, or memory lost on a cold start) send all of it.
    input = { messages: checkpoint ? [new HumanMessage(text)] : await toBaseMessages(messages) };
  }

  after(() => awaitAllCallbacks());

  const stream = await agent.stream(input as never, {
    configurable: { ...config.configurable, user_kind: owner ? "owner" : "user", model: model.id },
    streamMode: ["values", "messages", "custom"],
    recursionLimit: 40,
    signal: request.signal,
  });

  return createUIMessageStreamResponse({
    stream: toUIMessageStream(stream as never, {
      onError: (error) => console.error(JSON.stringify({ event: "chat_stream_error", error: error instanceof Error ? error.message : String(error) })),
    }),
  });
}
