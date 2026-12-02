import { qualify } from "@/lib/gateway/names";
import { hubRegistry } from "@/lib/hub";

const EFFECT_LABELS: Record<string, string> = {
  none: "No side effects",
  reads_external: "Reads the web or an API",
  writes_data: "Writes data",
  contacts_people: "Contacts people",
  spends_money: "Spends money",
};

export default function Home() {
  const capabilities = hubRegistry();
  return (
    <main>
      <h1>Agent Hub</h1>
      <p className="muted">
        One MCP endpoint in front of independently deployed agents. Each capability keeps its own code, keys and
        deployment; the hub registers it, namespaces its tools and adds auth, limits and approvals.
      </p>

      <h2>Connect</h2>
      <p>
        Point any MCP client at <code>/api/mcp</code> on this deployment (Streamable HTTP) and send{" "}
        <code>Authorization: Bearer &lt;token&gt;</code>. Tokens are issued by the hub owner.
      </p>
      <pre>
        <code>{`{
  "mcpServers": {
    "agent-hub": {
      "type": "http",
      "url": "https://<this-deployment>/api/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}`}</code>
      </pre>
      <p className="muted">
        Live status of every capability: <a href="/api/health">/api/health</a>
      </p>

      <h2>Capabilities ({capabilities.length})</h2>
      {capabilities.map((capability) => (
        <section className="card" key={capability.id} aria-labelledby={`cap-${capability.id}`}>
          <div className="card-head">
            <h3 id={`cap-${capability.id}`}>{capability.name}</h3>
            <span className={`badge badge-${capability.status}`}>{capability.status}</span>
            <span className="muted">v{capability.version}</span>
          </div>
          <p>{capability.description}</p>
          <p className="muted">
            <a href={`https://github.com/${capability.repository}`}>{capability.repository}</a>
            {" · "}
            id <code>{capability.id}</code>
          </p>
          <ul className="tools">
            {capability.tools.map((tool) => (
              <li key={tool.name}>
                <code className="tool-name">{qualify(capability.id, tool.name)}</code>
                <div>{tool.summary}</div>
                <div className="muted">
                  {EFFECT_LABELS[tool.sideEffects]}
                  {tool.requiresConfirmation ? " · asks the user first" : ""}
                  {tool.mode === "async_job" ? " · returns a job id" : ""}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
