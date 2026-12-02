import type { Metadata } from "next";
import { SignIn } from "@clerk/nextjs";
import { SignInForm } from "@/components/SignInForm";
import { clerkEnabled } from "@/lib/platform/config";

export const metadata: Metadata = { title: "Sign in" };

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; redirect_url?: string }> }) {
  const { next } = await searchParams;
  const safeNext = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";

  return (
    <div className="page page-narrow">
      <div className="auth">
        {clerkEnabled ? (
          <>
            <SignIn routing="path" path="/sign-in" signUpUrl="/sign-up" forceRedirectUrl={safeNext} />
            <details className="owner-token">
              <summary>Hub owner? Sign in with a hub token</summary>
              <SignInForm next={safeNext} />
            </details>
          </>
        ) : (
          <>
            <span className="brand-mark" aria-hidden="true">
              <span />
            </span>
            <h1>Sign in to Agent Studio</h1>
            <p className="muted" style={{ marginTop: 0, marginBottom: 22 }}>
              Anyone can browse agents. Accounts are not set up on this deployment yet, so running tools is for the owner of
              this hub.
            </p>
            <SignInForm next={safeNext} />
          </>
        )}
      </div>
    </div>
  );
}
