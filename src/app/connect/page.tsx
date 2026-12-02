import type { Metadata } from "next";
import { headers } from "next/headers";
import { CopyBlock } from "@/components/CopyBlock";

export const metadata: Metadata = { title: "Connect a client" };

export default async function Connect() {
  const host = (await headers()).get("host") ?? "your-hub.example.com";
  const base = `${host.startsWith("localhost") || host.startsWith("127.") ? "http" : "https"}://${host}`;
  const config = `{
  "mcpServers": {
    "agent-hub": {
      "type": "http",
      "url": "${base}/api/mcp",
      "headers": { "Authorization": "Bearer <hub token>" }
    }
  }
}`;
  return (
    <div className="page page-narrow">
      <header className="page-head">
        <div>
          <h1>Connect a client</h1>
          <p>
            Every agent here is also one MCP server. Claude, Cursor or any MCP client can use the whole fleet through a
            single endpoint.
          </p>
        </div>
      </header>
      <ol className="steps-list">
        <li>
          <div>
            <h3>Get a hub token</h3>
            <p className="muted" style={{ margin: 0 }}>
              The owner issues tokens through the <code>HUB_API_TOKENS</code> setting of this deployment. Keep it out of
              shared files and repositories.
            </p>
          </div>
        </li>
        <li>
          <div style={{ minWidth: 0 }}>
            <h3>Add the server to your client</h3>
            <p className="muted" style={{ marginTop: 0 }}>
              Paste this into your client&apos;s MCP settings and replace the placeholder with your token.
            </p>
            <CopyBlock code={config} label="MCP configuration" />
          </div>
        </li>
        <li>
          <div>
            <h3>Start with the hub tools</h3>
            <p className="muted" style={{ margin: 0 }}>
              Call <code>hub__list_capabilities</code> to see the agents, read one with <code>hub__read_skill</code>, then
              call tools by their full names. Live status is at <a href="/api/health">/api/health</a>.
            </p>
          </div>
        </li>
      </ol>
    </div>
  );
}
