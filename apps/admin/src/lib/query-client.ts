import { getGetStaffSessionQueryKey } from "@solid-tech/api-client";
import { MutationCache, QueryCache, QueryClient, type QueryKey } from "@tanstack/react-query";
import { isSignedOut } from "@/lib/session-redirect";

let onSignedOut: () => void = () => {};

/** What to do when a request finds the session has ended (main.tsx: re-check it and redirect). */
export function setSignedOutHandler(handler: () => void) {
  onSignedOut = handler;
}

const sessionKey = getGetStaffSessionQueryKey();
const isSessionQuery = (queryKey: QueryKey) => queryKey[0] === sessionKey[0];

// One cache for the whole admin app. Data stays fresh for 30 s before a background refetch.
// A 401 on any request means the session ended while the app was open (it timed out, or the API
// restarted): forget the session and send the person to sign in again. The session query itself
// is left out, because the routes already redirect on it.
export const queryClient = new QueryClient({
  queryCache: new QueryCache({
    onError: (error, query) => {
      if (isSignedOut(error) && !isSessionQuery(query.queryKey)) onSignedOut();
    },
  }),
  mutationCache: new MutationCache({
    onError: (error) => {
      if (isSignedOut(error)) onSignedOut();
    },
  }),
  defaultOptions: {
    // A 401 won't fix itself, so don't retry it (that would hold the redirect up for seconds).
    queries: {
      staleTime: 30_000,
      retry: (failureCount, error) => !isSignedOut(error) && failureCount < 3,
    },
  },
});
