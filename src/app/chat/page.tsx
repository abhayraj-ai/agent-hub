import type { Metadata } from "next";
import Link from "next/link";
import { ChatPanel } from "@/components/ChatPanel";
import { isOwner } from "@/lib/studio/owner";

export const metadata: Metadata = { title: "Chat" };
export const dynamic = "force-dynamic";

export default async function Chat() {
  const owner = await isOwner();
  return (
    <>
      <div className="intro" style={{ marginBottom: 20 }}>
        <h1>Chat with the orchestrator</h1>
        <p className="muted">
          One request, many agents. Tools that act on your behalf wait for your approval in the conversation.
        </p>
      </div>
      {owner ? (
        <ChatPanel />
      ) : (
        <div className="panel" style={{ maxWidth: 560 }}>
          <p>The chat runs real agents and uses paid models, so it is for the owner of this hub.</p>
          <Link className="button" href="/sign-in?next=/chat">
            Sign in to chat
          </Link>
        </div>
      )}
    </>
  );
}
