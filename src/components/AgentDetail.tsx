"use client";

import { useState } from "react";
import type { CatalogCapability } from "@/lib/studio/catalog";
import { Markdown } from "./Markdown";
import type { ObjectSchema } from "./SchemaForm";
import { ToolRunner } from "./ToolRunner";

const EFFECTS: Record<string, string> = {
  none: "No side effects",
  reads_external: "Reads the web or an API",
  writes_data: "Writes data",
  contacts_people: "Contacts people",
  spends_money: "Spends money",
};

type Tab = "tools" | "skill" | "details";

export function AgentDetail({
  agent,
  skills,
  owner,
  endpointHost,
}: {
  agent: CatalogCapability;
  skills: Array<{ name: string; text: string | null }>;
  owner: boolean;
  endpointHost: string;
}) {
  const [tab, setTab] = useState<Tab>("tools");
  const [selected, setSelected] = useState(agent.tools[0]?.name ?? "");
  const tool = agent.tools.find((entry) => entry.name === selected) ?? agent.tools[0];

  const tabs: Array<{ id: Tab; label: string }> = [
    { id: "tools", label: `Tools (${agent.tools.length})` },
    { id: "skill", label: "Skill" },
    { id: "details", label: "Details" },
  ];

  return (
    <>
      <div className="tabs" role="tablist" aria-label={`${agent.name} sections`}>
        {tabs.map((entry) => (
          <button
            key={entry.id}
            id={`tab-${entry.id}`}
            role="tab"
            type="button"
            aria-selected={tab === entry.id}
            aria-controls={`panel-${entry.id}`}
            onClick={() => setTab(entry.id)}
          >
            {entry.label}
          </button>
        ))}
      </div>

      {tab === "tools" && (
        <div role="tabpanel" id="panel-tools" aria-labelledby="tab-tools" className="playground">
          <div className="tool-list" role="list">
            {agent.tools.map((entry) => (
              <button
                key={entry.name}
                type="button"
                role="listitem"
                className="tool-item"
                aria-current={entry.name === tool?.name}
                onClick={() => setSelected(entry.name)}
              >
                <span className="name">{entry.shortName}</span>
                <span className="desc">{entry.description}</span>
              </button>
            ))}
          </div>
          {tool && (
            <section className="panel" aria-labelledby="tool-title">
              <div className="panel-head">
                <h2 id="tool-title">{tool.shortName}</h2>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <span className="tag">{EFFECTS[tool.sideEffects] ?? tool.sideEffects}</span>
                  {tool.requiresConfirmation && <span className="tag tag-warn">Asks before acting</span>}
                  <span className="tag">Up to {Math.round(tool.timeoutMs / 1000)} s</span>
                </div>
              </div>
              <ToolRunner
                key={tool.name}
                tool={tool.name}
                schema={tool.inputSchema as ObjectSchema | null}
                owner={owner}
                slowHint={tool.timeoutMs > 20_000}
                returnTo={`/agents/${agent.id}`}
              />
            </section>
          )}
        </div>
      )}

      {tab === "skill" && (
        <div role="tabpanel" id="panel-skill" aria-labelledby="tab-skill" className="panel">
          <div className="panel-body">
            <p className="muted" style={{ marginTop: 0, fontSize: 14 }}>
              The instructions this agent publishes so the orchestrator knows when and how to use it.
            </p>
            {skills.map((skill) =>
              skill.text ? (
                <Markdown key={skill.name} className="md">
                  {skill.text.replace(/^---\n[\s\S]*?\n---\n/, "")}
                </Markdown>
              ) : (
                <p key={skill.name} className="muted">
                  The <code>{skill.name}</code> skill can&apos;t be read while the agent is offline.
                </p>
              ),
            )}
          </div>
        </div>
      )}

      {tab === "details" && (
        <div role="tabpanel" id="panel-details" aria-labelledby="tab-details" className="panel">
          <div className="panel-body">
            <dl className="facts">
              <dt>Identifier</dt>
              <dd className="mono">{agent.id}</dd>
              <dt>Version</dt>
              <dd>{agent.version}</dd>
              <dt>Release stage</dt>
              <dd>{agent.status}</dd>
              <dt>Endpoint</dt>
              <dd className="mono">{endpointHost}</dd>
              <dt>Source</dt>
              <dd>
                <a href={`https://github.com/${agent.repository}`}>{agent.repository}</a>
              </dd>
              <dt>Tool names for MCP clients</dt>
              <dd className="mono">{agent.tools.map((entry) => entry.name).join(", ")}</dd>
            </dl>
          </div>
        </div>
      )}
    </>
  );
}
