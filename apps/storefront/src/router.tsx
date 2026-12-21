import {
  QueryClient,
  QueryClientProvider,
  dehydrate,
  hydrate,
  type DehydratedState,
} from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

// Called once in the browser and once per request on the server, so customers never
// share a query cache. Data stays fresh for 30 s before a background refetch.
export function getRouter() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { staleTime: 30_000 } },
  });

  return createRouter({
    routeTree,
    context: { queryClient },
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
    defaultPreload: "intent",
    dehydrate: () => ({ queryClientJson: JSON.stringify(dehydrate(queryClient)) }),
    hydrate: (dehydrated: { queryClientJson?: string }) => {
      if (dehydrated.queryClientJson) {
        hydrate(queryClient, JSON.parse(dehydrated.queryClientJson) as DehydratedState);
      }
    },
    Wrap: ({ children }) => (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    ),
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
}
