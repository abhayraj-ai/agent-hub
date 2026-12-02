"use client";

import type { DynamicToolUIPart } from "ai";
import { AgentAvatar } from "../AgentAvatar";
import { Markdown } from "../Markdown";

export type AgentRef = { id: string; name: string; online: boolean };
export type ToolMeta = { ms: number; credits: number };

/** `web_research__search_web` -> agent "web-research", tool "search_web"; `ui__render` -> "ui". */
export function splitToolName(toolName: string): { agentId: string; tool: string } {
  const index = toolName.indexOf("__");
  if (index <= 0) return { agentId: "hub", tool: toolName };
  return { agentId: toolName.slice(0, index).replace(/_/g, "-"), tool: toolName.slice(index + 2) };
}

export function agentName(agents: AgentRef[], id: string): string {
  if (id === "hub") return "Agent Studio";
  if (id === "skills") return "Your skills";
  return agents.find((agent) => agent.id === id)?.name ?? id;
}

export type CallStatus = "pending" | "running" | "waiting" | "done" | "failed" | "declined";

export function callStatus(part: DynamicToolUIPart): CallStatus {
  switch (part.state) {
    case "input-streaming":
      return "pending";
    case "input-available":
    case "approval-responded":
      return "running";
    case "approval-requested":
      return "waiting";
    case "output-denied":
      return "declined";
    case "output-error":
      return "failed";
    case "output-available": {
      const output = part.output;
      const text = typeof output === "string" ? output : "";
      return text.startsWith("Error:") || (output as { isError?: boolean } | null)?.isError ? "failed" : "done";
    }
  }
}

export const STATUS_LABEL: Record<CallStatus, string> = {
  pending: "Preparing",
  running: "Running",
  waiting: "Needs approval",
  done: "Done",
  failed: "Failed",
  declined: "Declined",
};

export function StatusPill({ status }: { status: CallStatus }) {
  return (
    <span className={`call-status call-${status}`}>
      {status === "running" || status === "pending" ? <span className="dot-live" aria-hidden="true" /> : <span className="call-dot" aria-hidden="true" />}
      {STATUS_LABEL[status]}
    </span>
  );
}

function outputText(part: DynamicToolUIPart): string | null {
  if (part.state === "output-error") return part.errorText;
  if (part.state !== "output-available") return null;
  const output = part.output;
  if (typeof output === "string") return output.replace(/^Error:\s*/, "");
  if (output && typeof output === "object" && "content" in output) {
    const content = (output as { content?: Array<{ type: string; text?: string }> }).content ?? [];
    return content.map((block) => block.text ?? "").join("\n");
  }
  return JSON.stringify(output, null, 2);
}

function asJson(text: string): unknown {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

function formatValue(value: unknown): string {
  if (value == null) return "—";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value);
}

/** Parameters as a compact key/value list, the way a person reads them. */
export function Params({ input }: { input: unknown }) {
  const entries = input && typeof input === "object" && !Array.isArray(input) ? Object.entries(input as Record<string, unknown>) : [];
  if (entries.length === 0) return <p className="subtle call-empty">No parameters</p>;
  return (
    <dl className="call-params">
      {entries.map(([key, value]) => (
        <div key={key}>
          <dt>{key.replace(/_/g, " ")}</dt>
          <dd>{formatValue(value)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Result({ text }: { text: string }) {
  const json = asJson(text);
  if (json !== undefined) return <pre className="call-json">{JSON.stringify(json, null, 2)}</pre>;
  return (
    <div className="call-text">
      <Markdown>{text.length > 6000 ? `${text.slice(0, 6000)}\n\n…` : text}</Markdown>
    </div>
  );
}

export function formatMs(ms: number): string {
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(ms < 10_000 ? 1 : 0)} s`;
}

/**
 * One tool or agent call, following the AI Elements "Tool" anatomy: a header
 * with who and what and its state, and a collapsible body with parameters and
 * result. Delegations to subagents read as a hand-off, with the task in view.
 */
export function ToolCall({
  part,
  agents,
  meta,
  onApprove,
}: {
  part: DynamicToolUIPart;
  agents: AgentRef[];
  meta?: ToolMeta;
  onApprove: (id: string, approved: boolean) => void;
}) {
  const { agentId, tool } = splitToolName(part.toolName);
  const status = callStatus(part);
  const name = agentName(agents, agentId);
  const result = outputText(part);
  const delegation = tool === "delegate";
  const task = delegation && part.input && typeof part.input === "object" ? String((part.input as { task?: unknown }).task ?? "") : "";
  const quiet = agentId === "skills" || part.toolName.startsWith("hub__");

  if (quiet) {
    const subject = part.input && typeof part.input === "object" ? String((part.input as Record<string, unknown>).name ?? (part.input as Record<string, unknown>).capability ?? "") : "";
    return (
      <div className="call-quiet">
        <StatusPill status={status} />
        <span>
          {tool === "read_skill" || tool === "read" ? `Read the ${subject || "agent"} skill` : tool === "list_capabilities" ? "Checked which agents are connected" : tool.replace(/_/g, " ")}
        </span>
      </div>
    );
  }

  return (
    <div className={`call call-${status}${delegation ? " call-delegation" : ""}`}>
      <details open={status === "waiting" || status === "failed"}>
        <summary>
          <AgentAvatar id={agentId} name={name} size="sm" />
          <span className="call-title">
            {delegation ? (
              <>
                Handed off to <strong>{name}</strong>
              </>
            ) : (
              <>
                <strong>{name}</strong>
                <span className="call-tool">{tool}</span>
              </>
            )}
          </span>
          <span className="call-meta">
            {meta && meta.ms > 0 && <span className="subtle">{formatMs(meta.ms)}</span>}
            {meta && meta.credits > 0 && <span className="subtle">{meta.credits} cr</span>}
            <StatusPill status={status} />
          </span>
        </summary>
        <div className="call-body">
          {delegation && task ? (
            <blockquote className="call-task">{task}</blockquote>
          ) : (
            <>
              <h4 className="call-label">Parameters</h4>
              <Params input={part.input} />
            </>
          )}
          {result !== null && (
            <>
              <h4 className="call-label">{status === "failed" ? "Error" : delegation ? `${name} replied` : "Result"}</h4>
              {status === "failed" ? <p className="error-text">{result}</p> : <Result text={result} />}
            </>
          )}
          {status === "declined" && <p className="subtle call-empty">You declined this call. Nothing was run.</p>}
        </div>
      </details>
      {part.state === "approval-requested" && !part.approval.isAutomatic && (
        <div className="confirm" role="group" aria-label={`Approve ${tool}`}>
          <p>
            <strong>{name}</strong> wants to run <span className="call-tool">{tool}</span> on your behalf. Check the parameters above.
            {part.approval.requestReason ? ` ${part.approval.requestReason}` : ""}
          </p>
          <div className="confirm-actions">
            <button type="button" className="btn btn-sm" onClick={() => onApprove(part.approval.id, true)}>
              Approve
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => onApprove(part.approval.id, false)}>
              Decline
            </button>
          </div>
        </div>
      )}
      {part.state === "approval-responded" && (
        <p className="confirm-done">{part.approval.approved ? "Approved. Running…" : "Declined."}</p>
      )}
    </div>
  );
}

/** Collapsible model reasoning, when the model streams it. */
export function Reasoning({ text, streaming }: { text: string; streaming: boolean }) {
  return (
    <details className="reasoning" open={streaming}>
      <summary>{streaming ? <span className="shimmer">Thinking…</span> : "Show reasoning"}</summary>
      <div className="reasoning-body">{text}</div>
    </details>
  );
}
