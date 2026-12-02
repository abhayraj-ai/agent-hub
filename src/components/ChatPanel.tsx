"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses, type DynamicToolUIPart, type UIMessage } from "ai";
import { useEffect, useRef, useState } from "react";
import { parseActionMessage } from "@/lib/a2ui";
import { AgentAvatar } from "./AgentAvatar";
import { A2uiSurface } from "./agent-ui/A2uiSurface";
import { agentName, callStatus, formatMs, Reasoning, splitToolName, StatusPill, ToolCall, type AgentRef, type ToolMeta } from "./agent-ui/ToolCall";
import { STARTERS } from "./HomeComposer";
import { ArrowUpIcon, CheckIcon, CopyIcon } from "./Icons";
import { Markdown } from "./Markdown";

type Usage = { model: string; credits: number; ms: number; inputTokens: number; outputTokens: number };
type Part = UIMessage["parts"][number];

const isToolPart = (part: Part): part is DynamicToolUIPart => part.type === "dynamic-tool";
const dataOf = <T,>(part: Part, type: string): T | null => (part.type === type ? ((part as { data: T }).data ?? null) : null);

/** Everything the run timeline and summaries need, read from message parts in stream order. */
function analyse(messages: UIMessage[]) {
  const meta = new Map<string, ToolMeta>();
  const events: Array<{ kind: "model"; usage: Usage } | { kind: "tool"; part: DynamicToolUIPart }> = [];
  for (const message of messages) {
    if (message.role !== "assistant") continue;
    for (const part of message.parts) {
      const toolMeta = dataOf<ToolMeta & { toolCallId: string }>(part, "data-tool-meta");
      if (toolMeta) meta.set(toolMeta.toolCallId, { ms: toolMeta.ms, credits: toolMeta.credits });
      const usage = dataOf<Usage>(part, "data-usage");
      if (usage) events.push({ kind: "model", usage });
      if (isToolPart(part)) events.push({ kind: "tool", part });
    }
  }
  const credits =
    events.reduce((sum, event) => sum + (event.kind === "model" ? event.usage.credits : 0), 0) + [...meta.values()].reduce((sum, entry) => sum + entry.credits, 0);
  return { meta, events, credits };
}

function messageText(message: UIMessage): string {
  return message.parts.map((part) => (part.type === "text" ? part.text : "")).join("");
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="icon-btn msg-action"
      aria-label={copied ? "Copied" : "Copy answer"}
      title={copied ? "Copied" : "Copy"}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? <CheckIcon /> : <CopyIcon />}
    </button>
  );
}

function UserMessage({ message }: { message: UIMessage }) {
  const text = messageText(message);
  const action = parseActionMessage(text);
  if (action) {
    const detail = Object.entries(action.context)
      .map(([key, value]) => `${key.replace(/_/g, " ")}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`)
      .join(", ");
    return (
      <div className="msg-user msg-action-chip">
        <span className="subtle">Chose</span> {action.name.replace(/_/g, " ")}
        {detail && <span className="subtle"> · {detail}</span>}
      </div>
    );
  }
  return <div className="msg-user">{text}</div>;
}

function AssistantMessage({
  message,
  agents,
  meta,
  live,
  locked,
  onApprove,
  onAction,
}: {
  message: UIMessage;
  agents: AgentRef[];
  meta: Map<string, ToolMeta>;
  live: boolean;
  /** Views in this message can no longer be answered (a later message exists, or a run is in progress). */
  locked: boolean;
  onApprove: (id: string, approved: boolean) => void;
  onAction: (text: string) => void;
}) {
  const text = messageText(message);
  const tools = message.parts.filter(isToolPart).filter((part) => part.toolName !== "ui__render");
  const credits = message.parts.reduce(
    (sum, part) => sum + (dataOf<Usage>(part, "data-usage")?.credits ?? 0) + (dataOf<ToolMeta>(part, "data-tool-meta")?.credits ?? 0),
    0,
  );
  const agentCount = new Set(tools.map((part) => splitToolName(part.toolName).agentId).filter((id) => id !== "hub" && id !== "skills")).size;

  return (
    <div className="msg-assistant">
      <span className="brand-mark" aria-hidden="true">
        <span />
      </span>
      <div className="msg-body">
        {message.parts.map((part, index) => {
          if (part.type === "text") return part.text ? <Markdown key={index}>{part.text}</Markdown> : null;
          if (part.type === "reasoning") return part.text ? <Reasoning key={index} text={part.text} streaming={live && part.state === "streaming"} /> : null;
          if (isToolPart(part)) {
            if (part.toolName === "ui__render") {
              return part.state === "input-streaming" ? (
                <p key={part.toolCallId} className="shimmer" style={{ fontSize: 13.5 }}>
                  Preparing a view…
                </p>
              ) : (
                <A2uiSurface key={part.toolCallId} input={part.input} onAction={onAction} disabled={locked} />
              );
            }
            return <ToolCall key={part.toolCallId} part={part} agents={agents} meta={meta.get(part.toolCallId)} onApprove={onApprove} />;
          }
          return null;
        })}
        {!live && (text || tools.length > 0) && (
          <div className="msg-foot">
            {text && <CopyButton text={text} />}
            {(tools.length > 0 || credits > 0) && (
              <span className="subtle">
                {tools.length > 0 && `${tools.length} ${tools.length === 1 ? "call" : "calls"}`}
                {agentCount > 0 && ` across ${agentCount} ${agentCount === 1 ? "agent" : "agents"}`}
                {credits > 0 && `${tools.length > 0 ? " · " : ""}${credits} ${credits === 1 ? "credit" : "credits"}`}
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function ChatPanel({
  agents,
  initialPrompt,
  models,
  credits,
  initialMessages,
}: {
  agents: AgentRef[];
  /** Messages to show on load, e.g. a saved chat. */
  initialMessages?: UIMessage[];
  initialPrompt?: string;
  models: Array<{ id: string; name: string }>;
  /** The user's credit balance at page load; null for the owner (not charged). */
  credits: number | null;
}) {
  const [model, setModel] = useState(models[0]?.id ?? "");
  // One transport per panel. It reads the chosen model when each request is sent,
  // so approval follow-ups use the same model as the message that started the run.
  const [{ selection, transport }] = useState(() => {
    const holder = new Map([["model", models[0]?.id ?? ""]]);
    return { selection: holder, transport: new DefaultChatTransport({ api: "/api/studio/chat", body: () => ({ model: holder.get("model") }) }) };
  });
  const [chatId, setChatId] = useState(() => crypto.randomUUID());
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [pinned, setPinned] = useState(true);
  const [traceOpen, setTraceOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);

  const { messages, sendMessage, status, stop, error, addToolApprovalResponse } = useChat({
    id: chatId,
    messages: initialMessages,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  });
  const busy = status === "submitted" || status === "streaming";
  const { meta, events, credits: spent } = analyse(messages);
  const waiting = events.some((event) => event.kind === "tool" && callStatus(event.part) === "waiting");

  // Follow the stream only while the reader is at the bottom.
  useEffect(() => {
    if (pinned) endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, status, pinned]);

  useEffect(() => {
    if (!initialPrompt || sentInitial.current) return;
    sentInitial.current = true;
    window.history.replaceState(null, "", "/chat");
    void sendMessage({ text: initialPrompt });
  }, [initialPrompt, sendMessage]);

  function send(text: string) {
    const trimmed = text.trim();
    if (!trimmed) {
      setInputError("Type a request first.");
      return;
    }
    setInputError(null);
    setPinned(true);
    void sendMessage({ text: trimmed });
    setInput("");
  }

  const involved = [...new Set(events.flatMap((event) => (event.kind === "tool" ? [splitToolName(event.part.toolName).agentId] : [])))].filter(
    (id) => id !== "hub" && id !== "ui",
  );
  const title = messages.find((message) => message.role === "user");
  const titleText = title ? messageText(title) : "";
  const errorText = error
    ? (() => {
        try {
          return (JSON.parse(error.message) as { error?: string }).error ?? error.message;
        } catch {
          return error.message || "The chat request failed. Send it again, or start a new chat.";
        }
      })()
    : null;

  return (
    <div className="chat-layout">
      <div className="chat-main">
        <div className="chat-top">
          <h1 className="chat-title">{titleText && !titleText.startsWith("[a2ui") ? titleText : "New chat"}</h1>
          <span className="chat-top-actions">
            {models.length > 1 && (
              <>
                <label htmlFor="chat-model" className="sr-only">
                  Model
                </label>
                <select
                  id="chat-model"
                  className="model-select"
                  value={model}
                  disabled={busy}
                  onChange={(event) => {
                    selection.set("model", event.target.value);
                    setModel(event.target.value);
                  }}
                >
                  {models.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </select>
              </>
            )}
            {credits !== null && (
              <a href="/billing" className="tag" style={{ textDecoration: "none" }} title="Credits and billing">
                {Math.max(0, credits - spent).toLocaleString()} credits
              </a>
            )}
            <button
              type="button"
              className="btn btn-secondary btn-sm trace-toggle"
              aria-expanded={traceOpen}
              aria-controls="run-trace"
              onClick={() => setTraceOpen((open) => !open)}
            >
              Timeline
            </button>
            {messages.length > 0 && !busy && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setChatId(crypto.randomUUID())}>
                New chat
              </button>
            )}
          </span>
        </div>

        <div
          className="chat-scroll"
          ref={scrollRef}
          onScroll={(event) => {
            const element = event.currentTarget;
            setPinned(element.scrollHeight - element.scrollTop - element.clientHeight < 80);
          }}
        >
          {messages.length === 0 ? (
            <div className="chat-empty">
              <h2>One request, every agent</h2>
              <p className="muted">
                Agent Studio plans with a model, hands work to your agents and shows every call as it happens. Anything that acts for you waits for
                your approval.
              </p>
              <div className="chips">
                {STARTERS.map((starter) => (
                  <button key={starter} type="button" className="chip" onClick={() => send(starter)}>
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="thread" aria-live="polite" aria-busy={busy}>
              {messages.map((message, index) =>
                message.role === "user" ? (
                  <UserMessage key={message.id} message={message} />
                ) : (
                  <AssistantMessage
                    key={message.id}
                    message={message}
                    agents={agents}
                    meta={meta}
                    live={busy && index === messages.length - 1}
                    locked={busy || index < messages.length - 1}
                    onApprove={(id, approved) => addToolApprovalResponse({ id, approved })}
                    onAction={(text) => {
                      setPinned(true);
                      void sendMessage({ text });
                    }}
                  />
                ),
              )}
              {status === "submitted" && (
                <div className="msg-assistant">
                  <span className="brand-mark" aria-hidden="true">
                    <span />
                  </span>
                  <p className="shimmer" style={{ margin: "3px 0 0" }}>
                    Planning which agents to use…
                  </p>
                </div>
              )}
              {errorText && (
                <p className="error-text" role="alert" style={{ paddingLeft: 38 }}>
                  {errorText}
                  {/credit/i.test(errorText) && (
                    <>
                      {" "}
                      <a href="/billing">Buy credits</a>
                    </>
                  )}
                </p>
              )}
              <div ref={endRef} />
            </div>
          )}
          {!pinned && messages.length > 0 && (
            <button
              type="button"
              className="btn btn-secondary btn-sm jump-latest"
              onClick={() => {
                setPinned(true);
                endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
              }}
            >
              Jump to latest
            </button>
          )}
        </div>

        <div className="chat-composer">
          <form
            className="composer"
            onSubmit={(event) => {
              event.preventDefault();
              send(input);
            }}
          >
            <label htmlFor="chat-input" className="sr-only">
              Message
            </label>
            <textarea
              id="chat-input"
              value={input}
              rows={1}
              placeholder={waiting ? "Approve or decline the call above, or type to redirect" : "Ask your agents to do something"}
              aria-invalid={Boolean(inputError)}
              aria-describedby={inputError ? "chat-input-error" : undefined}
              onChange={(event) => {
                setInput(event.target.value);
                setInputError(null);
              }}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey && !busy) {
                  event.preventDefault();
                  send(input);
                }
              }}
            />
            <div className="composer-bar">
              <span className="composer-meta">
                {inputError ? (
                  <span className="error-text" id="chat-input-error" style={{ margin: 0 }}>
                    {inputError}
                  </span>
                ) : (
                  "Enter to send, Shift+Enter for a new line"
                )}
              </span>
              {busy ? (
                <button type="button" className="btn btn-secondary" onClick={() => stop()}>
                  Stop
                </button>
              ) : (
                <button type="submit" className="btn">
                  Send <ArrowUpIcon />
                </button>
              )}
            </div>
          </form>
        </div>
      </div>

      {traceOpen && <div className="scrim trace-scrim" onClick={() => setTraceOpen(false)} aria-hidden="true" />}
      <aside className="trace" id="run-trace" aria-label="Run timeline" data-open={traceOpen}>
        <div className="trace-section">
          <h2>Agents in this chat</h2>
          {involved.length === 0 ? (
            <p className="trace-empty">Agents appear here as the orchestrator calls them.</p>
          ) : (
            <ul className="trace-agents">
              {involved.map((id) => (
                <li key={id}>
                  <AgentAvatar id={id} name={agentName(agents, id)} size="sm" />
                  <span>{agentName(agents, id)}</span>
                  <span className="subtle mono">{events.filter((event) => event.kind === "tool" && splitToolName(event.part.toolName).agentId === id).length}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="trace-section">
          <h2>
            Timeline
            {spent > 0 && <span className="subtle"> · {spent} credits</span>}
          </h2>
          {events.length === 0 ? (
            <p className="trace-empty">Each model step and tool call is listed here, with time and cost.</p>
          ) : (
            <ol className="timeline">
              {events.map((event, index) =>
                event.kind === "model" ? (
                  <li key={`m${index}`} className="tl-model">
                    <span className="tl-dot" aria-hidden="true" />
                    <span className="tl-main">
                      <span>Planned with {event.usage.model.split("/").pop()}</span>
                      <span className="tl-sub">
                        {(event.usage.inputTokens + event.usage.outputTokens).toLocaleString()} tokens · {formatMs(event.usage.ms)} · {event.usage.credits} cr
                      </span>
                    </span>
                  </li>
                ) : (
                  <li key={event.part.toolCallId} className={`tl-tool tl-${callStatus(event.part)}`}>
                    <span className="tl-dot" aria-hidden="true" />
                    <span className="tl-main">
                      <span>
                        {event.part.toolName === "ui__render"
                          ? "Showed an interactive view"
                          : `${agentName(agents, splitToolName(event.part.toolName).agentId)} · ${splitToolName(event.part.toolName).tool}`}
                      </span>
                      <span className="tl-sub">
                        <StatusPill status={callStatus(event.part)} />
                        {meta.get(event.part.toolCallId)?.ms ? ` ${formatMs(meta.get(event.part.toolCallId)!.ms)}` : ""}
                      </span>
                    </span>
                  </li>
                ),
              )}
            </ol>
          )}
        </div>
      </aside>
    </div>
  );
}
