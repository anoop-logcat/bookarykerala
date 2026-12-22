import { createFileRoute } from "@tanstack/react-router";
import { AppLayout } from "@/components/AppLayout";

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
  head: () => ({
    meta: [
      { title: "Privacy Policy — Bookary" },
      { name: "description", content: "How Bookary collects, uses, and protects your personal information." },
      { property: "og:title", content: "Privacy Policy — Bookary" },
      { property: "og:description", content: "How Bookary collects, uses, and protects your personal information." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bookary.in/privacy" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "canonical", href: "https://bookary.in/privacy" },
    ],
  }),
});

function PrivacyPage() {
  return (
    <AppLayout>
      <section className="mx-auto max-w-3xl px-4 py-8 space-y-5 text-sm leading-relaxed text-muted-foreground">
        <h1 className="text-3xl font-bold text-foreground">Privacy Policy</h1>
        <p>This page is maintained by the Bookary team to explain how the app handles your data.</p>

        <h2 className="text-lg font-semibold text-foreground">Information we collect</h2>
        <p>
          When you create an account we store your email, display name, and (optionally) a phone
          number and delivery address that you provide for rentals. Libraries you join and books
          you rent, review, or add to your reading diary are stored to power the app.
        </p>

        <h2 className="text-lg font-semibold text-foreground">How we use it</h2>
        <p>
          Your information is used to operate rentals, waitlists, notifications, and reviews,
          and to give library administrators the details they need to fulfill your requests.
        </p>

        <h2 className="text-lg font-semibold text-foreground">Sharing</h2>
        <p>
          Rental and membership details are visible to administrators of the libraries you
          interact with. We do not sell your personal information.
        </p>

        <h2 className="text-lg font-semibold text-foreground">Your choices</h2>
        <p>
          You can edit your profile at any time or contact us to request account deletion at
          <a className="text-primary hover:underline ml-1" href="mailto:bookarylib@gmail.com">bookarylib@gmail.com</a>.
        </p>
      </section>
    </AppLayout>
  );
}
