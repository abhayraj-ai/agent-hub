import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import { createConnector } from "@/lib/gateway/connector";
import { parseManifest, type CapabilityManifest } from "@/lib/manifest";

export function manifest(overrides: Record<string, unknown> = {}): CapabilityManifest {
  return parseManifest({
    schemaVersion: 1,
    id: "demo-agent",
    name: "Demo Agent",
    version: "1.0.0",
    description: "A capability used by the hub's tests.",
    repository: "abhayraj-ai/demo-agent",
    status: "experimental",
    mcp: { transport: "streamable-http", path: "/api/mcp" },
    endpoints: { production: "https://demo.example.com" },
    auth: { type: "bearer" },
    tools: [
      { name: "echo", summary: "Echo the message back to the caller.", sideEffects: "none" },
      {
        name: "send_message",
        summary: "Send a text message to a phone number.",
        sideEffects: "contacts_people",
        requiresConfirmation: true,
      },
      { name: "slow", summary: "Wait longer than the timeout allows.", sideEffects: "none", timeoutMs: 1000 },
    ],
    skills: [{ name: "demo", path: "skills/demo/SKILL.md" }],
    ...overrides,
  });
}

export const sentMessages: Array<{ to: string; text: string }> = [];

/** A real MCP server shaped like a capability built from the template. */
export function buildDemoServer(): McpServer {
  const server = new McpServer({ name: "demo-agent", version: "1.0.0" });
  server.registerTool(
    "echo",
    { description: "Echo the message back.", inputSchema: { message: z.string() } },
    async ({ message }) => ({ content: [{ type: "text", text: `echo: ${message}` }] }),
  );
  server.registerTool(
    "send_message",
    { description: "Send a text message.", inputSchema: { to: z.string(), text: z.string() } },
    async ({ to, text }) => {
      sentMessages.push({ to, text });
      return { content: [{ type: "text", text: `sent to ${to}` }] };
    },
  );
  server.registerTool("slow", { description: "Sleeps." }, async () => {
    await new Promise((resolve) => setTimeout(resolve, 3_000));
    return { content: [{ type: "text", text: "done" }] };
  });
  server.registerTool("undeclared", { description: "Not in the manifest." }, async () => ({
    content: [{ type: "text", text: "should never be reachable" }],
  }));
  server.registerResource(
    "skill-demo",
    "skill://demo-agent/demo",
    { mimeType: "text/markdown" },
    async (uri) => ({ contents: [{ uri: uri.href, text: "# Demo skill\nUse echo first." }] }),
  );
  return server;
}

/** Handles a request the way a capability's /api/mcp route does. */
export async function demoHandler(request: Request): Promise<Response> {
  if (request.headers.get("authorization") !== "Bearer demo-token") {
    return new Response("unauthorized", { status: 401 });
  }
  const server = buildDemoServer();
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}

/** A connector that speaks real Streamable HTTP to demoHandler, without a network. */
export function inProcessConnector(token = "demo-token") {
  return createConnector(
    (capability) =>
      new StreamableHTTPClientTransport(new URL(capability.mcp.path, capability.endpoints.production), {
        requestInit: { headers: { Authorization: `Bearer ${token}` } },
        fetch: async (input, init) => demoHandler(new Request(input, init)),
      }),
  );
}
