import { createFileRoute } from "@tanstack/react-router";
import { GenresPage } from "./genres";

export const Route = createFileRoute("/genres/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Explore Book Genres · Bookary" },
      { name: "description", content: "From Novels to Poetry, find your next read by exploring our diverse genre categories." },
      { property: "og:title", content: "Explore Book Genres · Bookary" },
      { property: "og:description", content: "From Novels to Poetry, find your next read by exploring our diverse genre categories." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "canonical", href: "https://bookary.in/genres" },
    ],
  }),
  component: GenresPage,
});