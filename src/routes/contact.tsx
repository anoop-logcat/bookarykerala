import { createFileRoute, Link } from "@tanstack/react-router";
import { AppLayout } from "@/components/AppLayout";

export const Route = createFileRoute("/contact")({
  component: ContactPage,
  head: () => ({
    meta: [
      { title: "Contact Us — Bookary" },
      { name: "description", content: "Get in touch with the Bookary team for support, feedback, or library onboarding." },
      { property: "og:title", content: "Contact Us — Bookary" },
      { property: "og:description", content: "Get in touch with the Bookary team for support, feedback, or library onboarding." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bookary.in/contact" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "canonical", href: "https://bookary.in/contact" },
    ],
  }),
});

const TOPICS = [
  { title: "Readers", text: "Trouble signing in, a rental request that seems stuck, or a problem with your diary or reviews. Tell us the email you signed up with and the book or library involved." },
  { title: "Libraries that want to join", text: "Tell us your library's name, its place and district, roughly how many books it holds and whether you already have a list of them in a register or a spreadsheet. We will explain how the catalogue is brought in." },
  { title: "Corrections to a book", text: "A wrong writer, a misspelt title, the wrong cover or a synopsis that belongs to another edition. Send the link to the book page and what should change." },
  { title: "Writers and publishers", text: "If a cover or description from your book should be changed or removed, write to us with the title and we will act on it." },
];

function ContactPage() {
  return (
    <AppLayout>
      <article className="mx-auto max-w-3xl px-4 py-8 space-y-8">
        <header className="space-y-4">
          <h1 className="text-3xl font-bold">Contact</h1>
          <p className="text-muted-foreground leading-relaxed">
            Bookary works with local libraries in Kerala and the readers who use them. Whether you
            have a question, found a mistake in the catalogue or run a library that would like to
            join, we would like to hear from you.
          </p>
        </header>

        <section className="rounded-lg border p-5 space-y-2">
          <h2 className="text-lg font-semibold">Write to us</h2>
          <p><span className="font-medium">Email:</span> <a className="text-primary hover:underline" href="mailto:bookarylib@gmail.com">bookarylib@gmail.com</a></p>
          <p className="text-sm text-muted-foreground leading-relaxed">
            You can write in Malayalam or English. Email is the way to reach the Bookary team;
            please include enough detail for us to find the book, library or account you mean.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">What to include</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {TOPICS.map((topic) => (
              <div key={topic.title} className="rounded-lg border p-4">
                <h3 className="font-medium">{topic.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground leading-relaxed">{topic.text}</p>
              </div>
            ))}
          </div>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Questions about a loan</h2>
          <p className="text-muted-foreground leading-relaxed">
            Books are lent, collected and returned at the library itself, so the librarian is the
            right person to ask about opening times, due dates, renewals and membership. Each
            library's place and catalogue are on
            the <Link to="/libraries" className="text-primary hover:underline">Libraries page</Link>.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Privacy requests</h2>
          <p className="text-muted-foreground leading-relaxed">
            To ask what Bookary holds about you, or to have your account and reading history
            removed, email us from the address you signed up with. Our <Link to="/privacy" className="text-primary hover:underline">Privacy</Link> and <Link to="/terms" className="text-primary hover:underline">Terms</Link> pages
            explain how the platform is run. To learn what Bookary is and how borrowing works, see
            the <Link to="/about" className="text-primary hover:underline">About page</Link>.
          </p>
        </section>
      </article>
    </AppLayout>
  );
}
