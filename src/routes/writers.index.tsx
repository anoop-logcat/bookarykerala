import { createFileRoute } from "@tanstack/react-router";
import { WritersPage } from "./writers";

export const Route = createFileRoute("/writers/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Browse Authors & Writers · Bookary" },
      { name: "description", content: "Discover books from your favorite Malayalam and international authors." },
      { property: "og:title", content: "Browse Authors & Writers · Bookary" },
      { property: "og:description", content: "Discover books from your favorite Malayalam and international authors." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "canonical", href: "https://bookary.in/writers" },
    ],
  }),
  component: WritersPage,
});