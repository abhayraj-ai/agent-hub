import { clerkMiddleware } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest } from "next/server";

// Clerk turns on only when its publishable key is set at build time, so the hub
// keeps working (browse + owner console) on deployments without accounts.
const clerkConfigured = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export default clerkConfigured ? clerkMiddleware() : (_request: NextRequest) => (void _request, NextResponse.next());

export const config = {
  // The MCP endpoint and health check use bearer tokens, not browser sessions.
  matcher: ["/((?!_next|api/mcp|api/health|api/billing/webhook|.*\\..*).*)", "/(api(?!/mcp|/health|/billing/webhook))(.*)"],
};
