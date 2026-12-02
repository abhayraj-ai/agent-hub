import type { Metadata } from "next";
import "@fontsource-variable/instrument-sans";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./globals.css";
import { Sidebar } from "@/components/Sidebar";
import { loadCatalog } from "@/lib/studio/catalog";
import { isOwner } from "@/lib/studio/owner";

export const metadata: Metadata = {
  title: { default: "Agent Studio", template: "%s · Agent Studio" },
  description: "Run and chain independently deployed AI agents from one place, over MCP.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const [owner, catalog] = await Promise.all([isOwner(), loadCatalog()]);
  const fleet = {
    agents: catalog.map((agent) => ({ id: agent.id, name: agent.name, online: agent.online })),
    tools: catalog.reduce((sum, agent) => sum + agent.tools.length, 0),
  };
  return (
    <html lang="en">
      <body>
        <a className="skip" href="#main">
          Skip to content
        </a>
        <div className="app">
          <Sidebar owner={owner} fleet={fleet} />
          <main className="main" id="main">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
