import type { Metadata } from "next";
import Link from "next/link";
import { KeysManager } from "@/components/KeysManager";
import { signedInUserId } from "@/lib/platform/auth";
import { platformReady } from "@/lib/platform/config";
import { TRIAL_CHATS_PER_DAY } from "@/lib/platform/limits";
import { listKeys } from "@/lib/platform/store";

export const metadata: Metadata = { title: "API keys" };
export const dynamic = "force-dynamic";

export default async function Settings() {
  const ready = platformReady();
  const userId = ready.ready ? await signedInUserId() : null;
  const keys = userId ? await listKeys(userId) : [];

  return (
    <div className="page" style={{ maxWidth: 820 }}>
      <header className="page-head">
        <div>
          <h1>API keys</h1>
          <p>
            Your agents run on your own model account. Add a key for the provider you use. Keys are encrypted on the server,
            checked with the provider before saving, and never shown again in full.
          </p>
        </div>
      </header>
      {!ready.ready ? (
        <div className="notice warn">Accounts aren&apos;t switched on for this deployment yet.</div>
      ) : !userId ? (
        <div className="panel">
          <div className="panel-body">
            <p style={{ marginTop: 0 }}>Sign in to manage your keys.</p>
            <Link className="btn" href="/sign-in?next=/settings">
              Sign in
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="notice" style={{ marginBottom: 18 }}>
            No key yet? You get {TRIAL_CHATS_PER_DAY} free chats a day on Agent Studio&apos;s model to try things out.
          </div>
          <KeysManager initial={keys} />
        </>
      )}
    </div>
  );
}
