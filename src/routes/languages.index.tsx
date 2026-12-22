import { createFileRoute } from "@tanstack/react-router";
import { LanguagesPage } from "./languages";

export const Route = createFileRoute("/languages/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Browse Books by Language · Bookary" },
      { name: "description", content: "Explore Malayalam, English, and other language titles in our library collection." },
      { property: "og:title", content: "Browse Books by Language · Bookary" },
      { property: "og:description", content: "Explore Malayalam, English, and other language titles in our library collection." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "canonical", href: "https://bookary.in/languages" },
    ],
  }),
  component: LanguagesPage,
});
