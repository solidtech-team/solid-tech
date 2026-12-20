import { getGetStaffSessionQueryOptions } from "@solid-tech/api-client";
import { createFileRoute, redirect } from "@tanstack/react-router";
import * as z from "zod";
import { ChangePasswordPage } from "@/features/session/change-password-page";
import { isSignedOut, safeRedirect } from "@/lib/session-redirect";

const changePasswordSearchSchema = z.object({
  redirect: z.string().optional(),
});

// Shown right after sign-in when an admin has reset the staff member's password.
export const Route = createFileRoute("/change-password")({
  validateSearch: changePasswordSearchSchema,
  beforeLoad: async ({ context, search }) => {
    try {
      const session = await context.queryClient.query({
        ...getGetStaffSessionQueryOptions(),
        staleTime: "static",
        retry: false,
      });
      if (!session.mustChangePassword) {
        throw redirect({ href: safeRedirect(search.redirect), replace: true });
      }
      return { session };
    } catch (error) {
      if (isSignedOut(error)) {
        throw redirect({ to: "/login", search: { redirect: search.redirect } });
      }
      throw error;
    }
  },
  component: ChangePasswordRoute,
});

function ChangePasswordRoute() {
  const { session } = Route.useRouteContext();
  const { redirect: target } = Route.useSearch();
  return <ChangePasswordPage session={session} redirectTo={safeRedirect(target)} />;
}
