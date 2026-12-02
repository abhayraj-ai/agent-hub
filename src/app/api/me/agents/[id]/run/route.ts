import { jsonError, noStore, requireUser, storeFailure } from "@/lib/platform/http";
import { callUserTool } from "@/lib/platform/remote";
import { getOwnAgent, takeQuota } from "@/lib/platform/store";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const Body = z.object({
  tool: z.string().min(1).max(128),
  arguments: z.record(z.string(), z.unknown()).default({}),
  confirmed: z.boolean().default(false),
});

/** Runs one tool of the caller's own agent. Tools not marked read-only need explicit confirmation. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const userId = await requireUser(request, { write: true });
  if (userId instanceof Response) return userId;
  const { id } = await params;
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!body.success) return jsonError("Send { tool, arguments }.", 400);
  try {
    const agent = await getOwnAgent(id, userId);
    if (!agent) return jsonError("Agent not found.", 404);
    const tool = agent.tools.find((entry) => entry.name === body.data.tool);
    if (!tool) return jsonError("Unknown tool.", 404);
    if (!tool.readOnly && !body.data.confirmed) {
      return Response.json({ confirmationRequired: true }, { headers: noStore });
    }
    if (!(await takeQuota(userId, "tool-run", 200))) return jsonError("You've reached today's limit of 200 tool runs.", 429);
    const started = Date.now();
    const result = await callUserTool(agent, body.data.tool, body.data.arguments);
    return Response.json({ result, ms: Date.now() - started }, { headers: noStore });
  } catch (error) {
    return storeFailure(error);
  }
}
