"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AgentAvatar } from "./AgentAvatar";
import { AgentsIcon, BookIcon, ChatIcon, GitHubIcon, HomeIcon, MenuIcon, PlugIcon } from "./Icons";

export interface FleetSummary {
  agents: Array<{ id: string; name: string; online: boolean }>;
  tools: number;
}

const NAV = [
  { href: "/", label: "Home", icon: HomeIcon, match: (p: string) => p === "/" },
  { href: "/agents", label: "Agents", icon: AgentsIcon, match: (p: string) => p.startsWith("/agents") || p.startsWith("/capabilities") },
  { href: "/chat", label: "Chat", icon: ChatIcon, match: (p: string) => p.startsWith("/chat") },
  { href: "/connect", label: "Connect", icon: PlugIcon, match: (p: string) => p.startsWith("/connect") },
];

function Brand() {
  return (
    <Link href="/" className="brand">
      <span className="brand-mark">
        <span />
      </span>
      <span>
        <span className="brand-name">Agent Studio</span>
      </span>
    </Link>
  );
}

export function Sidebar({ owner, fleet }: { owner: boolean; fleet: FleetSummary }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const online = fleet.agents.filter((agent) => agent.online).length;

  const [openedOn, setOpenedOn] = useState(pathname);
  if (openedOn !== pathname) {
    setOpenedOn(pathname);
    setOpen(false);
  }
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);

  async function signOut() {
    await fetch("/api/studio/session", { method: "DELETE" });
    router.refresh();
  }

  return (
    <>
      <div className="mobile-bar">
        <button type="button" className="icon-btn" aria-label="Open menu" aria-expanded={open} aria-controls="sidebar" onClick={() => setOpen(true)}>
          <MenuIcon />
        </button>
        <Brand />
      </div>
      {open && <button type="button" className="scrim" aria-label="Close menu" onClick={() => setOpen(false)} />}
      <aside id="sidebar" className="sidebar" data-open={open ? "true" : "false"} aria-label="Sidebar">
        <Brand />
        <nav aria-label="Main">
          <ul className="nav">
            {NAV.map(({ href, label, icon: Icon, match }) => (
              <li key={href}>
                <Link href={href} aria-current={match(pathname) ? "page" : undefined}>
                  <Icon />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
          <p className="nav-label">Resources</p>
          <ul className="nav">
            <li>
              <a href="https://github.com/abhayraj-ai/agent-hub/blob/main/docs/adding-a-capability.md">
                <BookIcon />
                Add an agent
              </a>
            </li>
            <li>
              <a href="https://github.com/abhayraj-ai/agent-hub">
                <GitHubIcon />
                Source
              </a>
            </li>
          </ul>
        </nav>

        <div className="side-foot">
          <Link href="/agents" className="fleet" style={{ textDecoration: "none" }}>
            <span className="avatar-stack">
              {fleet.agents.slice(0, 4).map((agent) => (
                <AgentAvatar key={agent.id} id={agent.id} name={agent.name} size="sm" />
              ))}
            </span>
            <span>
              {online} of {fleet.agents.length} online
            </span>
          </Link>
          <div className="account">
            {owner ? (
              <>
                <span className="muted">Signed in as owner</span>
                <button type="button" className="linkish" onClick={signOut}>
                  Sign out
                </button>
              </>
            ) : (
              <Link className="btn btn-secondary btn-sm" style={{ width: "100%" }} href={`/sign-in?next=${encodeURIComponent(pathname)}`}>
                Sign in
              </Link>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}
