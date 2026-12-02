import "server-only";
import { cookies } from "next/headers";
import { signedInUserId } from "@/lib/platform/auth";
import { ownerUserIds } from "@/lib/platform/config";
import { isValidSession, SESSION_COOKIE } from "./session";

/** Whether the visitor is the hub owner: a hub-token session or a listed Clerk user. */
export async function isOwner(): Promise<boolean> {
  const store = await cookies();
  if (isValidSession(store.get(SESSION_COOKIE)?.value, process.env.HUB_API_TOKENS, Date.now())) return true;
  const userId = await signedInUserId();
  return Boolean(userId && ownerUserIds().has(userId));
}

/** Who may run platform tools: the owner without limits, signed-in users within a daily quota. */
export async function viewer(): Promise<{ owner: boolean; userId: string | null }> {
  const [owner, userId] = await Promise.all([isOwner(), signedInUserId()]);
  return { owner, userId };
}
