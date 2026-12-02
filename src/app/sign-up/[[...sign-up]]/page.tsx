import type { Metadata } from "next";
import { SignUp } from "@clerk/nextjs";
import { notFound } from "next/navigation";
import { clerkEnabled } from "@/lib/platform/config";

export const metadata: Metadata = { title: "Create an account" };

export default function SignUpPage() {
  if (!clerkEnabled) notFound();
  return (
    <div className="page page-narrow">
      <div className="auth">
        <SignUp routing="path" path="/sign-up" signInUrl="/sign-in" forceRedirectUrl="/agents/new" />
      </div>
    </div>
  );
}
