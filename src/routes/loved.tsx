import { createFileRoute, redirect } from "@tanstack/react-router";

// Loved has been merged into the Reading Diary as the "Loved" tab.
// Keep this route as a redirect so bookmarks and internal links still work.
export const Route = createFileRoute("/loved")({
  ssr: false,
  beforeLoad: () => {
    throw redirect({ to: "/diary" });
  },
  component: () => null,
});
