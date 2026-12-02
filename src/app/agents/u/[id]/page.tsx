import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AgentAvatar } from "@/components/AgentAvatar";
import { Markdown } from "@/components/Markdown";
import { AddToMine, UserAgentActions } from "@/components/UserAgentActions";
import { UserAgentTools } from "@/components/UserAgentTools";
import { signedInUserId } from "@/lib/platform/auth";
import { platformReady } from "@/lib/platform/config";
import { getVisibleAgent, listPluginParts } from "@/lib/platform/store";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Agent" };

const KIND_LABEL = { mcp: "MCP server", subagent: "Subagent", skill: "Skill", plugin: "Plugin" } as const;

export default async function UserAgentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ added?: string }> }) {
  if (!platformReady().ready) notFound();
  const [{ id }, { added }, userId] = await Promise.all([params, searchParams, signedInUserId()]);
  const agent = await getVisibleAgent(id, userId);
  if (!agent) notFound();
  const mine = agent.ownerId === userId;
  const parts = agent.kind === "plugin" && mine ? await listPluginParts(agent.id, agent.ownerId) : [];

  return (
    <div className="page">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/agents">Agents</Link> / {agent.name}
      </nav>
      {added && mine && (
        <div className="notice" role="status" style={{ marginBottom: 18 }}>
          {agent.name} is added. It&apos;s private to you, and the orchestrator can use it in your chats.
        </div>
      )}
      <header className="agent-hero">
        <div className="agent-hero-id">
          <AgentAvatar id={agent.slug} name={agent.name} size="lg" online={agent.status === "ok"} />
          <div style={{ minWidth: 0 }}>
            <h1>{agent.name}</h1>
            {agent.description && <p>{agent.description}</p>}
            <div className="meta-row">
              <span className="tag">{KIND_LABEL[agent.kind]}</span>
              {agent.protocol && <span className="tag">{agent.protocol.toUpperCase()}</span>}
              <span className="tag">{agent.visibility === "public" ? "Published" : "Private"}</span>
              {agent.endpoint && (
                <span className={`status ${agent.status === "ok" ? "on" : "off"}`}>{agent.status === "ok" ? "Reachable" : agent.statusDetail ?? "Unreachable"}</span>
              )}
              {mine && agent.hasSecret && <span className="subtle" style={{ fontSize: 13 }}>Auth ••••{agent.authLast4}</span>}
            </div>
          </div>
        </div>
        {mine ? (
          <UserAgentActions id={agent.id} visibility={agent.visibility} hasEndpoint={Boolean(agent.endpoint)} hasSecret={agent.hasSecret} />
        ) : userId && agent.kind !== "plugin" ? (
          <AddToMine id={agent.id} authHeader={agent.hasSecret ? agent.authHeader : null} />
        ) : !userId ? (
          <Link className="btn" href={`/sign-in?next=/agents/u/${agent.id}`}>
            Sign in to add
          </Link>
        ) : null}
      </header>

      <div style={{ marginTop: 28 }}>
        {agent.endpoint && (
          <>
            <p className="subtle mono" style={{ fontSize: 12.5, overflowWrap: "anywhere" }}>
              {agent.endpoint}
            </p>
            <UserAgentTools id={agent.id} tools={agent.tools} canRun={mine} />
          </>
        )}
        {agent.kind === "skill" && agent.skillMarkdown && (
          <div className="panel">
            <div className="panel-body">
              <Markdown className="md">{agent.skillMarkdown.replace(/^---\s*\n[\s\S]*?\n---\s*\n?/, "")}</Markdown>
            </div>
          </div>
        )}
        {agent.kind === "plugin" && (
          <div className="panel">
            <div className="panel-head">
              <h2 style={{ fontFamily: "var(--sans)" }}>What this plugin adds</h2>
            </div>
            <div className="panel-body">
              <ul className="probe-list">
                {(mine ? parts.map((part) => ({ kind: part.kind, name: part.name, id: part.id })) : ((agent.card?.parts as Array<{ kind: string; name: string }>) ?? []).map((part) => ({ ...part, id: null }))).map((part) => (
                  <li key={`${part.kind}-${part.name}`}>
                    <span>
                      <span className="tag kind-tag">{KIND_LABEL[part.kind as keyof typeof KIND_LABEL] ?? part.kind}</span>{" "}
                      {part.id ? <Link href={`/agents/u/${part.id}`}>{part.name}</Link> : part.name}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
