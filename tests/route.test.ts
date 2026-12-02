import { afterEach, describe, expect, it, vi } from "vitest";

const INIT = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1.0.0" } },
};

function post(headers: Record<string, string> = {}) {
  return new Request("https://hub.example.com/api/mcp", {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers },
    body: JSON.stringify(INIT),
  });
}

async function loadRoute() {
  vi.resetModules();
  return import("@/app/api/mcp/route");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("/api/mcp", () => {
  it("fails closed when no hub tokens are configured", async () => {
    vi.stubEnv("HUB_API_TOKENS", "");
    const { POST } = await loadRoute();
    expect((await POST(post({ authorization: "Bearer anything" }))).status).toBe(503);
  });

  it("rejects a missing or wrong token", async () => {
    vi.stubEnv("HUB_API_TOKENS", "right-token");
    const { POST } = await loadRoute();
    expect((await POST(post())).status).toBe(401);
    expect((await POST(post({ authorization: "Bearer wrong" }))).status).toBe(401);
  });

  it("initialises an MCP session with a valid token", async () => {
    vi.stubEnv("HUB_API_TOKENS", "right-token");
    const { POST } = await loadRoute();
    const response = await POST(post({ authorization: "Bearer right-token" }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.result.serverInfo.name).toBe("agent-hub");
  });

  it("refuses GET because the server is stateless", async () => {
    const { GET } = await loadRoute();
    expect(GET().status).toBe(405);
  });
});
