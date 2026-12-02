"use client";

import { useState } from "react";

export function BuyCredits({ pack, label, disabled }: { pack: string; label: string; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function buy() {
    setBusy(true);
    setError(null);
    const response = await fetch("/api/billing/checkout", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pack }) });
    const body = (await response.json().catch(() => ({}))) as { url?: string; error?: string };
    if (!response.ok || !body.url) {
      setBusy(false);
      setError(body.error ?? "Checkout could not be started.");
      return;
    }
    window.location.assign(body.url);
  }

  return (
    <>
      <button type="button" className="btn" style={{ width: "100%" }} disabled={busy || disabled} onClick={buy}>
        {busy ? "Opening checkout…" : label}
      </button>
      {error && (
        <p className="error-text" role="alert" style={{ margin: "8px 0 0" }}>
          {error}
        </p>
      )}
    </>
  );
}
