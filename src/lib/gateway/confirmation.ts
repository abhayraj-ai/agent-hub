import { createHash, createHmac, timingSafeEqual } from "node:crypto";

/**
 * Two-step confirmation for tools that contact people, write data or spend
 * money. The first call returns a signed token bound to the exact tool and
 * arguments; the orchestrator must show the action to the user and only call
 * again with the token once the user approves. Changing any argument, or
 * waiting past the expiry, invalidates the token.
 */

export const CONFIRMATION_TTL_MS = 10 * 60 * 1000;

/** JSON with object keys sorted, so equal arguments always hash the same. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
  }
  return JSON.stringify(value ?? null);
}

function argumentsHash(args: Record<string, unknown>): string {
  return createHash("sha256").update(canonicalJson(args)).digest("base64url");
}

function sign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function issueConfirmationToken(
  secret: string,
  tool: string,
  args: Record<string, unknown>,
  now: number,
): { token: string; expiresAt: number } {
  const expiresAt = now + CONFIRMATION_TTL_MS;
  const payload = Buffer.from(JSON.stringify({ t: tool, h: argumentsHash(args), e: expiresAt })).toString("base64url");
  return { token: `${payload}.${sign(secret, payload)}`, expiresAt };
}

export type ConfirmationCheck = { ok: true } | { ok: false; reason: "malformed" | "bad_signature" | "expired" | "mismatch" };

export function verifyConfirmationToken(
  secret: string,
  token: string,
  tool: string,
  args: Record<string, unknown>,
  now: number,
): ConfirmationCheck {
  const [payload, signature, extra] = token.split(".");
  if (!payload || !signature || extra !== undefined) return { ok: false, reason: "malformed" };

  const expected = Buffer.from(sign(secret, payload));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, reason: "bad_signature" };
  }

  let decoded: { t?: unknown; h?: unknown; e?: unknown };
  try {
    decoded = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return { ok: false, reason: "malformed" };
  }
  if (typeof decoded.e !== "number" || decoded.e < now) return { ok: false, reason: "expired" };
  if (decoded.t !== tool || decoded.h !== argumentsHash(args)) return { ok: false, reason: "mismatch" };
  return { ok: true };
}
