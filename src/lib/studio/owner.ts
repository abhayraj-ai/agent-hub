import "server-only";
import { cookies } from "next/headers";
import { isValidSession, SESSION_COOKIE } from "./session";

/** Whether the visitor is the signed-in owner (server components only). */
export async function isOwner(): Promise<boolean> {
  const store = await cookies();
  return isValidSession(store.get(SESSION_COOKIE)?.value, process.env.HUB_API_TOKENS, Date.now());
}
