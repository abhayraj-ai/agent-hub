"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Publish, re-check and remove controls for the owner of an agent. */
export function UserAgentActions({
  id,
  visibility,
  hasEndpoint,
  hasSecret,
}: {
  id: string;
  visibility: "private" | "public";
  hasEndpoint: boolean;
  hasSecret: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  async function patch(body: Record<string, unknown>, label: string) {
    setBusy(label);
    setError(null);
    const response = await fetch(`/api/me/agents/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setBusy(null);
    if (!response.ok) {
      setError(((await response.json().catch(() => ({}))) as { error?: string }).error ?? "That didn't work. Try again.");
      return;
    }
    router.refresh();
  }

  async function remove() {
    setBusy("delete");
    const response = await fetch(`/api/me/agents/${id}`, { method: "DELETE" });
    setBusy(null);
    if (!response.ok) {
      setError("The agent could not be removed. Try again.");
      return;
    }
    router.push("/agents");
    router.refresh();
  }

  return (
    <div style={{ display: "grid", gap: 8, justifyItems: "end" }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
        {hasEndpoint && (
          <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => patch({ refresh: true }, "refresh")}>
            {busy === "refresh" ? "Checking…" : "Check connection"}
          </button>
        )}
        <button
          type="button"
          className="btn btn-secondary"
          disabled={busy !== null}
          onClick={() => patch({ visibility: visibility === "public" ? "private" : "public" }, "visibility")}
        >
          {busy === "visibility" ? "Saving…" : visibility === "public" ? "Make private" : "Publish to catalog"}
        </button>
        {confirmDelete ? (
          <>
            <button type="button" className="btn btn-danger" disabled={busy !== null} onClick={remove}>
              {busy === "delete" ? "Removing…" : "Remove for good"}
            </button>
            <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(false)}>
              Keep
            </button>
          </>
        ) : (
          <button type="button" className="btn btn-ghost" onClick={() => setConfirmDelete(true)}>
            Remove
          </button>
        )}
      </div>
      {visibility === "private" && hasSecret && (
        <p className="subtle" style={{ margin: 0, fontSize: 12.5 }}>
          Publishing shares the URL and tools, never your auth value.
        </p>
      )}
      {error && (
        <p className="error-text" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}
    </div>
  );
}

/** Lets a signed-in visitor add a published agent to their own list. */
export function AddToMine({ id, authHeader }: { id: string; authHeader: string | null }) {
  const router = useRouter();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const response = await fetch(`/api/me/agents/${id}/copy`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(value.trim() ? { authValue: value } : {}),
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string; agent?: { id: string } };
    setBusy(false);
    if (!response.ok || !body.agent) {
      setError(body.error ?? "It could not be added. Try again.");
      return;
    }
    router.push(`/agents/u/${body.agent.id}?added=1`);
  }

  return (
    <form onSubmit={add} style={{ display: "grid", gap: 8, justifyItems: "end" }}>
      {authHeader && (
        <div style={{ width: 260 }}>
          <label htmlFor="copy-auth" style={{ fontSize: 12.5 }}>
            Your {authHeader} value
          </label>
          <input id="copy-auth" type="password" autoComplete="off" value={value} onChange={(event) => setValue(event.target.value)} />
        </div>
      )}
      <button type="submit" className="btn" disabled={busy}>
        {busy ? "Adding…" : "Add to my agents"}
      </button>
      {error && (
        <p className="error-text" role="alert" style={{ margin: 0 }}>
          {error}
        </p>
      )}
    </form>
  );
}
