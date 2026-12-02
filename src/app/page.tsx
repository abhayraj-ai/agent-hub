import Link from "next/link";
import { StatusLight } from "@/components/StatusLight";
import { loadCatalog } from "@/lib/studio/catalog";
import { isOwner } from "@/lib/studio/owner";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [catalog, owner] = await Promise.all([loadCatalog(), isOwner()]);
  const toolCount = catalog.reduce((sum, capability) => sum + capability.tools.length, 0);
  const online = catalog.filter((capability) => capability.online).length;

  return (
    <>
      <div className="intro">
        <h1>Independent agents, on one switchboard.</h1>
        <p className="muted">
          Each agent lives in its own repo with its own deploy and keys. Agent Studio plugs them into one MCP hub, so
          they can be browsed, run one tool at a time, or chained by an orchestrator in the chat.
        </p>
        <p className="muted">
          {catalog.length} agents, {toolCount} tools, {online} online now.{" "}
          {owner ? (
            <Link href="/chat">Open the chat</Link>
          ) : (
            <>Browsing is open to everyone; running agents is for the owner.</>
          )}
        </p>
      </div>

      <section aria-label="Connected agents" className="board">
        {catalog.map((capability) => (
          <div className="channel" key={capability.id}>
            <div className="channel-head">
              <h2>
                <Link href={`/capabilities/${capability.id}`}>{capability.name}</Link>
              </h2>
              <div className="channel-meta">
                <StatusLight online={capability.online} /> · v{capability.version} · {capability.status}
              </div>
              <p className="muted" style={{ marginTop: 10, marginBottom: 0, fontSize: 15 }}>
                {capability.description}
              </p>
            </div>
            <div className="jacks" aria-label={`${capability.name} tools`}>
              {capability.tools.map((tool) => (
                <Link
                  key={tool.name}
                  href={`/capabilities/${capability.id}#${tool.shortName}`}
                  className={`jack${tool.inputSchema ? " live" : ""}${tool.requiresConfirmation ? " risky" : ""}`}
                  title={`${tool.description}${tool.inputSchema ? "" : " (offline)"}`}
                >
                  {tool.shortName}
                </Link>
              ))}
            </div>
          </div>
        ))}
      </section>

      <section className="section">
        <h2>Add the next agent</h2>
        <p className="muted" style={{ maxWidth: "62ch" }}>
          Start a repo from the{" "}
          <a href="https://github.com/abhayraj-ai/agent-capability-template">capability template</a>, describe its tools in{" "}
          <code>capability.json</code>, deploy it, and register it with one pull request to{" "}
          <a href="https://github.com/abhayraj-ai/agent-hub">agent-hub</a>. It shows up here with no change to the
          studio&apos;s code.
        </p>
      </section>
    </>
  );
}
