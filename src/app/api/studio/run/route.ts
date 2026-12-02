import { hubGateway } from "@/lib/hub";
import { signedInUserId } from "@/lib/platform/auth";
import { ownerUserIds, platformReady } from "@/lib/platform/config";
import { takeQuota } from "@/lib/platform/store";
import { isOwnerRequest, isSameOrigin } from "@/lib/studio/session";

/** Daily runs of the hub's own agents for signed-in users (they run on the hub owner's keys). */
export const PLATFORM_RUNS_PER_DAY = 15;

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Runs one tool for the signed-in owner. Confirmation-required tools return their token first. */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return Response.json({ error: "Cross-site request refused." }, { status: 403 });
  if (!isOwnerRequest(request)) {
    const userId = await signedInUserId();
    if (!userId || !ownerUserIds().has(userId)) {
      if (!userId || !platformReady().ready) return Response.json({ error: "Sign in to run tools." }, { status: 401 });
      if (!(await takeQuota(userId, "platform-run", PLATFORM_RUNS_PER_DAY))) {
        return Response.json({ error: `You've used today's ${PLATFORM_RUNS_PER_DAY} free runs of the built-in agents.` }, { status: 429 });
      }
    }
  }

  const body = (await request.json().catch(() => null)) as { tool?: unknown; arguments?: unknown } | null;
  if (!body || typeof body.tool !== "string" || (body.arguments !== undefined && (typeof body.arguments !== "object" || body.arguments === null || Array.isArray(body.arguments)))) {
    return Response.json({ error: "Send { tool, arguments }." }, { status: 400 });
  }
  const started = Date.now();
  const result = await hubGateway().callTool(body.tool, (body.arguments ?? {}) as Record<string, unknown>);
  return Response.json({ result, ms: Date.now() - started }, { headers: { "Cache-Control": "no-store" } });
}
