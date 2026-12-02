import { jsonError, noStore, requireUser, storeFailure } from "@/lib/platform/http";
import { onboard, OnboardError } from "@/lib/platform/onboard";
import { ProbeError } from "@/lib/platform/probe";
import { getVisibleAgent, listMyAgents, takeQuota } from "@/lib/platform/store";
import { UnsafeUrlError } from "@/lib/platform/url-guard";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({ authValue: z.string().max(4000).optional() }).default({});

/**
 * Adds a published agent to the caller's own agents. Secrets never travel with
 * it: if the original needs auth, the caller supplies their own value.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const userId = await requireUser(request, { write: true });
  if (userId instanceof Response) return userId;
  const { id } = await params;
  const body = Body.safeParse(await request.json().catch(() => ({})));
  if (!body.success) return jsonError("Check the form.", 400);
  try {
    const source = await getVisibleAgent(id, userId);
    if (!source || source.visibility !== "public" || source.kind === "plugin") return jsonError("That agent can't be added.", 404);
    if (!(await takeQuota(userId, "onboard", 40))) return jsonError("You've added a lot of agents today. Try again tomorrow.", 429);
    const existing = new Set((await listMyAgents(userId)).map((agent) => agent.slug));
    const common = { name: source.name, description: source.description };
    const agent =
      source.kind === "skill"
        ? await onboard(userId, { kind: "skill", ...common, markdown: source.skillMarkdown ?? "" }, existing)
        : source.kind === "mcp"
          ? await onboard(userId, { kind: "mcp", ...common, endpoint: source.endpoint!, authHeader: source.authHeader ?? "Authorization", authValue: body.data.authValue }, existing)
          : await onboard(
              userId,
              { kind: "subagent", ...common, endpoint: source.endpoint!, protocol: source.protocol ?? "a2a", authHeader: source.authHeader ?? "Authorization", authValue: body.data.authValue },
              existing,
            );
    return Response.json({ agent: { id: agent.id } }, { status: 201, headers: noStore });
  } catch (error) {
    if (error instanceof OnboardError || error instanceof ProbeError || error instanceof UnsafeUrlError) return jsonError(error.message, 422);
    return storeFailure(error);
  }
}
