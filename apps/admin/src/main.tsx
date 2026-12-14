import { QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider, createRouter } from "@tanstack/react-router";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { getGetStaffSessionQueryKey } from "@solid-tech/api-client";
import { queryClient, setSignedOutHandler } from "@/lib/query-client";
import { routeTree } from "./routeTree.gen";
import "./styles.css";

const router = createRouter({
  routeTree,
  context: { queryClient },
  defaultPreload: "intent",
});

// The session ended while the app was open: drop it, so the `_app` route checks again and sends
// the person to /login (and back here after signing in).
setSignedOutHandler(() => {
  queryClient.removeQueries({ queryKey: getGetStaffSessionQueryKey() });
  void router.invalidate();
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </StrictMode>,
);
