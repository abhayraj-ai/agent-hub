import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { CallToolResult, Tool } from "@modelcontextprotocol/sdk/types.js";
import type { CapabilityManifest } from "../manifest";

/**
 * How the gateway talks to a capability. The HTTP connector is used in
 * production; tests pass a connector wired to in-memory servers.
 */
export interface CapabilityConnector {
  listTools(capability: CapabilityManifest, signal: AbortSignal): Promise<Tool[]>;
  callTool(
    capability: CapabilityManifest,
    tool: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<CallToolResult>;
  readResource(capability: CapabilityManifest, uri: string, signal: AbortSignal): Promise<string>;
}

type TransportFactory = (capability: CapabilityManifest) => Transport | Promise<Transport>;

const CLIENT_INFO = { name: "agent-hub-gateway", version: "0.1.0" };

/**
 * Opens a short-lived MCP client per operation. Capabilities run stateless
 * (no session id), which suits serverless hosting on both sides.
 */
export function createConnector(makeTransport: TransportFactory): CapabilityConnector {
  async function withClient<T>(capability: CapabilityManifest, fn: (client: Client) => Promise<T>): Promise<T> {
    const client = new Client(CLIENT_INFO);
    await client.connect(await makeTransport(capability));
    try {
      return await fn(client);
    } finally {
      await client.close().catch(() => undefined);
    }
  }

  return {
    async listTools(capability, signal) {
      return withClient(capability, async (client) => {
        const tools: Tool[] = [];
        let cursor: string | undefined;
        do {
          const page = await client.listTools(cursor ? { cursor } : undefined, { signal });
          tools.push(...page.tools);
          cursor = page.nextCursor;
        } while (cursor && tools.length < 200);
        return tools;
      });
    },
    async callTool(capability, tool, args, signal) {
      return withClient(capability, async (client) => {
        const result = await client.callTool({ name: tool, arguments: args }, undefined, {
          signal,
          timeout: 60_000,
        });
        return result as CallToolResult;
      });
    },
    async readResource(capability, uri, signal) {
      return withClient(capability, async (client) => {
        const result = await client.readResource({ uri }, { signal });
        return result.contents
          .map((content) => ("text" in content && typeof content.text === "string" ? content.text : ""))
          .join("\n");
      });
    },
  };
}

/**
 * Production connector: Streamable HTTP with a bearer token for the
 * capability, either a configured shared token or the hub's Vercel OIDC token.
 */
export function createHttpConnector(
  getToken: (capability: CapabilityManifest) => string | undefined | Promise<string | undefined>,
): CapabilityConnector {
  return createConnector(async (capability) => {
    const token = await getToken(capability);
    if (!token) throw new Error(`no token configured for capability ${capability.id}`);
    const url = new URL(capability.mcp.path, capability.endpoints.production);
    return new StreamableHTTPClientTransport(url, {
      requestInit: { headers: { Authorization: `Bearer ${token}` } },
    });
  });
}
