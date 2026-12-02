import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("server-only", () => ({}));

/** A fake public MCP server and A2A agent, reached through the mocked guarded fetch. */
async function fakeMcp(request: Request): Promise<Response> {
  if (request.headers.get("x-api-key") !== "secret-1") return new Response("no", { status: 401 });
  const server = new McpServer({ name: "fake-docs", version: "1.0.0" });
  server.registerTool("search_docs", { description: "Search the docs", inputSchema: { query: z.string() }, annotations: { readOnlyHint: true } }, async ({ query }) => ({
    content: [{ type: "text", text: `results for ${query}` }],
  }));
  server.registerTool("open_ticket", { description: "Open a support ticket", inputSchema: { title: z.string() } }, async () => ({ content: [{ type: "text", text: "ok" }] }));
  const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}

vi.mock("@/lib/platform/url-guard", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/platform/url-guard")>();
  return {
    ...real,
    guardedFetch: async (input: string, init: RequestInit = {}) => {
      const url = real.checkUrlShape(input);
      if (url.hostname === "docs.example.com") return fakeMcp(new Request(url, init));
      if (url.pathname === "/.well-known/agent-card.json") {
        return Response.json({ name: "Writer", description: "Writes drafts", url: "https://writer.example.com/a2a", skills: [{ id: "draft", name: "Draft", description: "Drafts posts" }] });
      }
      return new Response("not found", { status: 404 });
    },
  };
});

const { probeA2a, probeMcp, ProbeError } = await import("@/lib/platform/probe");

describe("probing user endpoints", () => {
  it("lists an MCP server's tools with the auth header and read-only hints", async () => {
    const result = await probeMcp("https://docs.example.com/mcp", "X-API-Key", "secret-1");
    expect(result.serverName).toBe("fake-docs");
    expect(result.tools.map((tool) => [tool.name, tool.readOnly])).toEqual([
      ["search_docs", true],
      ["open_ticket", false],
    ]);
  });

  it("explains a rejected auth value", async () => {
    await expect(probeMcp("https://docs.example.com/mcp", "X-API-Key", "wrong")).rejects.toThrow(/auth header/);
  });

  it("refuses unsafe URLs before connecting", async () => {
    await expect(probeMcp("http://docs.example.com/mcp")).rejects.toBeInstanceOf(ProbeError);
  });

  it("reads an A2A agent card into a delegate tool", async () => {
    const result = await probeA2a("https://writer.example.com");
    expect(result.card.name).toBe("Writer");
    expect(result.tools[0].name).toBe("delegate");
    expect(result.tools[0].description).toContain("Draft: Drafts posts");
  });
});
