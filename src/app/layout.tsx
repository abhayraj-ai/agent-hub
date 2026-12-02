import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import "@fontsource-variable/instrument-sans";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./globals.css";
import { Sidebar } from "@/components/Sidebar";
import { signedInUser } from "@/lib/platform/auth";
import { clerkEnabled } from "@/lib/platform/config";
import { loadCatalog } from "@/lib/studio/catalog";
import { isOwner } from "@/lib/studio/owner";

export const metadata: Metadata = {
  title: { default: "Agent Studio", template: "%s · Agent Studio" },
  description: "Build, connect and run AI agents: MCP servers, subagents, skills and plugins. Pay as you go with credits.",
};

const clerkAppearance = {
  // Google and GitHub first, as full-width buttons; email stays available below.
  options: { socialButtonsVariant: "blockButton" as const, socialButtonsPlacement: "top" as const },
  variables: { colorPrimary: "#15171c", fontFamily: "'Instrument Sans Variable', system-ui, sans-serif", borderRadius: "10px" },
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [owner, catalog, user] = await Promise.all([isOwner(), loadCatalog(), signedInUser()]);
  const fleet = {
    agents: catalog.map((agent) => ({ id: agent.id, name: agent.name, online: agent.online })),
    tools: catalog.reduce((sum, agent) => sum + agent.tools.length, 0),
  };
  const account = { clerk: clerkEnabled, user: user && { name: user.name, email: user.email } };
  const body = (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <div className="app">
          <Sidebar owner={owner} fleet={fleet} account={account} />
          <main className="main" id="main">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
  return clerkEnabled ? <ClerkProvider appearance={clerkAppearance}>{body}</ClerkProvider> : body;
}
