import { checkHealth } from "@/lib/studio/catalog";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public liveness for the hub and each capability. It reports only up or
 * down and a latency, never tokens or configuration.
 */
export async function GET(): Promise<Response> {
  return Response.json(
    { status: "ok", service: "agent-hub", capabilities: await checkHealth() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
