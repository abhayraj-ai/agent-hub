"use client";

import { useState } from "react";
import { PROVIDER_LABELS, PROVIDERS, type Provider } from "@/lib/platform/types";

interface KeySummary {
  provider: Provider;
  last4: string;
  createdAt: string;
}

const HINTS: Record<Provider, string> = {
  openai: "Starts with sk-. From platform.openai.com → API keys.",
  anthropic: "Starts with sk-ant-. From console.anthropic.com → API keys.",
  google: "From aistudio.google.com → Get API key.",
  deepseek: "From platform.deepseek.com → API keys.",
  langsmith: "Optional. Sends traces of your chats to your own LangSmith project.",
};

function KeyRow({ provider, saved, onChange }: { provider: Provider; saved?: KeySummary; onChange: (next: KeySummary | null) => void }) {
  const [editing, setEditing] = useState(!saved);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = `key-${provider}`;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (!value.trim()) {
      setError("Paste the key first.");
      return;
    }
    setBusy(true);
    setError(null);
    const response = await fetch("/api/me/keys", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ provider, key: value }) });
    const body = (await response.json().catch(() => ({}))) as { error?: string; key?: KeySummary };
    setBusy(false);
    if (!response.ok || !body.key) {
      setError(body.error ?? "The key could not be saved.");
      return;
    }
    setValue("");
    setEditing(false);
    onChange(body.key);
  }

  async function remove() {
    setBusy(true);
    const response = await fetch(`/api/me/keys?provider=${provider}`, { method: "DELETE" });
    setBusy(false);
    if (response.ok) {
      onChange(null);
      setEditing(true);
    } else setError("The key could not be removed. Try again.");
  }

  return (
    <div className="key-row">
      <div>
        <strong style={{ fontWeight: 550 }}>{PROVIDER_LABELS[provider]}</strong>
        <div className="subtle" style={{ fontSize: 13 }}>
          {saved ? `Saved, ends in ${saved.last4}` : HINTS[provider]}
        </div>
      </div>
      {saved && !editing ? (
        <div style={{ display: "flex", gap: 6 }}>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => setEditing(true)}>
            Replace
          </button>
          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={remove}>
            Remove
          </button>
        </div>
      ) : (
        <span />
      )}
      {editing && (
        <form onSubmit={save} noValidate>
          <label htmlFor={id} className="sr-only">
            {PROVIDER_LABELS[provider]} API key
          </label>
          <input
            id={id}
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder="Paste API key"
            value={value}
            aria-invalid={Boolean(error)}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => {
              setValue(event.target.value);
              setError(null);
            }}
          />
          <button type="submit" className="btn btn-sm" disabled={busy}>
            {busy ? "Checking…" : "Save key"}
          </button>
          {saved && (
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditing(false)}>
              Cancel
            </button>
          )}
        </form>
      )}
      {error && (
        <p className="error-text" id={`${id}-error`} role="alert" style={{ gridColumn: "1 / -1", margin: 0 }}>
          {error}
        </p>
      )}
    </div>
  );
}

export function KeysManager({ initial }: { initial: KeySummary[] }) {
  const [keys, setKeys] = useState<Partial<Record<Provider, KeySummary>>>(() => Object.fromEntries(initial.map((key) => [key.provider, key])));
  return (
    <div className="panel">
      <div className="panel-body" style={{ paddingTop: 6, paddingBottom: 6 }}>
        {PROVIDERS.map((provider) => (
          <KeyRow
            key={provider}
            provider={provider}
            saved={keys[provider]}
            onChange={(next) =>
              setKeys((current) => {
                const copy = { ...current };
                if (next) copy[provider] = next;
                else delete copy[provider];
                return copy;
              })
            }
          />
        ))}
      </div>
    </div>
  );
}
