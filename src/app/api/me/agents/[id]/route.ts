import { jsonError, noStore, requireUser, storeFailure } from "@/lib/platform/http";
import { ProbeError, probeA2a, probeMcp } from "@/lib/platform/probe";
import { agentSecret, deleteAgent, getOwnAgent, takeQuota, updateAgent } from "@/lib/platform/store";
import { PatchInput } from "@/lib/platform/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

type Params = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, { params }: Params): Promise<Response> {
  const userId = await requireUser(request, { write: true });
  if (userId instanceof Response) return userId;
  const { id } = await params;
  const parsed = PatchInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the form.", 400);
  try {
    const agent = await getOwnAgent(id, userId);
    if (!agent) return jsonError("Agent not found.", 404);
    const { refresh, ...patch } = parsed.data;
    if (refresh && agent.endpoint) {
      if (!(await takeQuota(userId, "probe", 120))) return jsonError("You've run a lot of connection tests today. Try again tomorrow.", 429);
      const secret = await agentSecret(agent);
      try {
        const result =
          agent.protocol === "a2a" ? await probeA2a(agent.endpoint, agent.authHeader, secret) : await probeMcp(agent.endpoint, agent.authHeader, secret);
        await updateAgent(id, userId, { tools: result.tools, status: "ok", statusDetail: null });
      } catch (error) {
        await updateAgent(id, userId, { status: "error", statusDetail: error instanceof ProbeError ? error.message : "Check failed." });
      }
    }
    const updated = await updateAgent(id, userId, patch);
    return Response.json({ agent: updated && { id: updated.id, visibility: updated.visibility, status: updated.status, statusDetail: updated.statusDetail } }, { headers: noStore });
  } catch (error) {
    return storeFailure(error);
  }
}

export async function DELETE(request: Request, { params }: Params): Promise<Response> {
  const userId = await requireUser(request, { write: true });
  if (userId instanceof Response) return userId;
  const { id } = await params;
  try {
    return (await deleteAgent(id, userId)) ? new Response(null, { status: 204 }) : jsonError("Agent not found.", 404);
  } catch (error) {
    return storeFailure(error);
  }
}
