import { hubRegistry } from "@/lib/hub";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Public liveness for the hub and each capability. It reports only up or
 * down and a latency, never tokens or configuration.
 */
export async function GET(): Promise<Response> {
  const capabilities = await Promise.all(
    hubRegistry().map(async (capability) => {
      const started = Date.now();
      try {
        const response = await fetch(new URL(capability.health.path, capability.endpoints.production), {
          signal: AbortSignal.timeout(5_000),
          cache: "no-store",
        });
        return { id: capability.id, status: response.ok ? "up" : "down", httpStatus: response.status, ms: Date.now() - started };
      } catch {
        return { id: capability.id, status: "down", ms: Date.now() - started };
      }
    }),
  );
  return Response.json(
    { status: "ok", service: "agent-hub", capabilities },
    { headers: { "Cache-Control": "no-store" } },
  );
}
