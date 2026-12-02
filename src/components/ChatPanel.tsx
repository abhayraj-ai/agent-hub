"use client";

import { useChat } from "@ai-sdk/react";
import {
  DefaultChatTransport,
  lastAssistantMessageIsCompleteWithApprovalResponses,
  type DynamicToolUIPart,
} from "ai";
import { useEffect, useRef, useState } from "react";
import { AgentAvatar } from "./AgentAvatar";
import { ArrowUpIcon } from "./Icons";
import { Markdown } from "./Markdown";
import { STARTERS } from "./HomeComposer";

type AgentRef = { id: string; name: string; online: boolean };

const STATUS: Record<DynamicToolUIPart["state"], string> = {
  "input-streaming": "Preparing",
  "input-available": "Running",
  "approval-requested": "Waiting for your approval",
  "approval-responded": "Approved, running",
  "output-available": "Done",
  "output-error": "Failed",
  "output-denied": "Declined",
};

function splitName(toolName: string): { agentId: string; tool: string } {
  const [capability, tool] = toolName.split("__");
  return tool
    ? { agentId: capability.replace(/_/g, "-"), tool }
    : { agentId: "hub", tool: toolName };
}

function stateOf(part: DynamicToolUIPart): {
  label: string;
  tone: "on" | "off" | "live" | "ask";
} {
  const output =
    part.state === "output-available"
      ? (part.output as { isError?: boolean })
      : null;
  if (part.state === "approval-requested")
    return { label: STATUS[part.state], tone: "ask" };
  if (
    part.state === "output-error" ||
    part.state === "output-denied" ||
    output?.isError
  )
    return {
      label: output?.isError ? "Reported a problem" : STATUS[part.state],
      tone: "off",
    };
  if (part.state === "output-available")
    return { label: STATUS[part.state], tone: "on" };
  return { label: STATUS[part.state], tone: "live" };
}

function agentName(agents: AgentRef[], id: string): string {
  return (
    agents.find((agent) => agent.id === id)?.name ??
    (id === "hub" ? "Agent Studio" : id)
  );
}

function Step({
  part,
  agents,
  onApprove,
}: {
  part: DynamicToolUIPart;
  agents: AgentRef[];
  onApprove: (id: string, approved: boolean) => void;
}) {
  const { agentId, tool } = splitName(part.toolName);
  const state = stateOf(part);
  const output =
    part.state === "output-available"
      ? (part.output as { text?: string })
      : null;
  return (
    <div className={`step${state.tone === "ask" ? " ask" : ""}`}>
      <AgentAvatar id={agentId} name={agentName(agents, agentId)} size="sm" />
      <details>
        <summary>
          <span>
            <strong style={{ fontWeight: 550 }}>
              {agentName(agents, agentId)}
            </strong>{" "}
            <span className="step-name">{tool}</span>
          </span>
          {state.tone === "live" ? (
            <span
              className="subtle"
              style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
            >
              <span className="dot-live" aria-hidden="true" /> {state.label}
            </span>
          ) : state.tone === "ask" ? (
            <span className="tag tag-warn">{state.label}</span>
          ) : (
            <span className={`status ${state.tone}`}>{state.label}</span>
          )}
        </summary>
        <pre>
          {JSON.stringify(part.input ?? {}, null, 2)}
          {output?.text ? `\n\n${output.text}` : ""}
          {part.state === "output-error" ? `\n\n${part.errorText}` : ""}
        </pre>
      </details>
      {part.state === "approval-requested" && !part.approval.isAutomatic && (
        <div className="approval" role="alert" style={{ flexBasis: "100%" }}>
          <p>
            This tool acts on your behalf. Open the step to check its inputs,
            then approve or decline.
            {part.approval.requestReason
              ? ` ${part.approval.requestReason}`
              : ""}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => onApprove(part.approval.id, true)}
            >
              Approve
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              onClick={() => onApprove(part.approval.id, false)}
            >
              Decline
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ChatPanel({
  agents,
  initialPrompt,
  models,
  credits,
}: {
  agents: AgentRef[];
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
    return {
      selection: holder,
      transport: new DefaultChatTransport({
        api: "/api/studio/chat",
        body: () => ({ model: holder.get("model") }),
      }),
    };
  });
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const sentInitial = useRef(false);
  // Each chat is its own LangGraph thread; a new chat gets a new id.
  const [chatId, setChatId] = useState(() => crypto.randomUUID());
  const {
    messages,
    sendMessage,
    status,
    stop,
    error,
    addToolApprovalResponse,
  } = useChat({
    id: chatId,
    transport,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  });
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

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
    void sendMessage({ text: trimmed });
    setInput("");
  }

  const calls = messages.flatMap((message) =>
    message.role === "assistant"
      ? message.parts.filter(
          (part): part is DynamicToolUIPart => part.type === "dynamic-tool",
        )
      : [],
  );
  const involved = [
    ...new Set(calls.map((call) => splitName(call.toolName).agentId)),
  ];
  const title = messages
    .find((message) => message.role === "user")
    ?.parts.map((part) => (part.type === "text" ? part.text : ""))
    .join("");

  return (
    <div className="chat-layout">
      <div className="chat-main">
        <div className="chat-top">
          <h1
            style={{
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {title || "New chat"}
          </h1>
          <span
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              flexShrink: 0,
            }}
          >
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
              <a
                href="/billing"
                className="tag"
                style={{ textDecoration: "none" }}
                title="Credits and billing"
              >
                {credits.toLocaleString()} credits
              </a>
            )}
            {messages.length > 0 && !busy && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setChatId(crypto.randomUUID())}
              >
                New chat
              </button>
            )}
          </span>
        </div>

        <div className="chat-scroll" aria-live="polite">
          {messages.length === 0 ? (
            <div className="chat-empty">
              <h2>One request, every agent</h2>
              <p className="muted">
                Agent Studio reads each agent&apos;s skill, chains their tools
                and stops for your approval before anything acts for you.
              </p>
              <div className="chips">
                {STARTERS.map((starter) => (
                  <button
                    key={starter}
                    type="button"
                    className="chip"
                    onClick={() => send(starter)}
                  >
                    {starter}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="thread">
              {messages.map((message) =>
                message.role === "user" ? (
                  <div key={message.id} className="msg-user">
                    {message.parts
                      .map((part) => (part.type === "text" ? part.text : ""))
                      .join("")}
                  </div>
                ) : (
                  <div key={message.id} className="msg-assistant">
                    <span className="brand-mark" aria-hidden="true">
                      <span />
                    </span>
                    <div style={{ minWidth: 0 }}>
                      {message.parts.map((part, index) => {
                        if (part.type === "text")
                          return <Markdown key={index}>{part.text}</Markdown>;
                        if (part.type === "dynamic-tool")
                          return (
                            <Step
                              key={part.toolCallId}
                              part={part}
                              agents={agents}
                              onApprove={(id, approved) =>
                                addToolApprovalResponse({ id, approved })
                              }
                            />
                          );
                        return null;
                      })}
                    </div>
                  </div>
                ),
              )}
              {status === "submitted" && (
                <p
                  className="subtle"
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 8,
                    paddingLeft: 38,
                  }}
                >
                  <span className="dot-live" aria-hidden="true" /> Planning
                  which agents to use…
                </p>
              )}
              {error && (
                <p
                  className="error-text"
                  role="alert"
                  style={{ paddingLeft: 38 }}
                >
                  {error.message.includes("{")
                    ? (() => {
                        try {
                          return (
                            (JSON.parse(error.message) as { error?: string })
                              .error ??
                            "The chat request failed. Send it again, or start a new chat."
                          );
                        } catch {
                          return "The chat request failed. Send it again, or start a new chat.";
                        }
                      })()
                    : error.message}
                  {/credit/i.test(error.message) && (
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
              placeholder="Ask your agents to do something"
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
                  <span
                    className="error-text"
                    id="chat-input-error"
                    style={{ margin: 0 }}
                  >
                    {inputError}
                  </span>
                ) : (
                  "Enter to send, Shift+Enter for a new line"
                )}
              </span>
              {busy ? (
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => stop()}
                >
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

      <aside className="trace" aria-label="Run trace">
        <h2>Agents in this run</h2>
        {involved.length === 0 ? (
          <p className="trace-empty">
            Agents appear here as the orchestrator calls them.
          </p>
        ) : (
          <ul className="trace-list">
            {involved.map((id) => (
              <li key={id} className="trace-item">
                <AgentAvatar id={id} name={agentName(agents, id)} size="sm" />
                <span>
                  {agentName(agents, id)}
                  <span className="mono">
                    {
                      calls.filter(
                        (call) => splitName(call.toolName).agentId === id,
                      ).length
                    }{" "}
                    calls
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        <h2>Tool calls</h2>
        {calls.length === 0 ? (
          <p className="trace-empty">Nothing yet.</p>
        ) : (
          <ol className="trace-list">
            {calls.map((call) => {
              const { agentId, tool } = splitName(call.toolName);
              const state = stateOf(call);
              return (
                <li key={call.toolCallId} className="trace-item">
                  <AgentAvatar
                    id={agentId}
                    name={agentName(agents, agentId)}
                    size="sm"
                  />
                  <span>
                    <span className="mono" style={{ color: "var(--ink)" }}>
                      {tool}
                    </span>
                    <span className="subtle" style={{ fontSize: 12 }}>
                      {state.label}
                    </span>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </aside>
    </div>
  );
}
