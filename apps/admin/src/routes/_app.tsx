import {
  getGetStaffSessionQueryKey,
  getGetStaffSessionQueryOptions,
  problemNotice,
  useDeleteStaffSession,
} from "@solid-tech/api-client";
import { Button } from "@solid-tech/ui/components/button";
import {
  Callout,
  CalloutActions,
  CalloutDescription,
  CalloutTitle,
  NoticeIcon,
  noticeTone,
} from "@solid-tech/ui/components/callout";
import { toastNotice } from "@solid-tech/ui/components/sonner";
import { useQueryClient } from "@tanstack/react-query";
import {
  Outlet,
  createFileRoute,
  redirect,
  useNavigate,
  useRouter,
  type ErrorComponentProps,
} from "@tanstack/react-router";
import { useRef } from "react";
import { AppShell } from "@/components/app-shell";
import { isSignedOut } from "@/lib/session-redirect";

// Layout for every page behind login (the "_app" prefix adds nothing to the URL). Before any
// page opens it asks the API who is signed in; without a session it sends the person to /login,
// which brings them back here after signing in.
export const Route = createFileRoute("/_app")({
  beforeLoad: async ({ context, location }) => {
    try {
      // A cached session is used as is ("static"); a 401 from any later request clears it, and
      // the next navigation asks again (lib/query-client.ts). No retries: with the API down,
      // "Couldn't reach Solid Tech" and its Try again show at once instead of after ~7 seconds.
      const session = await context.queryClient.query({
        ...getGetStaffSessionQueryOptions(),
        staleTime: "static",
        retry: false,
      });
      if (session.mustChangePassword) {
        throw redirect({ to: "/change-password", search: { redirect: location.href } });
      }
      return { session };
    } catch (error) {
      if (isSignedOut(error)) {
        throw redirect({ to: "/login", search: { redirect: location.href } });
      }
      throw error;
    }
  },
  errorComponent: AppLoadError,
  component: AppLayout,
});

function AppLayout() {
  const { session } = Route.useRouteContext();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const router = useRouter();

  const signOut = useDeleteStaffSession({
    mutation: {
      onSuccess: async () => {
        // Forget the session first, so /login doesn't send the person straight back; then drop
        // everything else this person loaded.
        queryClient.removeQueries({ queryKey: getGetStaffSessionQueryKey() });
        await navigate({ to: "/login", replace: true });
        queryClient.clear();
      },
      onError: (error) => toastNotice(problemNotice(error)),
    },
  });

  // A form with unsaved changes asks before it is left, so leave the page first and sign out only
  // if it let go; signing out first would leave "Stay" on a form that can no longer save. After
  // Stay the navigation stays pending and ends with whichever one comes next, so only a page this
  // attempt opened, marked in its history state, signs out.
  const signOutAttempt = useRef(0);
  const leaveThenSignOut = async () => {
    if (router.state.location.pathname !== "/") {
      const attempt = ++signOutAttempt.current;
      await navigate({ to: "/", state: (current) => ({ ...current, signOutAttempt: attempt }) });
      if (router.state.location.state.signOutAttempt !== attempt) return;
    }
    signOut.mutate();
  };

  return (
    <AppShell session={session} onSignOut={() => void leaveThenSignOut()}>
      <Outlet />
    </AppShell>
  );
}

declare module "@tanstack/react-router" {
  interface HistoryState {
    /** Set on the page that signing out opens first (see `leaveThenSignOut`). */
    signOutAttempt?: number;
  }
}

// The API couldn't say who is signed in (it is down, or something broke): say so, and offer to
// try again instead of showing an empty shell.
function AppLoadError({ error }: ErrorComponentProps) {
  const router = useRouter();
  const notice = problemNotice(error);

  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-sunken p-6 text-ink">
      <Callout tone={noticeTone(notice.kind)} className="max-w-110">
        <NoticeIcon kind={notice.kind} />
        <CalloutTitle>{notice.title}</CalloutTitle>
        <CalloutDescription>{notice.description}</CalloutDescription>
        <CalloutActions>
          <Button size="sm" variant="secondary" onClick={() => void router.invalidate()}>
            Try again
          </Button>
        </CalloutActions>
      </Callout>
    </main>
  );
}
