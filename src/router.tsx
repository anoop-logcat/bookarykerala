import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";

export const getRouter = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 60 * 60 * 1000, // 1 hour stale time for aggressive caching
        gcTime: 24 * 60 * 60 * 1000, // Keep in memory for 24 hours
        refetchOnWindowFocus: false,
        refetchOnMount: false,
        retry: 1,
      },
    },
  });

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadDelay: 20, // Faster preloading on hover/touch
    defaultPreloadStaleTime: 5 * 60 * 1000, // Preloaded data stays fresh for 5 mins
  });

  return router;
};
