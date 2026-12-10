import { Toaster } from "@solid-tech/ui/components/sonner";
import type { QueryClient } from "@tanstack/react-query";
import { Outlet, createRootRouteWithContext, useRouterState } from "@tanstack/react-router";
import { useTheme } from "@/lib/theme";

export interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
});

// One toaster for the whole admin: `toastNotice(problemNotice(error))` from any screen.
// It follows the admin's theme, except on the POS, which is always light.
function RootLayout() {
  const { theme } = useTheme();
  const onPos = useRouterState({
    select: (state) => /^\/pos(\/|$)/.test(state.location.pathname),
  });

  return (
    <>
      <Outlet />
      <Toaster theme={onPos ? "light" : theme} />
    </>
  );
}
