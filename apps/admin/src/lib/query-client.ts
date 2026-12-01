import { QueryClient } from "@tanstack/react-query";

// One cache for the whole admin app. Data stays fresh for 30 s before a background refetch.
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000 },
  },
});
