import { handleStripeEvent, stripe } from "@/lib/platform/stripe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Stripe webhook. The signature is verified against the raw body before
 * anything is read; unsigned or tampered requests change nothing.
 */
export async function POST(request: Request): Promise<Response> {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret || !process.env.STRIPE_SECRET_KEY) return new Response("Billing is not configured.", { status: 503 });
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response("Missing signature.", { status: 400 });
  const raw = await request.text();
  let event;
  try {
    event = await stripe().webhooks.constructEventAsync(raw, signature, secret);
  } catch {
    return new Response("Invalid signature.", { status: 400 });
  }
  try {
    const outcome = await handleStripeEvent(event);
    console.log(JSON.stringify({ event: "stripe_webhook", type: event.type, id: event.id, ...outcome }));
    return Response.json({ received: true });
  } catch (error) {
    console.error(JSON.stringify({ event: "stripe_webhook_failed", type: event.type, id: event.id, error: error instanceof Error ? error.message : String(error) }));
    // A 500 makes Stripe retry; the ledger's idempotency keys make the retry safe.
    return new Response("Could not apply the event.", { status: 500 });
  }
}
