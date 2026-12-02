import { jsonError, noStore, requireUser, storeFailure } from "@/lib/platform/http";
import { onboard, OnboardError } from "@/lib/platform/onboard";
import { ProbeError } from "@/lib/platform/probe";
import { DuplicateError, listMyAgents, takeQuota } from "@/lib/platform/store";
import { AgentInput } from "@/lib/platform/types";
import { UnsafeUrlError } from "@/lib/platform/url-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: Request): Promise<Response> {
  const userId = await requireUser(request, { write: false });
  if (userId instanceof Response) return userId;
  try {
    return Response.json({ agents: (await listMyAgents(userId)).map(({ ownerId: _o, ...agent }) => (void _o, agent)) }, { headers: noStore });
  } catch (error) {
    return storeFailure(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  const userId = await requireUser(request, { write: true });
  if (userId instanceof Response) return userId;
  const parsed = AgentInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return Response.json({ error: issue?.message ?? "Check the form.", field: issue?.path.join(".") }, { status: 400, headers: noStore });
  }
  try {
    if (!(await takeQuota(userId, "onboard", 40))) return jsonError("You've added a lot of agents today. Try again tomorrow.", 429);
    const existing = new Set((await listMyAgents(userId)).map((agent) => agent.slug));
    const agent = await onboard(userId, parsed.data, existing);
    return Response.json({ agent: { id: agent.id, name: agent.name, kind: agent.kind } }, { status: 201, headers: noStore });
  } catch (error) {
    if (error instanceof OnboardError || error instanceof ProbeError || error instanceof UnsafeUrlError || error instanceof DuplicateError) {
      return jsonError(error.message, 422);
    }
    return storeFailure(error);
  }
}
