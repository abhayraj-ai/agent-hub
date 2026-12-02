import type { Metadata } from "next";
import { SignInForm } from "@/components/SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignIn({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
  return (
    <div className="page page-narrow">
      <div className="auth">
        <span className="brand-mark" aria-hidden="true">
          <span />
        </span>
        <h1>Sign in to Agent Studio</h1>
        <p className="muted" style={{ marginTop: 0, marginBottom: 22 }}>
          Anyone can browse agents. Running tools and chatting are for the owner of this hub.
        </p>
        <SignInForm next={safeNext} />
      </div>
    </div>
  );
}
