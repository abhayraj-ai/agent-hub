import Stripe from "stripe";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const applied = new Map<string, number>();
const applyCredits = vi.fn(async (owner: string, delta: number, reason: string, ref: string) => {
  // Mirrors studio_credit_apply: one application per (reason, ref).
  const key = `${reason}:${ref}`;
  if (!applied.has(key)) applied.set(key, delta);
  return [...applied.values()].reduce((sum, value) => sum + value, 0);
});
vi.mock("@/lib/platform/store", () => ({ applyCredits, creditBalance: vi.fn() }));

const { creditsForUsage, creditPacks } = await import("@/lib/platform/billing");
const { pickModels } = await import("@/lib/platform/models");
const { handleStripeEvent } = await import("@/lib/platform/stripe");
const { POST: webhook } = await import("@/app/api/billing/webhook/route");

const WEBHOOK_SECRET = "whsec_test_secret";
process.env.STRIPE_SECRET_KEY = "sk_test_placeholder";
process.env.STRIPE_WEBHOOK_SECRET = WEBHOOK_SECRET;

function completedSession(overrides: Partial<Stripe.Checkout.Session> = {}): Stripe.Event {
  return {
    id: "evt_1",
    type: "checkout.session.completed",
    data: {
      object: {
        id: "cs_test_1",
        object: "checkout.session",
        payment_status: "paid",
        amount_total: 2000,
        currency: "usd",
        metadata: { owner_id: "user_a", pack_id: "builder", credits: "2200" },
        ...overrides,
      },
    },
  } as unknown as Stripe.Event;
}

beforeEach(() => {
  applied.clear();
  applyCredits.mockClear();
});

describe("credit pricing", () => {
  it("charges list price times markup in cents, rounded up, at least 1", () => {
    const price = { input: 1e-6, output: 5e-6 }; // $1 / $5 per 1M tokens
    expect(creditsForUsage({ inputTokens: 1_000_000, outputTokens: 0 }, price, 1.5)).toBe(150);
    expect(creditsForUsage({ inputTokens: 2000, outputTokens: 500 }, price, 1.5)).toBe(1);
    expect(creditsForUsage({ inputTokens: 200_000, outputTokens: 100_000 }, price, 1.5)).toBe(105);
    expect(creditsForUsage({ inputTokens: 1_000_000, outputTokens: 0, cachedInputTokens: 1_000_000 }, { ...price, cachedInput: 1e-7 }, 1)).toBe(10);
  });

  it("offers only allowed models that AI Gateway prices", () => {
    const models = pickModels(
      [
        { id: "anthropic/claude-haiku-5.5", name: "Claude Haiku 5.5", pricing: { input: "0.000001", output: "0.000005" } },
        { id: "openai/gpt-5-mini", name: "GPT-5 mini", pricing: { input: "0", output: "0" } },
        { id: "some/other", pricing: { input: "0.000001", output: "0.000001" } },
      ],
      ["openai/gpt-5-mini", "anthropic/claude-haiku-5.5", "missing/model"],
    );
    expect(models.map((model) => model.id)).toEqual(["anthropic/claude-haiku-5.5"]);
    expect(models[0].price).toEqual({ input: 1e-6, output: 5e-6 });
  });

  it("has sane default packs", () => {
    expect(creditPacks().every((pack) => pack.credits >= pack.usdCents)).toBe(true);
  });
});

describe("Stripe events", () => {
  it("grants a paid pack once, even when the event is replayed", async () => {
    await handleStripeEvent(completedSession());
    await handleStripeEvent(completedSession());
    expect([...applied.entries()]).toEqual([["purchase:cs_test_1", 2200]]);
  });

  it("ignores unpaid sessions, missing metadata and underpaid amounts", async () => {
    expect((await handleStripeEvent(completedSession({ payment_status: "unpaid" }))).handled).toBe(false);
    expect((await handleStripeEvent(completedSession({ metadata: {} }))).handled).toBe(false);
    expect((await handleStripeEvent(completedSession({ amount_total: 100 }))).handled).toBe(false);
    expect(applyCredits).not.toHaveBeenCalled();
  });

  it("removes credits in proportion to a refund", async () => {
    const event = {
      id: "evt_2",
      type: "charge.refunded",
      data: { object: { id: "ch_1", amount: 2000, amount_refunded: 1000, metadata: { owner_id: "user_a", pack_id: "builder", credits: "2200" } } },
    } as unknown as Stripe.Event;
    await handleStripeEvent(event);
    await handleStripeEvent(event);
    expect([...applied.entries()]).toEqual([["refund:ch_1:1000", -1100]]);
  });
});

describe("webhook route", () => {
  const stripe = new Stripe("sk_test_placeholder");

  function signed(payload: string, secret = WEBHOOK_SECRET) {
    const header = stripe.webhooks.generateTestHeaderString({ payload, secret });
    return new Request("https://studio.example.com/api/billing/webhook", { method: "POST", headers: { "stripe-signature": header }, body: payload });
  }

  it("applies a correctly signed event", async () => {
    const response = await webhook(signed(JSON.stringify(completedSession())));
    expect(response.status).toBe(200);
    expect(applied.get("purchase:cs_test_1")).toBe(2200);
  });

  it("rejects a bad or missing signature without touching credits", async () => {
    expect((await webhook(signed(JSON.stringify(completedSession()), "whsec_wrong"))).status).toBe(400);
    expect((await webhook(new Request("https://studio.example.com/api/billing/webhook", { method: "POST", body: "{}" }))).status).toBe(400);
    expect(applyCredits).not.toHaveBeenCalled();
  });
});
