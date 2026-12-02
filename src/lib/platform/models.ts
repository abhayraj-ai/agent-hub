import "server-only";
import type { ModelPrice } from "./billing";

/** Models users may pick, filtered to those AI Gateway actually lists with a price. */
const DEFAULT_ALLOWLIST = ["anthropic/claude-haiku-5.5", "openai/gpt-5-mini", "google/gemini-3-flash", "deepseek/deepseek-v3.2", "anthropic/claude-sonnet-5.5"];

export interface OfferedModel {
  id: string;
  name: string;
  price: ModelPrice;
}

interface GatewayModel {
  id: string;
  name?: string;
  type?: string;
  pricing?: { input?: string | number; output?: string | number; input_cache_read?: string | number; cachedInputTokens?: string | number };
}

let cache: { at: number; models: OfferedModel[] } | undefined;
const TTL = 60 * 60 * 1000;

export function allowlist(): string[] {
  const raw = process.env.STUDIO_MODELS?.split(",").map((id) => id.trim()).filter(Boolean);
  return raw && raw.length > 0 ? raw : DEFAULT_ALLOWLIST;
}

/** Parses AI Gateway's public /v1/models list into priced, allowed models (in allowlist order). */
export function pickModels(list: GatewayModel[], allowed: string[]): OfferedModel[] {
  const byId = new Map(list.map((model) => [model.id, model]));
  const offered: OfferedModel[] = [];
  for (const id of allowed) {
    const model = byId.get(id);
    const input = Number(model?.pricing?.input);
    const output = Number(model?.pricing?.output);
    // Never offer a model we can't price: it would be free to use.
    if (!model || !(input > 0) || !(output > 0)) continue;
    const cachedRaw = Number(model.pricing?.input_cache_read ?? model.pricing?.cachedInputTokens);
    offered.push({ id, name: model.name ?? id, price: { input, output, ...(cachedRaw > 0 ? { cachedInput: cachedRaw } : {}) } });
  }
  return offered;
}

export async function offeredModels(): Promise<OfferedModel[]> {
  if (cache && Date.now() - cache.at < TTL) return cache.models;
  try {
    const response = await fetch("https://ai-gateway.vercel.sh/v1/models", { signal: AbortSignal.timeout(6000), next: { revalidate: 3600 } });
    if (!response.ok) throw new Error(String(response.status));
    const body = (await response.json()) as { data?: GatewayModel[] };
    const models = pickModels(body.data ?? [], allowlist());
    if (models.length > 0) cache = { at: Date.now(), models };
    return models;
  } catch {
    return cache?.models ?? [];
  }
}

export async function findModel(id: string | undefined): Promise<OfferedModel | null> {
  const models = await offeredModels();
  return models.find((model) => model.id === id) ?? models[0] ?? null;
}
