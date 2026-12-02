import { z } from "zod";

/**
 * Pricing for managed models and credits. 1 credit = US$0.01 of retail price.
 * Model usage is charged at the AI Gateway list price times a markup; runs of
 * the hub's built-in agents cost a flat number of credits (they call paid APIs).
 */
export const CREDIT_USD = 0.01;

const num = (value: string | undefined, fallback: number, min = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= min ? parsed : fallback;
};

export const billingSettings = () => ({
  markup: num(process.env.STUDIO_CREDIT_MARKUP, 1.5, 1),
  signupCredits: Math.floor(num(process.env.STUDIO_SIGNUP_CREDITS, 50)),
  minCreditsToStart: Math.floor(num(process.env.STUDIO_MIN_CREDITS_TO_START, 2, 1)),
  builtInToolCredits: Math.floor(num(process.env.STUDIO_CREDITS_PER_TOOL_RUN, 2, 0)),
});

export const CreditPack = z.object({
  id: z.string().regex(/^[a-z0-9-]{2,32}$/),
  name: z.string().min(1).max(40),
  credits: z.number().int().positive().max(10_000_000),
  usdCents: z.number().int().min(50).max(1_000_000),
});
export type CreditPack = z.infer<typeof CreditPack>;

const DEFAULT_PACKS: CreditPack[] = [
  { id: "starter", name: "Starter", credits: 500, usdCents: 500 },
  { id: "builder", name: "Builder", credits: 2_200, usdCents: 2_000 },
  { id: "pro", name: "Pro", credits: 6_000, usdCents: 5_000 },
];

/** Packs from STUDIO_CREDIT_PACKS (JSON array) or the defaults. Never from the browser. */
export function creditPacks(): CreditPack[] {
  const raw = process.env.STUDIO_CREDIT_PACKS;
  if (!raw) return DEFAULT_PACKS;
  const parsed = z.array(CreditPack).min(1).max(6).safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : DEFAULT_PACKS;
}

export interface ModelPrice {
  /** US dollars per input token. */
  input: number;
  /** US dollars per output token. */
  output: number;
  /** US dollars per cached input token read, when the provider reports it. */
  cachedInput?: number;
}

export interface Usage {
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens?: number;
}

/** Credits for one model call: list price x markup, rounded up, at least 1. */
export function creditsForUsage(usage: Usage, price: ModelPrice, markup: number): number {
  const cached = Math.min(usage.cachedInputTokens ?? 0, usage.inputTokens);
  const usd =
    (usage.inputTokens - cached) * price.input + cached * (price.cachedInput ?? price.input) + usage.outputTokens * price.output;
  return Math.max(1, Math.ceil((usd * markup) / CREDIT_USD - 1e-9));
}

export function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`;
}
