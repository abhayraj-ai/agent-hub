/**
 * Feature flags for the multi-user platform. Each part turns on only when its
 * settings exist, so the hub keeps working (browse + owner console) without them.
 */
export const clerkEnabled = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export function supabaseConfig(): { url: string; key: string } | null {
  const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  return url && key ? { url, key } : null;
}

/** STUDIO_ENCRYPTION_KEY: 32 random bytes, base64. Generate with `openssl rand -base64 32`. */
export function encryptionKey(): Buffer | null {
  const raw = process.env.STUDIO_ENCRYPTION_KEY?.trim();
  if (!raw) return null;
  const key = Buffer.from(raw, "base64");
  return key.length === 32 ? key : null;
}

export function platformReady(): { ready: boolean; missing: string[] } {
  const missing: string[] = [];
  if (!clerkEnabled) missing.push("Clerk");
  if (!supabaseConfig()) missing.push("Supabase");
  if (!encryptionKey()) missing.push("STUDIO_ENCRYPTION_KEY");
  return { ready: missing.length === 0, missing };
}

/** Clerk user ids allowed to run platform agents without limits (comma-separated). */
export function ownerUserIds(): Set<string> {
  return new Set(
    (process.env.STUDIO_OWNER_USER_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
}
