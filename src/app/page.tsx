import Link from "next/link";
import { AddAgentCard, AgentCard } from "@/components/AgentCard";
import { HomeComposer } from "@/components/HomeComposer";
import { loadCatalog } from "@/lib/studio/catalog";
import { isOwner } from "@/lib/studio/owner";

export const dynamic = "force-dynamic";

export default async function Home() {
  const [catalog, owner] = await Promise.all([loadCatalog(), isOwner()]);
  return (
    <div className="page">
      <section className="hero" aria-labelledby="hero-title">
        <h1 id="hero-title">What should your agents do?</h1>
        <p className="hero-sub">
          Describe the outcome. Agent Studio picks the right agents, chains their tools and asks before anything acts on
          your behalf.
        </p>
      </section>
      <HomeComposer owner={owner} agents={catalog.map(({ id, name, online }) => ({ id, name, online }))} />

      <section className="section" aria-labelledby="agents-title">
        <div className="section-head">
          <h2 id="agents-title">Your agents</h2>
          <Link href="/agents" className="muted" style={{ fontSize: 14 }}>
            View all
          </Link>
        </div>
        <div className="grid">
          {catalog.map((agent) => (
            <AgentCard key={agent.id} agent={agent} />
          ))}
          <AddAgentCard />
        </div>
      </section>
    </div>
  );
}
