import type { Metadata } from "next";
import Link from "next/link";
import { ChatPanel } from "@/components/ChatPanel";
import { loadCatalog } from "@/lib/studio/catalog";
import { isOwner } from "@/lib/studio/owner";

export const metadata: Metadata = { title: "Chat" };
export const dynamic = "force-dynamic";

export default async function Chat({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const [{ q }, owner, catalog] = await Promise.all([searchParams, isOwner(), loadCatalog()]);
  if (!owner) {
    const next = q ? `/chat?q=${encodeURIComponent(q)}` : "/chat";
    return (
      <div className="page page-narrow">
        <div className="auth">
          <span className="brand-mark" aria-hidden="true">
            <span />
          </span>
          <h1>Chat runs real agents</h1>
          <p className="muted">
            It calls live tools and a paid model, so it is limited to the owner of this hub. You can still browse every agent
            and read its tools and skill.
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 18 }}>
            <Link className="btn" href={`/sign-in?next=${encodeURIComponent(next)}`}>
              Sign in to chat
            </Link>
            <Link className="btn btn-secondary" href="/agents">
              Browse agents
            </Link>
          </div>
        </div>
      </div>
    );
  }
  return (
    <ChatPanel
      agents={catalog.map(({ id, name, online }) => ({ id, name, online }))}
      initialPrompt={q?.slice(0, 4000)}
    />
  );
}
