import Link from "next/link";
import type { CatalogCapability } from "@/lib/studio/catalog";
import { AgentAvatar } from "./AgentAvatar";

export function AgentCard({ agent }: { agent: CatalogCapability }) {
  const asksFirst = agent.tools.some((tool) => tool.requiresConfirmation);
  return (
    <Link href={`/agents/${agent.id}`} className="card agent-card">
      <div className="agent-card-head">
        <AgentAvatar id={agent.id} name={agent.name} online={agent.online} />
        <div style={{ minWidth: 0 }}>
          <h3>{agent.name}</h3>
          <span className={`status ${agent.online ? "on" : "off"}`}>{agent.online ? "Online" : "Offline"}</span>
          <span className="subtle" style={{ fontSize: 12.5 }}>
            {" "}
            · v{agent.version}
          </span>
        </div>
      </div>
      <p>{agent.description}</p>
      <div className="agent-card-foot">
        {agent.tools.map((tool) => (
          <span className="tool-pill" key={tool.name}>
            {tool.shortName}
          </span>
        ))}
        {asksFirst && <span className="tag tag-warn">Asks before acting</span>}
      </div>
    </Link>
  );
}

export function AddAgentCard() {
  return (
    <Link className="card add-card" href="/agents/new">
      <strong>Add an agent</strong>
      <span style={{ fontSize: 14, maxWidth: "30ch" }}>Connect an MCP server, a deployed subagent, a skill or a plugin.</span>
    </Link>
  );
}

const KIND_LABEL = { mcp: "MCP server", subagent: "Subagent", skill: "Skill", plugin: "Plugin" } as const;

export function UserAgentCard({
  agent,
}: {
  agent: { id: string; slug: string; name: string; description: string; kind: keyof typeof KIND_LABEL; tools: Array<{ name: string }>; visibility: string; status: string; endpoint: string | null };
}) {
  return (
    <Link href={`/agents/u/${agent.id}`} className="card agent-card">
      <div className="agent-card-head">
        <AgentAvatar id={agent.slug} name={agent.name} online={Boolean(agent.endpoint) && agent.status === "ok"} />
        <div style={{ minWidth: 0 }}>
          <h3>{agent.name}</h3>
          <span className="subtle" style={{ fontSize: 12.5 }}>
            {KIND_LABEL[agent.kind]}
            {agent.visibility === "public" ? ", published" : ", private"}
          </span>
        </div>
      </div>
      <p>{agent.description || (agent.kind === "skill" ? "Instructions the orchestrator reads before acting." : "No description yet.")}</p>
      {agent.tools.length > 0 && (
        <div className="agent-card-foot">
          {agent.tools.slice(0, 4).map((tool) => (
            <span className="tool-pill" key={tool.name}>
              {tool.name}
            </span>
          ))}
          {agent.tools.length > 4 && <span className="subtle" style={{ fontSize: 12.5 }}>+{agent.tools.length - 4} more</span>}
        </div>
      )}
    </Link>
  );
}
