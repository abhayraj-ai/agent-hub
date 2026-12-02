import { hubGateway } from "@/lib/hub";
import { signedInUserId } from "@/lib/platform/auth";
import { ownerUserIds, platformReady } from "@/lib/platform/config";
import { randomUUID } from "node:crypto";
import { billingSettings } from "@/lib/platform/billing";
import { applyCredits, creditBalance } from "@/lib/platform/store";
import { isOwnerRequest, isSameOrigin } from "@/lib/studio/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Runs one tool for the signed-in owner. Confirmation-required tools return their token first. */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return Response.json({ error: "Cross-site request refused." }, { status: 403 });
  // Owners run free. Signed-in users pay a flat number of credits per successful run.
  let payer: string | null = null;
  if (!isOwnerRequest(request)) {
    const userId = await signedInUserId();
    if (!userId || !ownerUserIds().has(userId)) {
      if (!userId || !platformReady().ready) return Response.json({ error: "Sign in to run tools." }, { status: 401 });
      if ((await creditBalance(userId)) < Math.max(1, billingSettings().builtInToolCredits)) {
        return Response.json({ error: "You're out of credits. Buy more on the Billing page." }, { status: 402 });
      }
      payer = userId;
    }
  }

  const body = (await request.json().catch(() => null)) as { tool?: unknown; arguments?: unknown } | null;
  if (!body || typeof body.tool !== "string" || (body.arguments !== undefined && (typeof body.arguments !== "object" || body.arguments === null || Array.isArray(body.arguments)))) {
    return Response.json({ error: "Send { tool, arguments }." }, { status: 400 });
  }
  const started = Date.now();
  const result = await hubGateway().callTool(body.tool, (body.arguments ?? {}) as Record<string, unknown>);
  const awaitingConfirmation = (result.structuredContent as { status?: string } | undefined)?.status === "confirmation_required";
  const credits = billingSettings().builtInToolCredits;
  if (payer && credits > 0 && !result.isError && !awaitingConfirmation) {
    await applyCredits(payer, -credits, "usage_tool", `console:${randomUUID()}`, { tool: body.tool });
  }
  return Response.json({ result, ms: Date.now() - started }, { headers: { "Cache-Control": "no-store" } });
}
