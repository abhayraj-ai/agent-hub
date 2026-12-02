import { z } from "zod";
import { signedInUser } from "@/lib/platform/auth";
import { creditPacks } from "@/lib/platform/billing";
import { jsonError, noStore, requireUser } from "@/lib/platform/http";
import { createCheckout, stripeReady } from "@/lib/platform/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const Body = z.object({ pack: z.string().max(32) });

/** Starts a Stripe Checkout for one credit pack. The client names the pack; the server sets price and credits. */
export async function POST(request: Request): Promise<Response> {
  const userId = await requireUser(request, { write: true });
  if (userId instanceof Response) return userId;
  if (!stripeReady()) return jsonError("Buying credits isn't switched on yet.", 503);
  const body = Body.safeParse(await request.json().catch(() => null));
  const pack = body.success ? creditPacks().find((entry) => entry.id === body.data.pack) : undefined;
  if (!pack) return jsonError("Choose a credit pack.", 400);
  try {
    const user = await signedInUser();
    const origin = new URL(request.url).origin;
    return Response.json({ url: await createCheckout(userId, user?.email ?? null, pack, origin) }, { headers: noStore });
  } catch (error) {
    console.error(JSON.stringify({ event: "checkout_failed", error: error instanceof Error ? error.message : String(error) }));
    return jsonError("Checkout could not be started. Try again in a minute.", 502);
  }
}
