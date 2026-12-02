import type { Metadata } from "next";
import { headers } from "next/headers";

export const metadata: Metadata = { title: "Connect a client" };

export default async function Connect() {
  const host = (await headers()).get("host") ?? "your-hub.example.com";
  const base = `${host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https"}://${host}`;
  return (
    <>
      <div className="intro">
        <h1>Connect a client</h1>
        <p className="muted">
          The same agents are available to any MCP client, such as Claude or Cursor, through one Streamable HTTP
          endpoint. The owner issues the bearer token.
        </p>
      </div>
      <div className="panel" style={{ maxWidth: 760 }}>
        <pre className="block">
          <code>{`{
  "mcpServers": {
    "agent-hub": {
      "type": "http",
      "url": "${base}/api/mcp",
      "headers": { "Authorization": "Bearer <token>" }
    }
  }
}`}</code>
        </pre>
        <p className="muted" style={{ marginTop: 14, marginBottom: 0 }}>
          Start with <code>hub__list_capabilities</code>, read a skill with <code>hub__read_skill</code>, then call
          tools by their full names. Live status: <a href="/api/health">/api/health</a>.
        </p>
      </div>
    </>
  );
}
