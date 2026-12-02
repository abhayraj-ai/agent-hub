import type { Metadata } from "next";
import { AgentsBrowser } from "@/components/AgentsBrowser";
import { loadCatalog } from "@/lib/studio/catalog";

export const metadata: Metadata = { title: "Agents" };
export const dynamic = "force-dynamic";

export default async function Agents() {
  const catalog = await loadCatalog();
  const tools = catalog.reduce((sum, agent) => sum + agent.tools.length, 0);
  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Agents</h1>
          <p>
            {catalog.length} agents with {tools} tools. Each one is its own repository and deploy, connected to this hub over
            MCP.
          </p>
        </div>
      </header>
      <AgentsBrowser agents={catalog} />
    </div>
  );
}
