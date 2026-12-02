import type { Metadata } from "next";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { isOwner } from "@/lib/studio/owner";

export const metadata: Metadata = {
  title: { default: "Agent Studio", template: "%s · Agent Studio" },
  description: "Run and chain independently deployed AI agents through one MCP hub.",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const owner = await isOwner();
  return (
    <html lang="en">
      <body>
        <div className="shell">
          <Nav owner={owner} />
          <main className="content" id="main">
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
