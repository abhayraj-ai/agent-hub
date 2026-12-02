import type { Metadata } from "next";
import Link from "next/link";
import { ChatPanel } from "@/components/ChatPanel";
import { signedInUserId } from "@/lib/platform/auth";
import { platformReady } from "@/lib/platform/config";
import { billingSettings } from "@/lib/platform/billing";
import { ensureSignupGrant } from "@/lib/platform/credits";
import { offeredModels } from "@/lib/platform/models";
import { creditBalance, listMyAgents } from "@/lib/platform/store";
import type { UserAgent } from "@/lib/platform/types";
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
            {ready ? ` Sign in with Google or GitHub; new accounts start with ${billingSettings().signupCredits} free credits.` : ""}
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

  if (userId && !owner) await ensureSignupGrant(userId).catch(() => undefined);
  const [mine, balance, models] = await Promise.all([
    userId ? listMyAgents(userId).catch(() => [] as UserAgent[]) : Promise.resolve([] as UserAgent[]),
    userId && !owner ? creditBalance(userId).catch(() => 0) : Promise.resolve(null),
    offeredModels(),
  ]);

  const agents = [
    ...catalog.map(({ id, name, online }) => ({ id, name, online })),
    ...mine.filter((agent) => agent.endpoint).map((agent) => ({ id: `u-${agent.slug}`, name: agent.name, online: agent.status === "ok" })),
    { id: "skills", name: "Your skills", online: true },
  ];

  return (
    <ChatPanel
      agents={agents}
      initialPrompt={q?.slice(0, 4000)}
      models={models.map(({ id, name }) => ({ id, name }))}
      credits={balance}
    />
  );
}
