"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { BotIcon, FileIcon, PackageIcon, ServerIcon } from "./Icons";

type Kind = "mcp" | "subagent" | "skill" | "plugin";

const KINDS: Array<{ id: Kind; title: string; desc: string; icon: () => React.ReactElement }> = [
  { id: "mcp", title: "MCP server", desc: "A deployed MCP endpoint. Its tools become available to your agents.", icon: ServerIcon },
  { id: "subagent", title: "Subagent", desc: "A deployed agent the orchestrator can hand tasks to, over A2A or MCP.", icon: BotIcon },
  { id: "skill", title: "Skill", desc: "A SKILL.md with instructions the orchestrator reads before acting.", icon: FileIcon },
  { id: "plugin", title: "Plugin", desc: "A plugin.json bundling MCP servers, subagents and skills together.", icon: PackageIcon },
];

const PLUGIN_EXAMPLE = `{
  "name": "Research kit",
  "description": "Search, summarise and cite.",
  "mcpServers": {
    "search": { "type": "http", "url": "https://search.example.com/mcp" }
  },
  "subagents": [
    { "name": "Writer", "url": "https://writer.example.com", "protocol": "a2a" }
  ],
  "skills": [
    { "markdown": "---\\nname: cite-sources\\ndescription: Cite every claim\\n---\\nAlways cite sources." }
  ]
}`;

interface Probe {
  name: string;
  description: string;
  tools: Array<{ name: string; description: string; readOnly: boolean }>;
  components?: Array<{ kind: string; name: string; tools: number; error?: string }>;
}

export function OnboardForm({ initialKind = "mcp" }: { initialKind?: Kind }) {
  const router = useRouter();
  const [kind, setKind] = useState<Kind>(initialKind);
  const [form, setForm] = useState({
    name: "",
    description: "",
    endpoint: "",
    protocol: "a2a",
    authHeader: "Authorization",
    authValue: "",
    markdown: "",
    pluginSource: "paste",
    manifest: "",
    manifestUrl: "",
  });
  const [busy, setBusy] = useState<"probe" | "save" | null>(null);
  const [error, setError] = useState<{ message: string; field?: string } | null>(null);
  const [probe, setProbe] = useState<Probe | null>(null);

  const set = (field: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    setForm((current) => ({ ...current, [field]: event.target.value }));
    setProbe(null);
    setError(null);
  };

  function payload(): Record<string, unknown> {
    const auth = form.authValue.trim() ? { authHeader: form.authHeader.trim() || "Authorization", authValue: form.authValue } : {};
    switch (kind) {
      case "mcp":
        return { kind, name: form.name, description: form.description, endpoint: form.endpoint, ...auth };
      case "subagent":
        return { kind, name: form.name, description: form.description, endpoint: form.endpoint, protocol: form.protocol, ...auth };
      case "skill":
        return { kind, markdown: form.markdown, ...(form.name.trim() ? { name: form.name } : {}), ...(form.description.trim() ? { description: form.description } : {}) };
      case "plugin":
        return form.pluginSource === "paste" ? { kind, manifest: form.manifest } : { kind, manifestUrl: form.manifestUrl };
    }
  }

  async function send(path: string, mode: "probe" | "save") {
    setBusy(mode);
    setError(null);
    try {
      const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload()) });
      const body = (await response.json().catch(() => ({}))) as { error?: string; field?: string; probe?: Probe; agent?: { id: string } };
      if (!response.ok) {
        setError({ message: body.error ?? `Request failed (${response.status}).`, field: body.field });
        return;
      }
      if (mode === "probe" && body.probe) setProbe(body.probe);
      if (mode === "save" && body.agent) {
        router.push(`/agents/u/${body.agent.id}?added=1`);
        router.refresh();
      }
    } catch {
      setError({ message: "Agent Studio could not be reached. Check your connection and try again." });
    } finally {
      setBusy(null);
    }
  }

  async function loadFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    if (file.size > 60_000) {
      setError({ message: "That file is larger than 60 KB.", field: "markdown" });
      return;
    }
    const text = await file.text();
    if (kind === "skill") setForm((current) => ({ ...current, markdown: text }));
    else setForm((current) => ({ ...current, manifest: text, pluginSource: "paste" }));
    setProbe(null);
  }

  const fieldError = (field: string) =>
    error?.field === field ? (
      <p className="error-text" id={`${field}-error`}>
        {error.message}
      </p>
    ) : null;
  const endpointKind = kind === "mcp" || kind === "subagent";

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void send("/api/me/agents", "save");
      }}
    >
      <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="sr-only">What are you adding?</legend>
        <div className="kind-grid">
          {KINDS.map(({ id, title, desc, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className="kind-card"
              aria-pressed={kind === id}
              onClick={() => {
                setKind(id);
                setProbe(null);
                setError(null);
              }}
            >
              <span className="kind-icon">
                <Icon />
              </span>
              <strong>{title}</strong>
              <span className="desc">{desc}</span>
            </button>
          ))}
        </div>
      </fieldset>

      <section className="panel" aria-labelledby="details-title">
        <div className="panel-head">
          <h2 id="details-title" style={{ fontFamily: "var(--sans)" }}>
            {KINDS.find((entry) => entry.id === kind)?.title} details
          </h2>
        </div>
        <div className="panel-body">
          <div className="form-grid">
            {kind !== "plugin" && (
              <div className="field">
                <label htmlFor="ob-name">
                  Name{kind !== "mcp" && <span className="optional"> (optional)</span>}
                </label>
                <input id="ob-name" type="text" value={form.name} onChange={set("name")} aria-invalid={error?.field === "name"} placeholder={kind === "skill" ? "Read from the file if left empty" : "e.g. Company docs"} />
                {fieldError("name")}
              </div>
            )}
            {kind !== "plugin" && (
              <div className="field">
                <label htmlFor="ob-desc">
                  Description<span className="optional"> (optional)</span>
                </label>
                <input id="ob-desc" type="text" value={form.description} onChange={set("description")} placeholder="When should the orchestrator use it?" />
              </div>
            )}

            {endpointKind && (
              <div className="field span-2">
                <label htmlFor="ob-endpoint">{kind === "mcp" ? "MCP endpoint URL" : "Agent URL"}</label>
                <input
                  id="ob-endpoint"
                  type="text"
                  inputMode="url"
                  value={form.endpoint}
                  onChange={set("endpoint")}
                  aria-invalid={error?.field === "endpoint"}
                  aria-describedby="ob-endpoint-hint"
                  placeholder={kind === "mcp" ? "https://your-app.vercel.app/api/mcp" : "https://your-agent.example.com"}
                />
                <small className="hint" id="ob-endpoint-hint">
                  {kind === "mcp"
                    ? "A Streamable HTTP MCP server, deployed and reachable over https."
                    : form.protocol === "a2a"
                      ? "The agent's base URL. Agent Studio reads its card from /.well-known/agent-card.json."
                      : "The agent's MCP endpoint."}
                </small>
                {fieldError("endpoint")}
              </div>
            )}

            {kind === "subagent" && (
              <div className="field span-2">
                <span className="label" id="ob-protocol">
                  Protocol
                </span>
                <div className="radio-row" role="radiogroup" aria-labelledby="ob-protocol">
                  {[
                    ["a2a", "A2A agent card"],
                    ["mcp", "MCP endpoint"],
                  ].map(([value, text]) => (
                    <label key={value}>
                      <input type="radio" name="protocol" value={value} checked={form.protocol === value} onChange={set("protocol")} />
                      {text}
                    </label>
                  ))}
                </div>
              </div>
            )}

            {endpointKind && (
              <>
                <div className="field">
                  <label htmlFor="ob-auth-header">
                    Auth header<span className="optional"> (optional)</span>
                  </label>
                  <input id="ob-auth-header" type="text" value={form.authHeader} onChange={set("authHeader")} aria-invalid={error?.field === "authHeader"} />
                  {fieldError("authHeader")}
                </div>
                <div className="field">
                  <label htmlFor="ob-auth-value">
                    Auth value<span className="optional"> (optional)</span>
                  </label>
                  <input id="ob-auth-value" type="password" autoComplete="off" value={form.authValue} onChange={set("authValue")} placeholder="Bearer …" aria-describedby="ob-auth-hint" />
                  <small className="hint" id="ob-auth-hint">
                    Encrypted on the server. Only its last four characters are shown again.
                  </small>
                </div>
              </>
            )}

            {kind === "skill" && (
              <div className="field span-2">
                <label htmlFor="ob-markdown">SKILL.md</label>
                <textarea
                  id="ob-markdown"
                  value={form.markdown}
                  onChange={set("markdown")}
                  style={{ minHeight: 220, fontFamily: "var(--mono)", fontSize: 13 }}
                  aria-invalid={error?.field === "markdown"}
                  aria-describedby="ob-markdown-hint"
                  placeholder={"---\nname: release-notes\ndescription: Writes release notes from merged pull requests\n---\n\n# Steps\n1. …"}
                />
                <small className="hint" id="ob-markdown-hint">
                  Paste it, or{" "}
                  <label className="linkish" style={{ display: "inline", fontWeight: 450, fontSize: "inherit" }}>
                    upload a .md file
                    <input type="file" accept=".md,text/markdown,text/plain" className="sr-only" onChange={loadFile} />
                  </label>
                  . Up to 60 KB.
                </small>
                {fieldError("markdown")}
              </div>
            )}

            {kind === "plugin" && (
              <>
                <div className="field span-2">
                  <span className="label" id="ob-source">
                    Source
                  </span>
                  <div className="radio-row" role="radiogroup" aria-labelledby="ob-source">
                    {[
                      ["paste", "Paste plugin.json"],
                      ["url", "From a URL"],
                    ].map(([value, text]) => (
                      <label key={value}>
                        <input type="radio" name="pluginSource" value={value} checked={form.pluginSource === value} onChange={set("pluginSource")} />
                        {text}
                      </label>
                    ))}
                  </div>
                </div>
                {form.pluginSource === "paste" ? (
                  <div className="field span-2">
                    <label htmlFor="ob-manifest">plugin.json</label>
                    <textarea
                      id="ob-manifest"
                      value={form.manifest}
                      onChange={set("manifest")}
                      style={{ minHeight: 260, fontFamily: "var(--mono)", fontSize: 13 }}
                      placeholder={PLUGIN_EXAMPLE}
                      aria-describedby="ob-manifest-hint"
                    />
                    <small className="hint" id="ob-manifest-hint">
                      Paste it, or{" "}
                      <label className="linkish" style={{ display: "inline", fontWeight: 450, fontSize: "inherit" }}>
                        upload the file
                        <input type="file" accept=".json,application/json" className="sr-only" onChange={loadFile} />
                      </label>
                      . Up to 12 parts; each endpoint is checked before saving.
                    </small>
                  </div>
                ) : (
                  <div className="field span-2">
                    <label htmlFor="ob-manifest-url">plugin.json URL</label>
                    <input id="ob-manifest-url" type="text" inputMode="url" value={form.manifestUrl} onChange={set("manifestUrl")} placeholder="https://raw.githubusercontent.com/you/plugin/main/plugin.json" />
                  </div>
                )}
              </>
            )}
          </div>

          {error && !error.field && (
            <p className="error-text" role="alert" style={{ marginTop: 0 }}>
              {error.message}
            </p>
          )}

          {probe && (
            <div className="notice" role="status" style={{ marginTop: 4 }}>
              {kind === "plugin" && probe.components ? (
                <>
                  <p style={{ margin: "0 0 10px" }}>
                    <strong>{probe.name}</strong> bundles {probe.components.length} parts.
                  </p>
                  <ul className="probe-list">
                    {probe.components.map((part) => (
                      <li key={`${part.kind}-${part.name}`}>
                        <span>
                          <span className="tag kind-tag">{part.kind}</span> {part.name}
                        </span>
                        <span className={part.error ? "error-text" : "subtle"} style={{ fontSize: 13, margin: 0 }}>
                          {part.error ?? (part.kind === "skill" ? "Ready" : `Connected, ${part.tools} tools`)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              ) : kind === "skill" ? (
                <p style={{ margin: 0 }}>
                  Skill <strong>{probe.name}</strong> is ready to add.{probe.description ? ` ${probe.description}` : ""}
                </p>
              ) : (
                <>
                  <p style={{ margin: "0 0 10px" }}>
                    Connected. Found {probe.tools.length} {probe.tools.length === 1 ? "tool" : "tools"}.
                  </p>
                  <ul className="probe-list">
                    {probe.tools.slice(0, 8).map((tool) => (
                      <li key={tool.name}>
                        <span className="mono">{tool.name}</span>
                        <span className="subtle" style={{ fontSize: 13 }}>
                          {tool.description.slice(0, 160) || "No description"}
                        </span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          )}
        </div>
        <div className="panel-foot">
          <button type="submit" className="btn" disabled={busy !== null}>
            {busy === "save" ? "Checking and adding…" : "Add agent"}
          </button>
          <button type="button" className="btn btn-secondary" disabled={busy !== null} onClick={() => send("/api/me/agents/probe", "probe")}>
            {busy === "probe" ? "Testing…" : kind === "skill" || (kind === "plugin" && form.pluginSource === "paste") ? "Check" : "Test connection"}
          </button>
          <span className="subtle" style={{ fontSize: 13 }}>
            Private to you until you publish it.
          </span>
        </div>
      </section>
    </form>
  );
}
