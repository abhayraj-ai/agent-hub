"use client";

import { useState } from "react";
import type { CatalogCapability } from "@/lib/studio/catalog";
import { AddAgentCard, AgentCard } from "./AgentCard";

export function AgentsBrowser({ agents }: { agents: CatalogCapability[] }) {
  const [query, setQuery] = useState("");
  const [onlineOnly, setOnlineOnly] = useState(false);
  const needle = query.trim().toLowerCase();
  const shown = agents.filter((agent) => {
    if (onlineOnly && !agent.online) return false;
    if (!needle) return true;
    return [agent.name, agent.description, ...agent.tools.map((tool) => `${tool.shortName} ${tool.description}`)]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });

  return (
    <>
      <div className="toolbar">
        <label htmlFor="agent-search" className="sr-only">
          Search agents and tools
        </label>
        <input
          id="agent-search"
          type="search"
          placeholder="Search agents and tools"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="seg" role="group" aria-label="Filter by status">
          <button type="button" aria-pressed={!onlineOnly} onClick={() => setOnlineOnly(false)}>
            All
          </button>
          <button type="button" aria-pressed={onlineOnly} onClick={() => setOnlineOnly(true)}>
            Online
          </button>
        </div>
      </div>
      {shown.length === 0 ? (
        <div className="panel empty">
          <p style={{ margin: 0 }}>No agents match “{query}”. Try a tool name such as “search” or “trip”.</p>
        </div>
      ) : (
        <div className="grid">
          {shown.map((agent) => (
            <AgentCard key={agent.id} agent={agent} />
          ))}
          {!needle && !onlineOnly && <AddAgentCard />}
        </div>
      )}
    </>
  );
}
