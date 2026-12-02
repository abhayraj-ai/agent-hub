import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AgentAvatar } from "@/components/AgentAvatar";
import { AgentDetail } from "@/components/AgentDetail";
import { GitHubIcon } from "@/components/Icons";
import { hubRegistry } from "@/lib/hub";
import { loadCatalog, loadSkill } from "@/lib/studio/catalog";
import { isOwner } from "@/lib/studio/owner";

export const dynamic = "force-dynamic";

type Params = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { id } = await params;
  const capability = hubRegistry().find((entry) => entry.id === id);
  return { title: capability?.name ?? "Agent" };
}

function hostOf(endpoint: string): string {
  try {
    return new URL(endpoint).host;
  } catch {
    return endpoint;
  }
}

export default async function AgentPage({ params }: Params) {
  const { id } = await params;
  const [catalog, owner] = await Promise.all([loadCatalog(), isOwner()]);
  const agent = catalog.find((entry) => entry.id === id);
  if (!agent) notFound();
  const skills = await Promise.all(agent.skills.map(async (name) => ({ name, text: await loadSkill(agent.id, name) })));

  return (
    <div className="page">
      <nav className="crumbs" aria-label="Breadcrumb">
        <Link href="/agents">Agents</Link> / {agent.name}
      </nav>
      <header className="agent-hero">
        <div className="agent-hero-id">
          <AgentAvatar id={agent.id} name={agent.name} size="lg" online={agent.online} />
          <div style={{ minWidth: 0 }}>
            <h1>{agent.name}</h1>
            <p>{agent.description}</p>
            <div className="meta-row">
              <span className={`status ${agent.online ? "on" : "off"}`}>{agent.online ? "Online" : "Offline"}</span>
              <span className="tag">v{agent.version}</span>
              <span className="tag">{agent.status}</span>
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <a className="btn btn-secondary" href={`https://github.com/${agent.repository}`}>
            <GitHubIcon /> Source
          </a>
          <Link
            className="btn"
            href={owner ? `/chat?q=${encodeURIComponent(`Use ${agent.name} to `)}` : `/sign-in?next=${encodeURIComponent(`/agents/${agent.id}`)}`}
          >
            {owner ? "Use in chat" : "Sign in to run"}
          </Link>
        </div>
      </header>
      <AgentDetail agent={agent} skills={skills} owner={owner} endpointHost={hostOf(agent.endpoint)} />
    </div>
  );
}
