import { jsonError, noStore, requireUser, storeFailure } from "@/lib/platform/http";
import { OnboardError, probeInput } from "@/lib/platform/onboard";
import { ProbeError } from "@/lib/platform/probe";
import { takeQuota } from "@/lib/platform/store";
import { AgentInput } from "@/lib/platform/types";
import { UnsafeUrlError } from "@/lib/platform/url-guard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Tests a connection or file without saving anything. */
export async function POST(request: Request): Promise<Response> {
  const userId = await requireUser(request, { write: true });
  if (userId instanceof Response) return userId;
  const parsed = AgentInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return Response.json({ error: issue?.message ?? "Check the form.", field: issue?.path.join(".") }, { status: 400, headers: noStore });
  }
  try {
    if (!(await takeQuota(userId, "probe", 120))) return jsonError("You've run a lot of connection tests today. Try again tomorrow.", 429);
    return Response.json({ probe: await probeInput(parsed.data) }, { headers: noStore });
  } catch (error) {
    if (error instanceof OnboardError || error instanceof ProbeError || error instanceof UnsafeUrlError) return jsonError(error.message, 422);
    return storeFailure(error);
  }
}
