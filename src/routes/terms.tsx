import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/AppLayout";

export const Route = createFileRoute("/terms")({
  component: TermsPage,
  head: () => ({
    meta: [
      { title: "Terms & Conditions — Bookary" },
      { name: "description", content: "The terms that govern your use of the Bookary platform." },
      { property: "og:title", content: "Terms & Conditions — Bookary" },
      { property: "og:description", content: "The terms that govern your use of the Bookary platform." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bookary.in/terms" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "canonical", href: "https://bookary.in/terms" },
    ],
  }),
});

function TermsPage() {
  return (
    <AppLayout>
      <section className="mx-auto max-w-3xl px-4 py-8 space-y-5 text-sm leading-relaxed text-muted-foreground">
        <h1 className="text-3xl font-bold text-foreground">Terms & Conditions</h1>
        <p>
          By using Bookary you agree to these terms. Please read them carefully.
        </p>

        <h2 className="text-lg font-semibold text-foreground">Use of the service</h2>
        <p>
          Bookary is provided to help libraries and readers manage rentals and discover books.
          You agree to use the service lawfully and to respect the libraries and members you
          interact with.
        </p>

        <h2 className="text-lg font-semibold text-foreground">Rentals</h2>
        <p>
          When you request a book, you commit to returning it in good condition by the return
          date set by the library. Fees, damages, and late returns are governed by the policies
          of the individual library that owns the book.
        </p>

        <h2 className="text-lg font-semibold text-foreground">Content and reviews</h2>
        <p>
          Reviews and posts you submit must be your own and must not be abusive, unlawful, or
          infringe on anyone's rights. We may remove content that violates these terms.
        </p>

        <h2 className="text-lg font-semibold text-foreground">Changes</h2>
        <p>
          We may update these terms as the platform evolves. Continued use of Bookary after an
          update means you accept the revised terms.
        </p>
      </section>
    </AppLayout>
  );
}
