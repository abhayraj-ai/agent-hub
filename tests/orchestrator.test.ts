import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessage, type BaseMessage } from "@langchain/core/messages";
import type { ChatResult } from "@langchain/core/outputs";
import { Command } from "@langchain/langgraph";
import { toUIMessageStream } from "@ai-sdk/langchain";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/hub", () => ({
  hubGateway: () => ({ listTools: async () => [], callTool: async () => ({ content: [] }) }),
  hubRegistry: () => [],
}));
const callUserTool = vi.fn(async () => ({ isError: false, text: "ticket #42 opened" }));
vi.mock("@/lib/platform/remote", () => ({ callUserTool }));

const { buildOrchestrator, buildToolbox, OUT_OF_CREDITS } = await import("@/lib/platform/orchestrator");

/** A scripted chat model: returns the next queued reply on each call. */
class ScriptedModel extends BaseChatModel {
  constructor(private replies: AIMessage[]) {
    super({});
  }
  _llmType() {
    return "scripted";
  }
  bindTools() {
    return this as never;
  }
  async _generate(messages: BaseMessage[]): Promise<ChatResult> {
    void messages;
    const message = this.replies.shift() ?? new AIMessage("(no more replies)");
    return { generations: [{ message, text: String(message.content) }] };
  }
}

const agent = {
  id: "11111111-1111-1111-1111-111111111111",
  ownerId: "user_1",
  kind: "mcp" as const,
  slug: "support-desk",
  name: "Support desk",
  description: "Tickets",
  endpoint: "https://desk.example.com/mcp",
  protocol: "mcp" as const,
  authHeader: null,
  authLast4: null,
  hasSecret: false,
  skillMarkdown: null,
  tools: [
    { name: "search_tickets", description: "Search", inputSchema: { type: "object", properties: { q: { type: "string" } } }, readOnly: true },
    { name: "open_ticket", description: "Open a ticket", inputSchema: { type: "object", properties: { title: { type: "string" } }, required: ["title"] }, readOnly: false },
  ],
  card: null,
  pluginId: null,
  visibility: "private" as const,
  status: "ok" as const,
  statusDetail: null,
  checkedAt: null,
  createdAt: "",
};

const skill = { ...agent, id: "22222222-2222-2222-2222-222222222222", kind: "skill" as const, slug: "triage", name: "Triage", endpoint: null, tools: [], skillMarkdown: "---\nname: triage\n---\nAlways search first." };

async function collect(stream: ReadableStream) {
  const chunks: Array<{ type: string; [key: string]: unknown }> = [];
  const reader = toUIMessageStream(stream as never).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return chunks;
    chunks.push(value as never);
  }
}

describe("LangGraph orchestrator", () => {
  it("gates side-effect tools behind approval and resumes after the user approves", async () => {
    const toolbox = await buildToolbox({ userAgents: [agent, skill] });
    expect(toolbox.tools.map((entry) => entry.name).sort()).toEqual(["skills__read", "u_support_desk__open_ticket", "u_support_desk__search_tickets", "ui__render"]);
    expect(Object.keys(toolbox.interruptOn)).toEqual(["u_support_desk__open_ticket"]);
    expect(toolbox.prompt).toContain("triage");

    const model = new ScriptedModel([
      new AIMessage({ content: "", tool_calls: [{ id: "call_1", name: "u_support_desk__open_ticket", args: { title: "Printer on fire" } }] }),
      new AIMessage("Opened ticket #42."),
    ]);
    const charges: Array<{ ref: string; input: number; output: number }> = [];
    const meter = {
      canSpend: async () => true,
      balance: async () => 100,
      chargeModel: async (ref: string, _model: string, usage: { inputTokens: number; outputTokens: number }) => {
        charges.push({ ref, input: usage.inputTokens, output: usage.outputTokens });
        return 1;
      },
      chargeTool: async () => 0,
    };
    const orchestrator = await buildOrchestrator(model, toolbox, meter, "anthropic/claude-haiku-5.5");
    const config = { configurable: { thread_id: "user_1:chat-a" } };

    const first = await collect(
      (await orchestrator.stream({ messages: [{ role: "user", content: "open a ticket" }] } as never, { ...config, streamMode: ["values", "messages", "custom"] })) as never,
    );
    expect(first.some((chunk) => chunk.type === "tool-approval-request")).toBe(true);
    expect(first.find((chunk) => chunk.type === "tool-input-available")).toMatchObject({ dynamic: true, toolName: "u_support_desk__open_ticket" });
    expect(callUserTool).not.toHaveBeenCalled();
    // Each model call streams its usage to the UI as a data part.
    expect(first.find((chunk) => chunk.type === "data-usage")).toMatchObject({ data: { model: "anthropic/claude-haiku-5.5", credits: 1 } });

    const second = await collect(
      (await orchestrator.stream(new Command({ resume: { decisions: [{ type: "approve" }] } }) as never, { ...config, streamMode: ["values", "messages", "custom"] })) as never,
    );
    expect(callUserTool).toHaveBeenCalledWith(expect.objectContaining({ slug: "support-desk" }), "open_ticket", { title: "Printer on fire" });
    expect(second.some((chunk) => chunk.type === "tool-output-available")).toBe(true);
    expect(second.find((chunk) => chunk.type === "data-tool-meta")).toMatchObject({ id: "tool-meta-call_1", data: { toolCallId: "call_1" } });
    // Both model calls were metered, once each.
    expect(charges).toHaveLength(2);
    expect(new Set(charges.map((charge) => charge.ref)).size).toBe(2);
  });

  it("stops before calling the model when the user is out of credits", async () => {
    const toolbox = await buildToolbox({ userAgents: [] });
    const model = new ScriptedModel([new AIMessage("should not be produced")]);
    const generate = vi.spyOn(model, "_generate");
    const meter = { canSpend: async () => false, balance: async () => 0, chargeModel: vi.fn(async () => 0), chargeTool: async () => 0 };
    const orchestrator = await buildOrchestrator(model, toolbox, meter, "anthropic/claude-haiku-5.5");
    const result = await orchestrator.invoke({ messages: [{ role: "user", content: "hi" }] } as never, { configurable: { thread_id: "user_1:chat-b" } });
    expect(generate).not.toHaveBeenCalled();
    expect(meter.chargeModel).not.toHaveBeenCalled();
    expect(String(result.messages.at(-1)?.content)).toBe(OUT_OF_CREDITS);
  });
});

describe("ui__render", () => {
  it("validates A2UI surfaces and tells the model what to fix", async () => {
    const toolbox = await buildToolbox({ userAgents: [] });
    const render = toolbox.tools.find((entry) => entry.name === "ui__render")!;
    expect(String(await render.invoke({ surfaceId: "s1", components: [{ id: "root", component: "Text", text: "Hi" }] }))).toMatch(/^Shown/);
    expect(String(await render.invoke({ surfaceId: "s1", components: [{ id: "a", component: "Text", text: "Hi" }] }))).toMatch(/root/);
    expect(String(await render.invoke({ surfaceId: "s1", components: [{ id: "root", component: "Button", child: "x" }] }))).toMatch(/^Error/);
    await expect(render.invoke({ surfaceId: "s1", components: [{ id: "root", component: "Script" }] })).rejects.toThrow();
    expect(toolbox.interruptOn.ui__render).toBeUndefined();
  });
});
