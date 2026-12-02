import type { Metadata } from "next";
import Link from "next/link";
import { OnboardForm } from "@/components/OnboardForm";
import { signedInUserId } from "@/lib/platform/auth";
import { platformReady } from "@/lib/platform/config";
import { isOwner } from "@/lib/studio/owner";

export const metadata: Metadata = { title: "Add an agent" };
export const dynamic = "force-dynamic";

export default async function NewAgent({ searchParams }: { searchParams: Promise<{ kind?: string }> }) {
  const [{ kind }, userId, owner] = await Promise.all([searchParams, signedInUserId(), isOwner()]);
  const ready = platformReady();
  const initialKind = (["mcp", "subagent", "skill", "plugin"] as const).find((entry) => entry === kind) ?? "mcp";

  return (
    <div className="page" style={{ maxWidth: 920 }}>
      <header className="page-head">
        <div>
          <h1>Add an agent</h1>
          <p>Connect anything that already runs somewhere: an MCP server, a deployed agent, a skill file, or a plugin that bundles them.</p>
        </div>
      </header>
      {!ready.ready ? (
        <div className="notice warn">
          <p style={{ margin: 0 }}>
            Accounts aren&apos;t switched on for this deployment yet, so agents can&apos;t be saved.
            {owner ? ` Missing: ${ready.missing.join(", ")}. See docs/onboarding-agents.md for setup.` : " Check back soon."}
          </p>
        </div>
      ) : !userId ? (
        <div className="panel">
          <div className="panel-body">
            <p style={{ marginTop: 0 }}>Sign in with your Google or GitHub account to add agents. They stay private to you until you publish them.</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Link className="btn" href="/sign-up">
                Create an account
              </Link>
              <Link className="btn btn-secondary" href="/sign-in?next=/agents/new">
                Sign in
              </Link>
            </div>
          </div>
        </div>
      ) : (
        <OnboardForm initialKind={initialKind} />
      )}
    </div>
  );
}
