import type { Metadata } from "next";
import Link from "next/link";
import { ChatPanel } from "@/components/ChatPanel";
import { signedInUserId } from "@/lib/platform/auth";
import { platformReady } from "@/lib/platform/config";
import { TRIAL_CHATS_PER_DAY } from "@/lib/platform/limits";
import { listKeys, listMyAgents } from "@/lib/platform/store";
import { MODEL_PROVIDERS, PROVIDER_LABELS, type UserAgent } from "@/lib/platform/types";
import { loadCatalog } from "@/lib/studio/catalog";
import { isOwner } from "@/lib/studio/owner";

export const metadata: Metadata = { title: "Chat" };
export const dynamic = "force-dynamic";

export default async function Chat({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const ready = platformReady().ready;
  const [{ q }, owner, catalog, userId] = await Promise.all([searchParams, isOwner(), loadCatalog(), ready ? signedInUserId() : Promise.resolve(null)]);

  if (!owner && !userId) {
    const next = q ? `/chat?q=${encodeURIComponent(q)}` : "/chat";
    return (
      <div className="page page-narrow">
        <div className="auth">
          <span className="brand-mark" aria-hidden="true">
            <span />
          </span>
          <h1>Sign in to chat with your agents</h1>
          <p className="muted">
            The orchestrator plans with a model, calls the agents you&apos;ve connected and asks before anything acts for you.
            {ready ? ` New accounts get ${TRIAL_CHATS_PER_DAY} free chats a day; add your own model key for more.` : ""}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 18 }}>
            <Link className="btn" href={`/sign-in?next=${encodeURIComponent(next)}`}>
              Sign in
            </Link>
            {ready && (
              <Link className="btn btn-secondary" href="/sign-up">
                Create an account
              </Link>
            )}
          </div>
        </div>
      </div>
    );
  }

  const [mine, keys] = userId ? await Promise.all([listMyAgents(userId).catch(() => [] as UserAgent[]), listKeys(userId).catch(() => [])]) : [[], []];
  const provider = MODEL_PROVIDERS.find((entry) => keys.some((key) => key.provider === entry));
  const modelNote = provider
    ? `Using your ${PROVIDER_LABELS[provider]} key`
    : owner
      ? "Using the hub's AI Gateway budget"
      : `Free trial: ${TRIAL_CHATS_PER_DAY} chats a day`;

  const agents = [
    ...catalog.map(({ id, name, online }) => ({ id, name, online })),
    ...mine.filter((agent) => agent.endpoint).map((agent) => ({ id: `u-${agent.slug}`, name: agent.name, online: agent.status === "ok" })),
    { id: "skills", name: "Your skills", online: true },
  ];

  return <ChatPanel agents={agents} initialPrompt={q?.slice(0, 4000)} modelNote={modelNote} needsKey={!provider && !owner} />;
}
