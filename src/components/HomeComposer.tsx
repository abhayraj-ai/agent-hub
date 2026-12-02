"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { AgentAvatar } from "./AgentAvatar";
import { ArrowUpIcon } from "./Icons";

export const STARTERS = [
  "Research Lisbon's best food neighbourhoods, then plan 3 relaxed days there for two",
  "What is the Model Context Protocol? Cite sources",
  "Plan a 4-day Delhi trip under 2,000 CAD",
  "Which agents are connected and what can each do?",
];

export function HomeComposer({
  owner,
  agents,
}: {
  owner: boolean;
  agents: Array<{ id: string; name: string; online: boolean }>;
}) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const online = agents.filter((agent) => agent.online).length;

  function go(prompt: string) {
    const value = prompt.trim();
    if (!value) {
      setError("Describe what you want done.");
      return;
    }
    const target = `/chat?q=${encodeURIComponent(value)}`;
    router.push(owner ? target : `/sign-in?next=${encodeURIComponent(target)}`);
  }

  return (
    <>
      <form
        className="composer"
        onSubmit={(event) => {
          event.preventDefault();
          go(text);
        }}
      >
        <label htmlFor="home-prompt" className="sr-only">
          What should your agents do?
        </label>
        <textarea
          id="home-prompt"
          value={text}
          placeholder="Ask your agents to research, plan or act…"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? "home-prompt-error" : undefined}
          onChange={(event) => {
            setText(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              go(text);
            }
          }}
        />
        <div className="composer-bar">
          <span className="composer-meta">
            <span className="avatar-stack">
              {agents.map((agent) => (
                <AgentAvatar key={agent.id} id={agent.id} name={agent.name} size="sm" online={agent.online} />
              ))}
            </span>
            {online} {online === 1 ? "agent" : "agents"} ready
          </span>
          <button type="submit" className="btn" aria-label={owner ? "Start" : "Sign in to start"}>
            {owner ? "Start" : "Sign in to start"}
            <ArrowUpIcon />
          </button>
        </div>
        {error && (
          <p className="error-text" id="home-prompt-error" style={{ padding: "0 6px" }}>
            {error}
          </p>
        )}
      </form>
      <div className="chips" aria-label="Examples">
        {STARTERS.map((starter) => (
          <button key={starter} type="button" className="chip" onClick={() => go(starter)}>
            {starter}
          </button>
        ))}
      </div>
    </>
  );
}
