import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getSessionCookie } from "better-auth/cookies";
import { getAuth } from "@/lib/auth";
import { getDatabase } from "@/lib/db";
import { sessionAccess } from "./access";
import { isAuthConfigured } from "@/lib/config/auth";

export class AccessError extends Error {
  constructor(public readonly code: "UNAUTHENTICATED" | "FORBIDDEN") {
    super(code);
  }
}

export async function userFromHeaders(requestHeaders: Headers) {
  // This only skips unnecessary work for an absent cookie; presence never
  // authorizes a request. The library verifies signature, DB row and expiry.
  if (!getSessionCookie(requestHeaders, { cookiePrefix: "duitflow" }) || !isAuthConfigured(process.env)) return null;
  const result = await getAuth().api.getSession({
    headers: requestHeaders,
    query: { disableCookieCache: true },
  });
  if (!result) return null;
  const access = await sessionAccess(getDatabase(), result.user.id);
  if (!access) return null;
  return { id: result.user.id, name: result.user.name, email: result.user.email, ...access };
}

// Memoized strictly per server request so layout, page, and DAL checks share
// one verified database lookup without caching across requests or users.
const getRequestUser = cache(async () => userFromHeaders(await headers()));

export async function requireUser(userId?: string) {
  const user = await getRequestUser();
  if (!user) throw new AccessError("UNAUTHENTICATED");
  if (userId !== undefined && user.id !== userId) throw new AccessError("FORBIDDEN");
  return user;
}

export async function requirePageUser() {
  try {
    return await requireUser();
  } catch (error) {
    if (error instanceof AccessError && error.code === "UNAUTHENTICATED") redirect("/sign-in");
    throw error;
  }
}

export async function requireAdmin(userId?: string) {
  const user = await requireUser(userId);
  if (!user.admin) throw new AccessError("FORBIDDEN");
  return user;
}

export async function signInPolicy() {
  if (!isAuthConfigured(process.env)) return null;
  try {
    return await getDatabase().systemSettings.findUnique({
      where: { id: 1 }, select: { signupEnabled: true, maintenance: true },
    });
  } catch { return null; }
}
