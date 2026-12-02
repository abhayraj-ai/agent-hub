import "server-only";
import { UnauthorizedError } from "@modelcontextprotocol/sdk/client/auth.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";
import type { ToolSnapshot } from "./types";
import { checkUrlShape, guardedFetch, readCapped, UnsafeUrlError } from "./url-guard";

const CLIENT_INFO = { name: "agent-studio", version: "0.3.0" };
const PROBE_TIMEOUT = 12_000;
const MAX_TOOLS = 64;

export class ProbeError extends Error {}

function headersFor(authHeader?: string | null, authValue?: string | null): Record<string, string> {
  return authHeader && authValue ? { [authHeader]: authValue } : {};
}

/** Opens a guarded, short-lived MCP client against a user-supplied endpoint. */
export async function withMcpClient<T>(
  endpoint: string,
  auth: { header?: string | null; value?: string | null },
  fn: (client: Client, signal: AbortSignal) => Promise<T>,
  timeoutMs = PROBE_TIMEOUT,
): Promise<T> {
  const url = checkUrlShape(endpoint);
  const signal = AbortSignal.timeout(timeoutMs);
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: { headers: headersFor(auth.header, auth.value) },
    fetch: (input, init) => guardedFetch(String(input), { ...init, signal }),
  });
  const client = new Client(CLIENT_INFO);
  try {
    await client.connect(transport, { signal, timeout: timeoutMs });
    return await fn(client, signal);
  } finally {
    await client.close().catch(() => undefined);
  }
}

function describeFailure(error: unknown): string {
  if (error instanceof UnsafeUrlError || error instanceof ProbeError) return error.message;
  const message = error instanceof Error ? error.message : String(error);
  const code = (error as { code?: unknown } | null)?.code;
  if (error instanceof UnauthorizedError || code === 401 || code === 403) return "The endpoint refused the request. Check the auth header and value.";
  if (/401|403|unauthori[sz]ed|forbidden/i.test(message)) return "The endpoint refused the request. Check the auth header and value.";
  if (/abort|timeout/i.test(message)) return "The endpoint did not answer within 12 seconds.";
  if (/private address|EBLOCKED/i.test(message)) return "That host resolves to a private address, which is not allowed.";
  if (/ENOTFOUND|getaddrinfo/i.test(message)) return "That host name could not be found.";
  if (/404/.test(message)) return "Nothing answered at that path. MCP servers usually live at /mcp or /api/mcp.";
  return "The endpoint did not respond like an MCP server.";
}

/** Connects to an MCP server and returns a snapshot of its tools. */
export async function probeMcp(endpoint: string, header?: string | null, value?: string | null): Promise<{ tools: ToolSnapshot[]; serverName?: string }> {
  try {
    return await withMcpClient(endpoint, { header, value }, async (client, signal) => {
      const tools: ToolSnapshot[] = [];
      let cursor: string | undefined;
      do {
        const page = await client.listTools(cursor ? { cursor } : undefined, { signal });
        for (const tool of page.tools) {
          if (tools.length >= MAX_TOOLS) break;
          tools.push({
            name: tool.name.slice(0, 128),
            description: (tool.description ?? "").slice(0, 1000),
            inputSchema: (tool.inputSchema as Record<string, unknown>) ?? null,
            readOnly: Boolean(tool.annotations?.readOnlyHint),
          });
        }
        cursor = page.nextCursor;
      } while (cursor && tools.length < MAX_TOOLS);
      if (tools.length === 0) throw new ProbeError("The server connected but offers no tools.");
      return { tools, serverName: client.getServerVersion()?.name };
    });
  } catch (error) {
    throw new ProbeError(describeFailure(error));
  }
}

const AgentCard = z.object({
  name: z.string().min(1).max(120),
  description: z.string().max(2000).default(""),
  url: z.string().url(),
  version: z.string().max(40).optional(),
  skills: z
    .array(z.object({ id: z.string().max(120), name: z.string().max(120), description: z.string().max(1000).default("") }))
    .max(50)
    .default([]),
});
export type AgentCard = z.infer<typeof AgentCard>;

function cardCandidates(endpoint: string): string[] {
  const url = checkUrlShape(endpoint);
  if (/\.json$/i.test(url.pathname)) return [url.toString()];
  return ["/.well-known/agent-card.json", "/.well-known/agent.json"].map((path) => new URL(path, url.origin).toString());
}

/** Reads an A2A agent card and turns its skills into a delegate tool. */
export async function probeA2a(endpoint: string, header?: string | null, value?: string | null): Promise<{ card: AgentCard; tools: ToolSnapshot[] }> {
  let lastError: unknown;
  for (const candidate of cardCandidates(endpoint)) {
    try {
      const response = await guardedFetch(candidate, {
        headers: { Accept: "application/json", ...headersFor(header, value) },
        signal: AbortSignal.timeout(PROBE_TIMEOUT),
      });
      if (!response.ok) {
        lastError = new ProbeError(`The agent card request returned ${response.status}.`);
        continue;
      }
      const parsed = AgentCard.safeParse(JSON.parse(await readCapped(response, 200_000)));
      if (!parsed.success) throw new ProbeError("The agent card is missing a name or url.");
      checkUrlShape(parsed.data.url);
      const skillList = parsed.data.skills.map((skill) => `- ${skill.name}: ${skill.description}`).join("\n");
      return {
        card: parsed.data,
        tools: [
          {
            name: "delegate",
            description: `Send a task to ${parsed.data.name}. ${parsed.data.description}${skillList ? `\nIt can:\n${skillList}` : ""}`.slice(0, 1000),
            inputSchema: {
              type: "object",
              properties: { task: { type: "string", description: "The full task, with every detail the agent needs." } },
              required: ["task"],
            },
            readOnly: false,
          },
        ],
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw new ProbeError(lastError instanceof ProbeError ? lastError.message : describeFailure(lastError));
}

/** Splits YAML-ish front matter (name, description) from a SKILL.md. */
export function parseSkill(markdown: string): { name: string | null; description: string | null; body: string } {
  const match = markdown.match(/^---\s*\n([\s\S]*?)\n---\s*\n?/);
  if (!match) return { name: null, description: null, body: markdown };
  const field = (key: string) => {
    const line = match[1].split("\n").find((entry) => entry.trim().startsWith(`${key}:`));
    return line ? line.slice(line.indexOf(":") + 1).trim().replace(/^["']|["']$/g, "") || null : null;
  };
  return { name: field("name"), description: field("description"), body: markdown.slice(match[0].length) };
}

export async function fetchPluginManifest(url: string): Promise<string> {
  try {
    const response = await guardedFetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(PROBE_TIMEOUT) });
    if (!response.ok) throw new ProbeError(`The plugin manifest returned ${response.status}.`);
    return await readCapped(response, 200_000);
  } catch (error) {
    throw new ProbeError(describeFailure(error));
  }
}
