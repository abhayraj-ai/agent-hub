"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, lastAssistantMessageIsCompleteWithApprovalResponses, type DynamicToolUIPart } from "ai";
import { useEffect, useRef, useState } from "react";
import { Markdown } from "./Markdown";

const STARTERS = [
  "Research the best neighbourhoods to stay in Lisbon, then plan 3 relaxed days there for two people who love food.",
  "What is the Model Context Protocol and who maintains it? Cite sources.",
  "Which agents are connected, and what can each one do?",
];

function prettyName(toolName: string): string {
  const [capability, tool] = toolName.split("__");
  return tool ? `${capability.replace(/_/g, "-")} › ${tool}` : toolName;
}

function ToolPatch({
  part,
  onApprove,
}: {
  part: DynamicToolUIPart;
  onApprove: (id: string, approved: boolean) => void;
}) {
  const output = part.state === "output-available" ? (part.output as { isError?: boolean; text?: string }) : null;
  const failed = part.state === "output-error" || part.state === "output-denied" || Boolean(output?.isError);
  const state =
    part.state === "approval-requested" ? "ask" : part.state === "output-available" && !failed ? "done" : failed ? "failed" : "";
  const status = {
    "input-streaming": "Preparing",
    "input-available": "Running",
    "approval-requested": "Waiting for your approval",
    "approval-responded": "Approved, running",
    "output-available": output?.isError ? "Reported a problem" : "Done",
    "output-error": "Failed",
    "output-denied": "You declined this",
  }[part.state];

  return (
    <div className={`patch ${state}`}>
      <details>
        <summary>
          <span className="patch-name">{prettyName(part.toolName)}</span> <span className="muted">· {status}</span>
        </summary>
        <pre className="block" style={{ marginTop: 8 }}>
          {JSON.stringify(part.input ?? {}, null, 2)}
          {output?.text ? `\n\n${output.text}` : ""}
          {part.state === "output-error" ? `\n\n${part.errorText}` : ""}
        </pre>
      </details>
      {part.state === "approval-requested" && !part.approval.isAutomatic && (
        <div className="approval" role="alert">
          <p style={{ marginBottom: 10 }}>
            This tool can act on your behalf. Check the inputs above, then approve or decline.
            {part.approval.requestReason ? ` ${part.approval.requestReason}` : ""}
          </p>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <button type="button" className="button" onClick={() => onApprove(part.approval.id, true)}>
              Approve
            </button>
            <button type="button" className="button danger" onClick={() => onApprove(part.approval.id, false)}>
              Decline
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ChatPanel() {
  const [input, setInput] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const { messages, sendMessage, status, stop, error, addToolApprovalResponse, setMessages } = useChat({
    transport: new DefaultChatTransport({ api: "/api/studio/chat" }),
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
  });
  const busy = status === "submitted" || status === "streaming";

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages, status]);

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

  return (
    <div className="chat">
      <div className="messages" aria-live="polite">
        {messages.length === 0 && (
          <div className="panel">
            <p style={{ marginBottom: 4 }}>
              Ask for something that takes one or more agents. The orchestrator picks the tools, reads their skills and
              chains them; you see every call it makes.
            </p>
            <div className="starters">
              {STARTERS.map((starter) => (
                <button key={starter} type="button" className="starter" onClick={() => send(starter)}>
                  {starter}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((message) =>
          message.role === "user" ? (
            <div key={message.id} className="msg-user">
              {message.parts.map((part) => (part.type === "text" ? part.text : "")).join("")}
            </div>
          ) : (
            <div key={message.id} className="msg-assistant">
              {message.parts.map((part, index) => {
                if (part.type === "text") return <Markdown key={index}>{part.text}</Markdown>;
                if (part.type === "dynamic-tool") {
                  return (
                    <ToolPatch
                      key={part.toolCallId}
                      part={part}
                      onApprove={(id, approved) => addToolApprovalResponse({ id, approved })}
                    />
                  );
                }
                return null;
              })}
            </div>
          ),
        )}
        {status === "submitted" && <p className="muted">Thinking…</p>}
        {error && (
          <p className="error" role="alert">
            {error.message.includes("{") ? "The chat request failed. Try again, or start a new chat." : error.message}
          </p>
        )}
        <div ref={endRef} />
      </div>

      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          send(input);
        }}
      >
        <div style={{ flex: 1 }}>
          <label htmlFor="chat-input" className="sr-only">
            Message
          </label>
          <textarea
            id="chat-input"
            value={input}
            rows={2}
            placeholder="Ask the agents to do something"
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
          {inputError && (
            <p className="error" id="chat-input-error">
              {inputError}
            </p>
          )}
        </div>
        {busy ? (
          <button type="button" className="button quiet" onClick={() => stop()}>
            Stop
          </button>
        ) : (
          <button type="submit" className="button">
            Send
          </button>
        )}
        {messages.length > 0 && !busy && (
          <button type="button" className="button quiet" onClick={() => setMessages([])}>
            New chat
          </button>
        )}
      </form>
    </div>
  );
}
