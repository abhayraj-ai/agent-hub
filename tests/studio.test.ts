import { afterEach, describe, expect, it, vi } from "vitest";
import { createSessionValue, isSameOrigin, isValidSession, sessionFromCookieHeader, SESSION_TTL_SECONDS } from "@/lib/studio/session";
import { AttemptLimiter, DailyCounter } from "@/lib/studio/limits";
import { manifest } from "./fixtures";

afterEach(() => vi.unstubAllEnvs());

describe("owner sessions", () => {
  it("accepts a fresh session for a listed token and nothing else", () => {
    const value = createSessionValue("owner-token", 1_000_000);
    expect(value).not.toContain("owner-token");
    expect(isValidSession(value, "other, owner-token", 1_000_000)).toBe(true);
    expect(isValidSession(value, "other", 1_000_000)).toBe(false);
    expect(isValidSession(value, "", 1_000_000)).toBe(false);
    expect(isValidSession(value, "owner-token", 1_000_000 + SESSION_TTL_SECONDS * 1000 + 1)).toBe(false);
    const [expiry, signature] = value.split(".");
    expect(isValidSession(`${Number(expiry) + 999}.${signature}`, "owner-token", 1_000_000)).toBe(false);
    expect(isValidSession(undefined, "owner-token", 1_000_000)).toBe(false);
  });

  it("reads the cookie and checks the origin", () => {
    expect(sessionFromCookieHeader("a=1; studio_session=abc.def; b=2")).toBe("abc.def");
    expect(sessionFromCookieHeader(null)).toBeUndefined();
    const same = new Request("https://hub.example.com/api/x", { headers: { origin: "https://hub.example.com" } });
    const proxied = new Request("http://localhost:3000/api/x", { headers: { origin: "https://hub.example.com", host: "hub.example.com" } });
    expect(isSameOrigin(proxied)).toBe(true);
    const cross = new Request("https://hub.example.com/api/x", { headers: { origin: "https://evil.example.com" } });
    const none = new Request("https://hub.example.com/api/x");
    expect([isSameOrigin(same), isSameOrigin(cross), isSameOrigin(none)]).toEqual([true, false, false]);
  });
});

describe("limits", () => {
  it("caps chat requests per UTC day and sign-in attempts per window", () => {
    const daily = new DailyCounter();
    const day = new Date("2026-12-01T10:00:00Z");
    expect([daily.tryTake(2, day), daily.tryTake(2, day), daily.tryTake(2, day)]).toEqual([true, true, false]);
    expect(daily.tryTake(2, new Date("2026-12-02T00:00:01Z"))).toBe(true);
    const attempts = new AttemptLimiter(2, 1000);
    expect([attempts.tryTake("ip", 0), attempts.tryTake("ip", 1), attempts.tryTake("ip", 2), attempts.tryTake("ip", 2000)]).toEqual([true, true, false, true]);
  });
});

describe("hub credentials", () => {
  it("derives a confirmation secret from the hub token unless one is set", async () => {
    const { confirmationSecret } = await import("@/lib/hub");
    expect(confirmationSecret({ HUB_API_TOKENS: "" })).toBeUndefined();
    const derived = confirmationSecret({ HUB_API_TOKENS: "tok-1,tok-2" });
    expect(derived).toHaveLength(43);
    expect(derived).not.toContain("tok-1");
    expect(confirmationSecret({ HUB_API_TOKENS: "tok-1", HUB_CONFIRMATION_SECRET: "x".repeat(32) })).toBe("x".repeat(32));
  });

  it("uses a shared capability token when configured and nothing off Vercel otherwise", async () => {
    const { capabilityToken } = await import("@/lib/hub");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("CAPABILITY_TOKEN_DEMO_AGENT", "shared");
    expect(await capabilityToken(manifest())).toBe("shared");
    vi.stubEnv("CAPABILITY_TOKEN_DEMO_AGENT", "");
    expect(await capabilityToken(manifest())).toBeUndefined();
  });
});

describe("studio routes", () => {
  const ORIGIN = "https://hub.example.com";

  async function signIn(token: string) {
    const { POST } = await import("@/app/api/studio/session/route");
    return POST(
      new Request(`${ORIGIN}/api/studio/session`, {
        method: "POST",
        headers: { origin: ORIGIN, "content-type": "application/json", "x-forwarded-for": `10.0.0.${Math.random()}` },
        body: JSON.stringify({ token }),
      }),
    );
  }

  it("signs the owner in with a hub token and sets an HttpOnly, SameSite=Strict cookie", async () => {
    vi.stubEnv("HUB_API_TOKENS", "owner-token");
    expect((await signIn("wrong")).status).toBe(401);
    const response = await signIn("owner-token");
    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toMatch(/^studio_session=/);
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Strict");
    expect(cookie).toContain("Secure");
    expect(cookie).not.toContain("owner-token");
  });

  it("refuses sign-in when no hub token is configured, and cross-site requests", async () => {
    vi.stubEnv("HUB_API_TOKENS", "");
    expect((await signIn("anything")).status).toBe(503);
    vi.stubEnv("HUB_API_TOKENS", "owner-token");
    const { POST } = await import("@/app/api/studio/session/route");
    const cross = await POST(
      new Request(`${ORIGIN}/api/studio/session`, { method: "POST", headers: { origin: "https://evil.example.com" }, body: "{}" }),
    );
    expect(cross.status).toBe(403);
  });

  it("runs tools only for the signed-in owner", async () => {
    vi.stubEnv("HUB_API_TOKENS", "owner-token");
    const { POST } = await import("@/app/api/studio/run/route");
    const run = (cookie?: string) =>
      POST(
        new Request(`${ORIGIN}/api/studio/run`, {
          method: "POST",
          headers: { origin: ORIGIN, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
          body: JSON.stringify({ tool: "hub__list_capabilities", arguments: {} }),
        }),
      );
    expect((await run()).status).toBe(401);
    expect((await run(`studio_session=${createSessionValue("someone-else", Date.now())}`)).status).toBe(401);
    const ok = await run(`studio_session=${createSessionValue("owner-token", Date.now())}`);
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.result.content[0].text).toContain("trip_planner__plan_trip");
  });

  it("keeps the chat to the owner and to bounded conversations", async () => {
    vi.stubEnv("HUB_API_TOKENS", "owner-token");
    const { POST } = await import("@/app/api/studio/chat/route");
    const chat = (messages: unknown[], cookie?: string) =>
      POST(
        new Request(`${ORIGIN}/api/studio/chat`, {
          method: "POST",
          headers: { origin: ORIGIN, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
          body: JSON.stringify({ messages }),
        }),
      );
    const message = { id: "1", role: "user", parts: [{ type: "text", text: "hi" }] };
    expect((await chat([message])).status).toBe(401);
    const cookie = `studio_session=${createSessionValue("owner-token", Date.now())}`;
    expect((await chat(Array.from({ length: 31 }, (_, i) => ({ ...message, id: String(i) })), cookie)).status).toBe(413);
    expect((await chat([], cookie)).status).toBe(400);
  });
});
