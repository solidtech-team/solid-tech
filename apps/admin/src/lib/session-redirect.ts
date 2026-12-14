import { problemOf } from "@solid-tech/api-client";

/**
 * Where to go after signing in: the page the person asked for, if it is a path in this app.
 * Anything else (another site, `//evil.example`, the login page itself) goes to the Overview.
 */
export function safeRedirect(target: string | undefined): string {
  if (!target || !target.startsWith("/") || target.startsWith("//") || target.startsWith("/\\")) {
    return "/";
  }
  if (target === "/login" || target.startsWith("/login?") || target.startsWith("/login/")) {
    return "/";
  }
  return target;
}

/** The API answered 401 UNAUTHENTICATED: there is no session, or it has ended. */
export function isSignedOut(error: unknown): boolean {
  return problemOf(error)?.code === "UNAUTHENTICATED";
}
