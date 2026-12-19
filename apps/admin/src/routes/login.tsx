import { getGetStaffSessionQueryOptions } from "@solid-tech/api-client";
import { createFileRoute, redirect } from "@tanstack/react-router";
import * as z from "zod";
import { LoginPage } from "@/features/session/login-page";
import { safeRedirect } from "@/lib/session-redirect";

const loginSearchSchema = z.object({
  /** The page to open after signing in (set by the redirect from a page behind login). */
  redirect: z.string().optional(),
});

// Public: the only page staff can open without a session.
export const Route = createFileRoute("/login")({
  validateSearch: loginSearchSchema,
  beforeLoad: async ({ context, search }) => {
    // Already signed in: go where they were heading (or choose a new password first).
    // Asking also gets the API's XSRF-TOKEN cookie, which signing in sends back.
    let session: { mustChangePassword?: boolean } | null = null;
    try {
      // No retries: with the API down, show the form now (signing in will say what's wrong).
      session = await context.queryClient.query({
        ...getGetStaffSessionQueryOptions(),
        staleTime: "static",
        retry: false,
      });
    } catch {
      // No session (or the API is down; signing in will say so).
    }
    if (session) {
      if (session.mustChangePassword) {
        throw redirect({
          to: "/change-password",
          search: { redirect: search.redirect },
          replace: true,
        });
      }
      throw redirect({ href: safeRedirect(search.redirect), replace: true });
    }
  },
  component: LoginRoute,
});

function LoginRoute() {
  const { redirect: target } = Route.useSearch();
  return <LoginPage redirectTo={safeRedirect(target)} />;
}
