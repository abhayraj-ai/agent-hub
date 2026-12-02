import { timingSafeEqual } from "node:crypto";

/** Splits a comma-separated env value into non-empty, trimmed tokens. */
export function parseTokenList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
}

/** Constant-time check of `Authorization: Bearer <token>` against allowed tokens. */
export function bearerMatches(header: string | null, allowed: string[]): boolean {
  if (!header || allowed.length === 0) return false;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  if (!match) return false;
  const given = Buffer.from(match[1].trim());
  let ok = false;
  for (const token of allowed) {
    const expected = Buffer.from(token);
    if (expected.length === given.length && timingSafeEqual(expected, given)) ok = true;
  }
  return ok;
}
