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
    <a className="card add-card" href="https://github.com/abhayraj-ai/agent-hub/blob/main/docs/adding-a-capability.md">
      <strong>Add an agent</strong>
      <span style={{ fontSize: 14, maxWidth: "30ch" }}>
        Start from the capability template and register it with one pull request.
      </span>
    </a>
  );
}
