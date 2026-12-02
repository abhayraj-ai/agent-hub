import type { Metadata } from "next";
import Link from "next/link";
import { UserAgentCard } from "@/components/AgentCard";
import { AgentsBrowser } from "@/components/AgentsBrowser";
import { signedInUserId } from "@/lib/platform/auth";
import { platformReady } from "@/lib/platform/config";
import { listMyAgents, listPublicAgents } from "@/lib/platform/store";
import type { UserAgent } from "@/lib/platform/types";
import { loadCatalog } from "@/lib/studio/catalog";

export const metadata: Metadata = { title: "Agents" };
export const dynamic = "force-dynamic";

export default async function Agents() {
  const ready = platformReady().ready;
  const userId = ready ? await signedInUserId() : null;
  const [catalog, mine, community] = await Promise.all([
    loadCatalog(),
    userId ? listMyAgents(userId).catch(() => [] as UserAgent[]) : Promise.resolve([] as UserAgent[]),
    ready ? listPublicAgents().catch(() => [] as UserAgent[]) : Promise.resolve([] as UserAgent[]),
  ]);
  const topLevel = mine.filter((agent) => !agent.pluginId);
  const others = community.filter((agent) => agent.ownerId !== userId && !agent.pluginId);

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <h1>Agents</h1>
          <p>Built-in agents, everything you&apos;ve connected, and what others have published.</p>
        </div>
        {ready && (
          <Link className="btn" href="/agents/new">
            Add agent
          </Link>
        )}
      </header>

      {userId && (
        <section className="section" style={{ marginTop: 0 }} aria-labelledby="mine-title">
          <div className="section-head">
            <h2 id="mine-title">Yours</h2>
          </div>
          {topLevel.length === 0 ? (
            <div className="panel empty">
              <p style={{ margin: "0 0 14px" }}>You haven&apos;t connected anything yet.</p>
              <Link className="btn" href="/agents/new">
                Add your first agent
              </Link>
            </div>
          ) : (
            <div className="grid">
              {topLevel.map((agent) => (
                <UserAgentCard key={agent.id} agent={agent} />
              ))}
            </div>
          )}
        </section>
      )}

      <section className="section" style={userId ? undefined : { marginTop: 0 }} aria-labelledby="builtin-title">
        <div className="section-head">
          <h2 id="builtin-title">Built in</h2>
        </div>
        <AgentsBrowser agents={catalog} />
      </section>

      {others.length > 0 && (
        <section className="section" aria-labelledby="community-title">
          <div className="section-head">
            <h2 id="community-title">Published by others</h2>
          </div>
          <div className="grid">
            {others.map((agent) => (
              <UserAgentCard key={agent.id} agent={agent} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
