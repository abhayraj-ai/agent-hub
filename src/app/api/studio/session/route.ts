import { bearerMatches, parseTokenList } from "@/lib/gateway/tokens";
import { AttemptLimiter } from "@/lib/studio/limits";
import { createSessionValue, isSameOrigin, SESSION_COOKIE, SESSION_TTL_SECONDS } from "@/lib/studio/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const attempts = new AttemptLimiter();

function cookie(request: Request, value: string, maxAge: number): string {
  const secure = new URL(request.url).protocol === "https:" || request.headers.get("x-forwarded-proto") === "https" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

/** Signs the owner in with one of HUB_API_TOKENS. */
export async function POST(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return Response.json({ error: "Cross-site request refused." }, { status: 403 });
  const client = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!attempts.tryTake(client)) return Response.json({ error: "Too many attempts. Try again in 15 minutes." }, { status: 429 });

  const tokens = parseTokenList(process.env.HUB_API_TOKENS);
  if (tokens.length === 0) {
    return Response.json({ error: "Sign-in is not set up yet: HUB_API_TOKENS is empty on this deployment." }, { status: 503 });
  }
  const body = (await request.json().catch(() => ({}))) as { token?: unknown };
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!token || !bearerMatches(`Bearer ${token}`, tokens)) {
    return Response.json({ error: "That token is not valid." }, { status: 401 });
  }
  return Response.json(
    { ok: true },
    { headers: { "Set-Cookie": cookie(request, createSessionValue(token, Date.now()), SESSION_TTL_SECONDS) } },
  );
}

/** Signs out. */
export async function DELETE(request: Request): Promise<Response> {
  if (!isSameOrigin(request)) return Response.json({ error: "Cross-site request refused." }, { status: 403 });
  return Response.json({ ok: true }, { headers: { "Set-Cookie": cookie(request, "", 0) } });
}
