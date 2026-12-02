import "server-only";
import { randomUUID } from "node:crypto";
import { withMcpClient } from "./probe";
import { agentSecret } from "./store";
import type { UserAgent } from "./types";
import { guardedFetch, readCapped } from "./url-guard";

export interface RemoteResult {
  isError: boolean;
  text: string;
}

const RESULT_CAP = 40_000;
const cap = (text: string) => (text.length > RESULT_CAP ? `${text.slice(0, RESULT_CAP)}\n…[truncated]` : text);

type A2aPart = { kind?: string; type?: string; text?: string; data?: unknown };

function partsText(parts: A2aPart[] | undefined): string {
  return (parts ?? [])
    .map((part) => (typeof part.text === "string" ? part.text : part.data !== undefined ? JSON.stringify(part.data) : ""))
    .filter(Boolean)
    .join("\n");
}

/** Sends one A2A message/send request and flattens the reply to text. */
async function callA2a(agent: UserAgent, task: string, secret: string | null, signal: AbortSignal): Promise<RemoteResult> {
  const target = typeof agent.card?.url === "string" ? agent.card.url : agent.endpoint!;
  const response = await guardedFetch(target, {
    method: "POST",
    signal,
    headers: { "Content-Type": "application/json", Accept: "application/json", ...(agent.authHeader && secret ? { [agent.authHeader]: secret } : {}) },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: randomUUID(),
      method: "message/send",
      params: { message: { role: "user", messageId: randomUUID(), parts: [{ kind: "text", text: task }] } },
    }),
  });
  const body = JSON.parse(await readCapped(response, 1_000_000)) as {
    error?: { message?: string };
    result?: { parts?: A2aPart[]; artifacts?: Array<{ parts?: A2aPart[] }>; status?: { state?: string; message?: { parts?: A2aPart[] } } };
  };
  if (!response.ok || body.error) return { isError: true, text: body.error?.message ?? `The agent answered ${response.status}.` };
  const result = body.result ?? {};
  const text = [partsText(result.parts), ...(result.artifacts ?? []).map((artifact) => partsText(artifact.parts)), partsText(result.status?.message?.parts)]
    .filter(Boolean)
    .join("\n\n");
  const failed = result.status?.state === "failed" || result.status?.state === "rejected";
  return { isError: failed, text: cap(text || `The agent finished with state ${result.status?.state ?? "unknown"}.`) };
}

/** Calls a tool on a user's MCP server or subagent, with their stored auth. */
export async function callUserTool(agent: UserAgent, tool: string, args: Record<string, unknown>, timeoutMs = 60_000): Promise<RemoteResult> {
  if (!agent.endpoint) return { isError: true, text: "This agent has no endpoint." };
  if (!agent.tools.some((entry) => entry.name === tool)) return { isError: true, text: `Unknown tool ${tool}.` };
  const secret = await agentSecret(agent);
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    if (agent.protocol === "a2a") {
      const task = typeof args.task === "string" ? args.task : JSON.stringify(args);
      return await callA2a(agent, task, secret, signal);
    }
    return await withMcpClient(
      agent.endpoint,
      { header: agent.authHeader, value: secret },
      async (client) => {
        const result = await client.callTool({ name: tool, arguments: args }, undefined, { signal, timeout: timeoutMs });
        const content = (result.content as Array<{ type: string; text?: string }> | undefined) ?? [];
        const text = content.map((block) => (block.type === "text" ? (block.text ?? "") : `[${block.type}]`)).join("\n");
        return { isError: Boolean(result.isError), text: cap(text || JSON.stringify(result.structuredContent ?? {})) };
      },
      timeoutMs,
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { isError: true, text: /abort|timeout/i.test(message) ? "The agent did not answer in time." : "The agent could not be reached." };
  }
}
