import { describe, expect, it } from "vitest";
import { canonicalJson, issueConfirmationToken, verifyConfirmationToken, CONFIRMATION_TTL_MS } from "@/lib/gateway/confirmation";
import { qualify, splitQualified } from "@/lib/gateway/names";
import { RateLimiter } from "@/lib/gateway/rate-limit";
import { bearerMatches, parseTokenList } from "@/lib/gateway/tokens";

const SECRET = "x".repeat(32);

describe("tool names", () => {
  it("namespaces and splits on the first separator", () => {
    const name = qualify("web-research", "search_web");
    expect(name).toBe("web_research__search_web");
    expect(splitQualified(name)).toEqual({ namespace: "web_research", tool: "search_web" });
    expect(splitQualified("no_separator")).toBeNull();
    expect(qualify("a".repeat(32), "b".repeat(30))).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
  });
});

describe("confirmation tokens", () => {
  const args = { to: "+15555550100", text: "hi" };

  it("accepts the same tool and arguments in any key order", () => {
    const { token } = issueConfirmationToken(SECRET, "demo__send", args, 1_000);
    expect(verifyConfirmationToken(SECRET, token, "demo__send", { text: "hi", to: "+15555550100" }, 2_000)).toEqual({ ok: true });
  });

  it("rejects changed arguments, another tool, expiry, tampering and another secret", () => {
    const { token } = issueConfirmationToken(SECRET, "demo__send", args, 1_000);
    expect(verifyConfirmationToken(SECRET, token, "demo__send", { ...args, to: "+15555550199" }, 2_000)).toMatchObject({ reason: "mismatch" });
    expect(verifyConfirmationToken(SECRET, token, "demo__other", args, 2_000)).toMatchObject({ reason: "mismatch" });
    expect(verifyConfirmationToken(SECRET, token, "demo__send", args, 1_000 + CONFIRMATION_TTL_MS + 1)).toMatchObject({ reason: "expired" });
    expect(verifyConfirmationToken(SECRET, `${token}x`, "demo__send", args, 2_000)).toMatchObject({ ok: false });
    expect(verifyConfirmationToken("y".repeat(32), token, "demo__send", args, 2_000)).toMatchObject({ reason: "bad_signature" });
    expect(verifyConfirmationToken(SECRET, "garbage", "demo__send", args, 2_000)).toMatchObject({ reason: "malformed" });
  });

  it("canonicalises nested objects", () => {
    expect(canonicalJson({ b: [1, { d: 2, c: 3 }], a: null })).toBe('{"a":null,"b":[1,{"c":3,"d":2}]}');
  });
});

describe("rate limiter", () => {
  it("allows the limit per window and resets after it", () => {
    const limiter = new RateLimiter(60_000);
    expect([1, 2, 3].map(() => limiter.tryTake("cap", 2, 0))).toEqual([true, true, false]);
    expect(limiter.tryTake("other", 2, 0)).toBe(true);
    expect(limiter.tryTake("cap", 2, 60_000)).toBe(true);
  });
});

describe("bearer tokens", () => {
  it("matches only listed tokens", () => {
    const allowed = parseTokenList(" alpha , beta ,,");
    expect(allowed).toEqual(["alpha", "beta"]);
    expect(bearerMatches("Bearer beta", allowed)).toBe(true);
    expect(bearerMatches("bearer alpha", allowed)).toBe(true);
    expect(bearerMatches("Bearer gamma", allowed)).toBe(false);
    expect(bearerMatches("Basic alpha", allowed)).toBe(false);
    expect(bearerMatches(null, allowed)).toBe(false);
    expect(bearerMatches("Bearer alpha", [])).toBe(false);
  });
});
