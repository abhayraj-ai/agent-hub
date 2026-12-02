import { createHmac, timingSafeEqual } from "node:crypto";
import { parseTokenList } from "../gateway/tokens";

/**
 * Owner sessions for Agent Studio. Anyone can browse; running tools and the
 * chat need the owner, who signs in once with one of HUB_API_TOKENS.
 *
 * The cookie never holds the token: it holds an expiry and an HMAC of that
 * expiry keyed with the token, so it is checked by recomputing it for each
 * allowed token. Removing a token from HUB_API_TOKENS ends its sessions.
 */

export const SESSION_COOKIE = "studio_session";
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

function sign(token: string, expiresAt: number): string {
  return createHmac("sha256", token).update(`agent-studio/session/v1/${expiresAt}`).digest("base64url");
}

export function createSessionValue(token: string, now: number): string {
  const expiresAt = Math.floor(now / 1000) + SESSION_TTL_SECONDS;
  return `${expiresAt}.${sign(token, expiresAt)}`;
}

export function isValidSession(value: string | undefined, hubTokens: string | undefined, now: number): boolean {
  if (!value) return false;
  const [expiryText, signature, extra] = value.split(".");
  const expiresAt = Number(expiryText);
  if (!signature || extra !== undefined || !Number.isInteger(expiresAt) || expiresAt * 1000 <= now) return false;
  const given = Buffer.from(signature);
  let ok = false;
  for (const token of parseTokenList(hubTokens)) {
    const expected = Buffer.from(sign(token, expiresAt));
    if (expected.length === given.length && timingSafeEqual(expected, given)) ok = true;
  }
  return ok;
}

/** Reads the session cookie from a request's Cookie header. */
export function sessionFromCookieHeader(header: string | null): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const [name, ...rest] = part.trim().split("=");
    if (name === SESSION_COOKIE) return decodeURIComponent(rest.join("="));
  }
  return undefined;
}

/**
 * True when a state-changing request comes from this site. Cookies are
 * SameSite=Strict already; this also rejects cross-site form posts.
 */
export function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return request.headers.get("sec-fetch-site") === "same-origin";
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? new URL(request.url).host;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export function isOwnerRequest(request: Request, now = Date.now()): boolean {
  return isValidSession(sessionFromCookieHeader(request.headers.get("cookie")), process.env.HUB_API_TOKENS, now);
}
