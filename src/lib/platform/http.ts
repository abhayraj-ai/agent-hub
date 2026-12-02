import "server-only";
import { isSameOrigin } from "@/lib/studio/session";
import { signedInUserId } from "./auth";
import { platformReady } from "./config";
import { StoreUnavailableError } from "./store";

export const noStore = { "Cache-Control": "no-store" };

export function jsonError(message: string, status: number): Response {
  return Response.json({ error: message }, { status, headers: noStore });
}

/** Common guard for account routes: configured, same-origin for writes, signed in. */
export async function requireUser(request: Request, { write }: { write: boolean }): Promise<string | Response> {
  const ready = platformReady();
  if (!ready.ready) return jsonError(`Accounts are not set up on this deployment yet (missing ${ready.missing.join(", ")}).`, 503);
  if (write && !isSameOrigin(request)) return jsonError("Cross-site request refused.", 403);
  const userId = await signedInUserId();
  if (!userId) return jsonError("Sign in first.", 401);
  return userId;
}

export function storeFailure(error: unknown): Response {
  if (error instanceof StoreUnavailableError) return jsonError(error.message, 503);
  console.error(JSON.stringify({ event: "store_error", error: error instanceof Error ? error.message : String(error) }));
  return jsonError("Something went wrong saving your change. Try again.", 500);
}
