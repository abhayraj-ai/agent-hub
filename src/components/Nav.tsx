"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";

const LINKS = [
  { href: "/", label: "Capabilities" },
  { href: "/chat", label: "Chat" },
  { href: "/connect", label: "Connect a client" },
];

export function Nav({ owner }: { owner: boolean }) {
  const pathname = usePathname();
  const router = useRouter();

  async function signOut() {
    await fetch("/api/studio/session", { method: "DELETE" });
    router.refresh();
  }

  return (
    <header className="rail">
      <Link href="/" className="wordmark">
        Agent Studio
        <span>agents on one switchboard</span>
      </Link>
      <nav aria-label="Main">
        <ul className="nav">
          {LINKS.map((link) => {
            const active = link.href === "/" ? pathname === "/" || pathname.startsWith("/capabilities") : pathname.startsWith(link.href);
            return (
              <li key={link.href}>
                <Link href={link.href} aria-current={active ? "page" : undefined}>
                  {link.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <div className="rail-foot">
        {owner ? (
          <button type="button" className="linkish" onClick={signOut}>
            Sign out
          </button>
        ) : (
          <Link href={`/sign-in?next=${encodeURIComponent(pathname)}`}>Sign in to run agents</Link>
        )}
      </div>
    </header>
  );
}
