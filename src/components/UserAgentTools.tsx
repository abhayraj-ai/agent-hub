"use client";

import { useState } from "react";
import type { ToolSnapshot } from "@/lib/platform/types";
import type { ObjectSchema } from "./SchemaForm";
import { ToolRunner } from "./ToolRunner";

export function UserAgentTools({ id, tools, canRun }: { id: string; tools: ToolSnapshot[]; canRun: boolean }) {
  const [selected, setSelected] = useState(tools[0]?.name ?? "");
  const tool = tools.find((entry) => entry.name === selected) ?? tools[0];
  if (!tool) return <p className="muted">No tools were found the last time this agent was checked.</p>;
  return (
    <div className="playground">
      <div className="tool-list" role="list">
        {tools.map((entry) => (
          <button key={entry.name} type="button" role="listitem" className="tool-item" aria-current={entry.name === tool.name} onClick={() => setSelected(entry.name)}>
            <span className="name">{entry.name}</span>
            <span className="desc">{entry.description.slice(0, 180) || "No description"}</span>
          </button>
        ))}
      </div>
      <section className="panel" aria-labelledby="utool-title">
        <div className="panel-head">
          <h2 id="utool-title">{tool.name}</h2>
          <span className={`tag${tool.readOnly ? "" : " tag-warn"}`}>{tool.readOnly ? "Read-only" : "Asks before acting"}</span>
        </div>
        {canRun ? (
          <ToolRunner
            key={tool.name}
            tool={tool.name}
            schema={(tool.inputSchema as ObjectSchema | null) ?? { type: "object", properties: {} }}
            owner
            slowHint
            returnTo={`/agents/u/${id}`}
            runUrl={`/api/me/agents/${id}/run`}
          />
        ) : (
          <div className="panel-body">
            <p className="muted" style={{ margin: 0 }}>
              Add this agent to your own list to run it with your own access.
            </p>
          </div>
        )}
      </section>
    </div>
  );
}
