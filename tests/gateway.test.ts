import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { beforeEach, describe, expect, it } from "vitest";
import { Gateway, MAX_RESULT_CHARS } from "@/lib/gateway/gateway";
import type { CapabilityConnector } from "@/lib/gateway/connector";
import { createHubMcpServer } from "@/lib/gateway/mcp-server";
import { inProcessConnector, manifest, sentMessages } from "./fixtures";

const SECRET = "s".repeat(32);

function gateway(options: Partial<ConstructorParameters<typeof Gateway>[0]> = {}) {
  return new Gateway({
    capabilities: [manifest()],
    connector: inProcessConnector(),
    confirmationSecret: SECRET,
    log: () => undefined,
    ...options,
  });
}

function text(result: { content: Array<{ type: string; text?: string }> }) {
  return result.content.map((block) => block.text ?? "").join("\n");
}

beforeEach(() => {
  sentMessages.length = 0;
});

describe("gateway tool list", () => {
  it("exposes meta tools and only declared, live tools, namespaced", async () => {
    const names = (await gateway().listTools()).map((tool) => tool.name);
    expect(names).toEqual([
      "hub__list_capabilities",
      "hub__read_skill",
      "demo_agent__echo",
      "demo_agent__send_message",
      "demo_agent__slow",
    ]);
  });

  it("adds annotations and the confirmation argument from the manifest", async () => {
    const tools = await gateway().listTools();
    const send = tools.find((tool) => tool.name === "demo_agent__send_message")!;
    expect(send.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: true, openWorldHint: true });
    expect(send.inputSchema.properties).toHaveProperty("confirmation_token");
    const echo = tools.find((tool) => tool.name === "demo_agent__echo")!;
    expect(echo.inputSchema.properties).not.toHaveProperty("confirmation_token");
    expect(echo.description).toContain("[Demo Agent]");
  });

  it("skips a capability that is down, disabled or deprecated", async () => {
    const down: CapabilityConnector = {
      listTools: async () => {
        throw new Error("ECONNREFUSED");
      },
      callTool: async () => {
        throw new Error("ECONNREFUSED");
      },
      readResource: async () => "",
    };
    expect((await gateway({ connector: down }).listTools()).map((t) => t.name)).toEqual([
      "hub__list_capabilities",
      "hub__read_skill",
    ]);
    expect(gateway({ disabled: new Set(["demo-agent"]) }).enabledCapabilities).toHaveLength(0);
    expect(gateway({ capabilities: [manifest({ status: "deprecated" })] }).enabledCapabilities).toHaveLength(0);
  });
});

describe("gateway tool calls", () => {
  it("routes a call over Streamable HTTP", async () => {
    const result = await gateway().callTool("demo_agent__echo", { message: "hello" });
    expect(result.isError).toBeFalsy();
    expect(text(result)).toBe("echo: hello");
  });

  it("refuses unknown and undeclared tools", async () => {
    const g = gateway();
    expect((await g.callTool("demo_agent__undeclared", {})).isError).toBe(true);
    expect((await g.callTool("nope__echo", {})).isError).toBe(true);
    expect((await g.callTool("echo", {})).isError).toBe(true);
  });

  it("asks for confirmation before contacting people, then forwards only with a valid token", async () => {
    const g = gateway();
    const args = { to: "+15555550100", text: "Running late" };

    const first = await g.callTool("demo_agent__send_message", args);
    expect(first.isError).toBeFalsy();
    expect(first.structuredContent).toMatchObject({ status: "confirmation_required" });
    expect(sentMessages).toHaveLength(0);

    const token = (first.structuredContent as { confirmationToken: string }).confirmationToken;
    const tampered = await g.callTool("demo_agent__send_message", { ...args, to: "+15555550199", confirmation_token: token });
    expect(tampered.isError).toBe(true);
    expect(sentMessages).toHaveLength(0);

    const approved = await g.callTool("demo_agent__send_message", { ...args, confirmation_token: token });
    expect(text(approved)).toBe("sent to +15555550100");
    expect(sentMessages).toEqual([args]);
  });

  it("disables confirmation tools when no secret is configured", async () => {
    const result = await gateway({ confirmationSecret: undefined }).callTool("demo_agent__send_message", { to: "x", text: "y" });
    expect(result.isError).toBe(true);
    expect(sentMessages).toHaveLength(0);
  });

  it("enforces the per-capability rate limit", async () => {
    const g = gateway({ capabilities: [manifest({ limits: { maxCallsPerMinute: 2 } })] });
    await g.callTool("demo_agent__echo", { message: "1" });
    await g.callTool("demo_agent__echo", { message: "2" });
    const third = await g.callTool("demo_agent__echo", { message: "3" });
    expect(third.isError).toBe(true);
    expect(text(third)).toMatch(/2 calls a minute/);
  });

  it("rejects oversized arguments before calling the capability", async () => {
    const result = await gateway().callTool("demo_agent__echo", { message: "x".repeat(40_000) });
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/larger than/);
  });

  it("times out slow tools", async () => {
    const result = await gateway().callTool("demo_agent__slow", {});
    expect(result.isError).toBe(true);
    expect(text(result)).toMatch(/did not answer within 1 second\./);
  });

  it("reports an unavailable capability without leaking the error", async () => {
    const result = await gateway({ connector: inProcessConnector("wrong-token") }).callTool("demo_agent__echo", { message: "x" });
    expect(result.isError).toBe(true);
    expect(text(result)).toBe("Demo Agent is unavailable right now.");
  });

  it("truncates very large results", async () => {
    const huge: CapabilityConnector = {
      listTools: async () => [],
      readResource: async () => "",
      callTool: async () => ({ content: [{ type: "text", text: "y".repeat(MAX_RESULT_CHARS + 50) }], structuredContent: { a: 1 } }),
    };
    const result = await gateway({ connector: huge }).callTool("demo_agent__echo", { message: "x" });
    expect(text(result)).toMatch(/truncated by agent-hub/);
    expect(result.structuredContent).toBeUndefined();
  });
});

describe("meta tools", () => {
  it("lists capabilities and reads a declared skill", async () => {
    const g = gateway();
    const list = await g.callTool("hub__list_capabilities", {});
    expect(text(list)).toContain("demo_agent__send_message");
    expect(text(list)).toContain("needs approval");

    const skill = await g.callTool("hub__read_skill", { capability: "demo-agent", skill: "demo" });
    expect(text(skill)).toContain("# Demo skill");
    expect((await g.callTool("hub__read_skill", { capability: "demo-agent", skill: "other" })).isError).toBe(true);
    expect((await g.callTool("hub__read_skill", { capability: "demo_agent", skill: "demo" })).isError).toBe(true);
  });
});

describe("hub MCP server", () => {
  it("serves the gateway to an MCP client end to end", async () => {
    const server = createHubMcpServer(gateway());
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await server.connect(serverTransport);
    const client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(clientTransport);

    expect(client.getInstructions()).toMatch(/hub__list_capabilities/);
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name)).toContain("demo_agent__echo");
    const result = await client.callTool({ name: "demo_agent__echo", arguments: { message: "via hub" } });
    expect(result.content).toEqual([{ type: "text", text: "echo: via hub" }]);
    await client.close();
  });
});
