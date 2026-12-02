import "server-only";
import type { Provider } from "./types";

/** A cheap authenticated read against each provider, to catch typos before saving. */
const CHECKS: Record<Provider, (key: string) => { url: string; headers: Record<string, string> }> = {
  openai: (key) => ({ url: "https://api.openai.com/v1/models", headers: { Authorization: `Bearer ${key}` } }),
  anthropic: (key) => ({ url: "https://api.anthropic.com/v1/models?limit=1", headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } }),
  google: (key) => ({ url: "https://generativelanguage.googleapis.com/v1beta/models?pageSize=1", headers: { "x-goog-api-key": key } }),
  deepseek: (key) => ({ url: "https://api.deepseek.com/models", headers: { Authorization: `Bearer ${key}` } }),
  langsmith: (key) => ({ url: "https://api.smith.langchain.com/api/v1/sessions?limit=1", headers: { "x-api-key": key } }),
};

export type KeyCheck = { ok: true } | { ok: false; message: string };

export async function checkProviderKey(provider: Provider, key: string): Promise<KeyCheck> {
  const { url, headers } = CHECKS[provider](key.trim());
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(8000), cache: "no-store" });
    if (response.ok) return { ok: true };
    if (response.status === 401 || response.status === 403) return { ok: false, message: "The provider rejected this key. Check that you copied all of it." };
    if (response.status === 429) return { ok: true };
    return { ok: false, message: `The provider answered ${response.status}. Try again in a minute.` };
  } catch {
    return { ok: false, message: "The provider could not be reached to check this key. Try again in a minute." };
  }
}
