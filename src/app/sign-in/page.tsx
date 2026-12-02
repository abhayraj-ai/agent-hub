import type { Metadata } from "next";
import { SignInForm } from "@/components/SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return (
    <div style={{ maxWidth: 460 }}>
      <div className="intro">
        <h1>Sign in to run agents</h1>
        <p className="muted">
          Anyone can browse the agents. Running tools and using the chat are for the owner of this hub, who signs in with
          a hub token.
        </p>
      </div>
      <SignInForm next={safeNext} />
    </div>
  );
}
