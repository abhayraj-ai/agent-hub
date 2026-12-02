import "server-only";
import { auth, currentUser } from "@clerk/nextjs/server";
import { clerkEnabled } from "./config";

/** The signed-in Clerk user id, verified on the server, or null. */
export async function signedInUserId(): Promise<string | null> {
  if (!clerkEnabled) return null;
  try {
    const { userId } = await auth();
    return userId ?? null;
  } catch {
    return null;
  }
}

export async function signedInUser(): Promise<{ id: string; name: string; email: string | null; imageUrl: string | null } | null> {
  if (!clerkEnabled) return null;
  try {
    const user = await currentUser();
    if (!user) return null;
    const email = user.primaryEmailAddress?.emailAddress ?? null;
    return {
      id: user.id,
      name: user.fullName || user.username || email?.split("@")[0] || "You",
      email,
      imageUrl: user.imageUrl ?? null,
    };
  } catch {
    return null;
  }
}
