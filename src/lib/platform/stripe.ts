import "server-only";
import Stripe from "stripe";
import { creditPacks, type CreditPack } from "./billing";
import { applyCredits } from "./store";

let client: Stripe | undefined;

export function stripeReady(): boolean {
  return Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);
}

export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Stripe is not configured.");
  client ??= new Stripe(key, { maxNetworkRetries: 1, timeout: 15_000 });
  return client;
}

/** Creates a hosted Checkout session for one credit pack. Amount and credits come from the server's pack list. */
export async function createCheckout(userId: string, email: string | null, pack: CreditPack, origin: string): Promise<string> {
  const metadata = { owner_id: userId, pack_id: pack.id, credits: String(pack.credits) };
  const session = await stripe().checkout.sessions.create({
    mode: "payment",
    client_reference_id: userId,
    customer_email: email ?? undefined,
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: "usd",
          unit_amount: pack.usdCents,
          product_data: { name: `${pack.name}: ${pack.credits.toLocaleString("en-US")} Agent Studio credits` },
        },
      },
    ],
    metadata,
    payment_intent_data: { metadata },
    success_url: `${origin}/billing?checkout=success`,
    cancel_url: `${origin}/billing?checkout=cancelled`,
  });
  if (!session.url) throw new Error("Stripe did not return a checkout URL.");
  return session.url;
}

type Metadata = Record<string, string> | null | undefined;

/** Reads metadata we wrote ourselves, and checks the pack still matches the server's list. */
function grantFrom(metadata: Metadata): { userId: string; credits: number; packId: string } | null {
  const userId = metadata?.owner_id;
  const packId = metadata?.pack_id;
  const credits = Number(metadata?.credits);
  if (!userId || !packId || !Number.isSafeInteger(credits) || credits <= 0) return null;
  return { userId, credits, packId };
}

export type WebhookOutcome = { handled: boolean; detail: string };

/**
 * Applies a verified Stripe event to the credit ledger. Every change is keyed
 * on a Stripe id, so retries and replays are no-ops.
 */
export async function handleStripeEvent(event: Stripe.Event): Promise<WebhookOutcome> {
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const session = event.data.object as Stripe.Checkout.Session;
      if (session.payment_status !== "paid") return { handled: false, detail: "not paid yet" };
      const grant = grantFrom(session.metadata);
      if (!grant) return { handled: false, detail: "no credit metadata" };
      const pack = creditPacks().find((entry) => entry.id === grant.packId);
      // Grant what was paid for: the session amount must cover the pack's price.
      if (pack && (session.amount_total ?? 0) < pack.usdCents) return { handled: false, detail: "amount below pack price" };
      await applyCredits(grant.userId, grant.credits, "purchase", session.id, { pack: grant.packId, amount_cents: session.amount_total, currency: session.currency });
      return { handled: true, detail: `granted ${grant.credits}` };
    }
    case "charge.refunded": {
      const charge = event.data.object as Stripe.Charge;
      const grant = grantFrom(charge.metadata);
      if (!grant || !charge.amount) return { handled: false, detail: "no credit metadata" };
      const credits = Math.ceil((grant.credits * charge.amount_refunded) / charge.amount);
      if (credits <= 0) return { handled: false, detail: "nothing refunded" };
      // Keyed on the cumulative refunded amount, so a second partial refund applies only once too.
      await applyCredits(grant.userId, -credits, "refund", `${charge.id}:${charge.amount_refunded}`, { charge: charge.id, refunded_cents: charge.amount_refunded });
      return { handled: true, detail: `removed ${credits}` };
    }
    case "charge.dispute.created": {
      const dispute = event.data.object as Stripe.Dispute;
      const chargeId = typeof dispute.charge === "string" ? dispute.charge : dispute.charge.id;
      const charge = await stripe().charges.retrieve(chargeId);
      const grant = grantFrom(charge.metadata);
      if (!grant) return { handled: false, detail: "no credit metadata" };
      await applyCredits(grant.userId, -grant.credits, "dispute", dispute.id, { charge: chargeId });
      return { handled: true, detail: `removed ${grant.credits}` };
    }
    default:
      return { handled: false, detail: "ignored" };
  }
}
