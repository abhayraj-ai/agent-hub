import { jsonError, noStore, requireUser, storeFailure } from "@/lib/platform/http";
import { checkProviderKey } from "@/lib/platform/key-check";
import { deleteKey, listKeys, saveKey, takeQuota } from "@/lib/platform/store";
import { KeyInput, PROVIDERS, type Provider } from "@/lib/platform/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Lists which providers have a key. Only the last four characters ever leave the server. */
export async function GET(request: Request): Promise<Response> {
  const userId = await requireUser(request, { write: false });
  if (userId instanceof Response) return userId;
  try {
    return Response.json({ keys: await listKeys(userId) }, { headers: noStore });
  } catch (error) {
    return storeFailure(error);
  }
}

export async function POST(request: Request): Promise<Response> {
  const userId = await requireUser(request, { write: true });
  if (userId instanceof Response) return userId;
  const parsed = KeyInput.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError(parsed.error.issues[0]?.message ?? "Check the key.", 400);
  try {
    if (!(await takeQuota(userId, "key-check", 30))) return jsonError("Too many key checks today. Try again tomorrow.", 429);
    const check = await checkProviderKey(parsed.data.provider, parsed.data.key);
    if (!check.ok) return jsonError(check.message, 422);
    return Response.json({ key: await saveKey(userId, parsed.data.provider, parsed.data.key) }, { status: 201, headers: noStore });
  } catch (error) {
    return storeFailure(error);
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const userId = await requireUser(request, { write: true });
  if (userId instanceof Response) return userId;
  const provider = new URL(request.url).searchParams.get("provider");
  if (!provider || !(PROVIDERS as readonly string[]).includes(provider)) return jsonError("Choose a provider.", 400);
  try {
    await deleteKey(userId, provider as Provider);
    return new Response(null, { status: 204 });
  } catch (error) {
    return storeFailure(error);
  }
}
