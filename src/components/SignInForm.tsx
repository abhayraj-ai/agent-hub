"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

export function SignInForm({ next }: { next: string }) {
  const router = useRouter();
  const [token, setToken] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!token.trim()) {
      setError("Enter your hub token.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/studio/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const body = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(body.error ?? "Sign-in failed.");
        return;
      }
      router.push(next);
      router.refresh();
    } catch {
      setError("Agent Studio could not be reached. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="field">
        <label htmlFor="hub-token">Hub token</label>
        <input
          id="hub-token"
          type="password"
          autoComplete="current-password"
          value={token}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "hub-token-error" : "hub-token-hint"}
          onChange={(event) => {
            setToken(event.target.value);
            setError(null);
          }}
        />
        <small className="hint" id="hub-token-hint">
          A token from this deployment&apos;s HUB_API_TOKENS. It never leaves the server; you stay signed in for 7 days.
        </small>
        {error && (
          <p className="error-text" id="hub-token-error" role="alert">
            {error}
          </p>
        )}
      </div>
      <button type="submit" className="btn" style={{ width: "100%" }} disabled={busy}>
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
