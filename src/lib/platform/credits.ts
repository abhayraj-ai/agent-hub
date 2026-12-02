import "server-only";
import { billingSettings, creditsForUsage, type ModelPrice, type Usage } from "./billing";
import { applyCredits, creditBalance } from "./store";

/** Gives a new account its free credits once (idempotent on the user id). */
export async function ensureSignupGrant(userId: string): Promise<void> {
  const { signupCredits } = billingSettings();
  if (signupCredits > 0) await applyCredits(userId, signupCredits, "signup_grant", userId, { note: "Welcome credits" });
}

export interface Meter {
  /** True when the user may start another paid step. */
  canSpend(): Promise<boolean>;
  chargeModel(ref: string, model: string, usage: Usage): Promise<number>;
  chargeTool(ref: string, tool: string): Promise<number>;
  balance(): Promise<number>;
}

/** Per-request credit meter for one user and one model. Owners are never charged. */
export function createMeter(userId: string | null, model: { id: string; price: ModelPrice }): Meter {
  const settings = billingSettings();
  if (!userId) {
    return { canSpend: async () => true, chargeModel: async () => 0, chargeTool: async () => 0, balance: async () => Infinity };
  }
  return {
    canSpend: async () => (await creditBalance(userId)) > 0,
    balance: () => creditBalance(userId),
    chargeModel: async (ref, modelId, usage) => {
      const credits = creditsForUsage(usage, model.price, settings.markup);
      await applyCredits(userId, -credits, "usage_model", ref, { model: modelId, input: usage.inputTokens, output: usage.outputTokens });
      return credits;
    },
    chargeTool: async (ref, tool) => {
      if (settings.builtInToolCredits <= 0) return 0;
      await applyCredits(userId, -settings.builtInToolCredits, "usage_tool", ref, { tool });
      return settings.builtInToolCredits;
    },
  };
}
