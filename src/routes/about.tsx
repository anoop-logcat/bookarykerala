import { createFileRoute, Link } from "@tanstack/react-router";
import { AppLayout } from "@/components/AppLayout";

export const Route = createFileRoute("/about")({
  component: AboutPage,
  head: () => ({
    meta: [
      { title: "About Bookary — Explore Malayalam Books & Local Libraries" },
      { name: "description", content: "Bookary puts the catalogues of Kerala's local libraries online: find a Malayalam book, see if it is on the shelf, borrow it and keep a reading diary." },
      { property: "og:title", content: "About Bookary — Explore Malayalam Books & Local Libraries" },
      { property: "og:description", content: "Bookary puts the catalogues of Kerala's local libraries online: find a Malayalam book, see if it is on the shelf, borrow it and keep a reading diary." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bookary.in/about" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [
      { rel: "canonical", href: "https://bookary.in/about" },
    ],
  }),
});

const STEPS = [
  { title: "Find a book", text: "Search by title, writer or genre in Malayalam or English, or browse a library's shelves. Every entry shows which library holds the book, its rack number and whether a copy is on the shelf right now." },
  { title: "Ask to borrow it", text: "Sign in and send a rental request to the library. If the book is already with another reader, you can reserve it and Bookary tells you when it is back." },
  { title: "Collect it from the library", text: "A librarian approves the request and hands the book over. You can follow each step, and the return date, on your Tracking page." },
  { title: "Return and remember", text: "When you finish, request a return and bring the book back. Your Diary keeps the list of what you read, with your notes, star ratings and reviews." },
];

function AboutPage() {
  return (
    <AppLayout>
      <article className="mx-auto max-w-3xl px-4 py-8 space-y-10">
        <header className="space-y-4">
          <h1 className="text-3xl font-bold">About Bookary</h1>
          <p className="text-muted-foreground leading-relaxed">
            Bookary is a reading platform for the village and town libraries of Kerala. It puts a
            library's whole catalogue online, so that anyone nearby can see what is on the shelves,
            ask to borrow a book and keep a record of what they have read.
          </p>
          <p className="text-muted-foreground leading-relaxed">
            Kerala's vayanasalas and grandhalayams hold thousands of Malayalam books, many of them
            long out of print and hard to find in shops. Most of these collections were listed only
            in handwritten registers. Bookary gives them a searchable home on the web without
            changing what makes a local library special: a real room, real shelves and a librarian
            who knows the readers.
          </p>
        </header>

        <section className="space-y-4">
          <h2 className="text-xl font-semibold">How it works for readers</h2>
          <ol className="space-y-3">
            {STEPS.map((step, i) => (
              <li key={step.title} className="rounded-lg border p-4">
                <h3 className="font-medium">{i + 1}. {step.title}</h3>
                <p className="mt-1 text-sm text-muted-foreground leading-relaxed">{step.text}</p>
              </li>
            ))}
          </ol>
          <p className="text-muted-foreground leading-relaxed">
            Browsing the catalogue, reading a synopsis and seeing other readers' reviews need no
            account. You only sign in to borrow, to save books you love and to keep your diary.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">What you will find here</h2>
          <ul className="list-disc space-y-2 pl-5 text-muted-foreground leading-relaxed">
            <li>Novels, short stories, poetry, plays, memoirs, travel writing, children's literature and study books, mostly in Malayalam, with titles shown in both Malayalam and English script.</li>
            <li>A page for every book with its writer, genre, publisher, year, page count, cover and synopsis where the library has them.</li>
            <li>Shelves arranged by <Link to="/genres" className="text-primary hover:underline">genre</Link>, <Link to="/writers" className="text-primary hover:underline">writer</Link> and <Link to="/languages" className="text-primary hover:underline">language</Link>, and a profile for each <Link to="/libraries" className="text-primary hover:underline">library</Link>.</li>
            <li>Ratings and reviews written by members who borrowed and read the book.</li>
          </ul>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">How the catalogue is kept accurate</h2>
          <p className="text-muted-foreground leading-relaxed">
            Each entry starts from the library's own accession register: title, writer and rack
            number as the librarian recorded them. Library staff then compare the entry with the
            publisher's own listing, such as DC Books, Chintha or Mathrubhumi, and add the cover,
            ISBN, page count, year and synopsis after checking that the edition matches. A cover is
            shown to readers only after a staff member has checked it. Copies of the same title in
            different libraries share one set of details and one set of reviews.
          </p>
          <p className="text-muted-foreground leading-relaxed">
            Availability comes from the lending desk itself. When a librarian hands a book over or
            takes it back, the catalogue changes with it.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">For libraries</h2>
          <p className="text-muted-foreground leading-relaxed">
            A library on Bookary gets its own public page, a catalogue its members can search from
            their phones, a lending desk for requests, hand-overs, returns and reservations, and
            tools for adding books by scanning the ISBN. Librarians manage only their own library's
            books and loans. If your library would like to join, write to us from
            the <Link to="/contact" className="text-primary hover:underline">Contact page</Link>.
          </p>
        </section>

        <section className="space-y-3">
          <h2 className="text-xl font-semibold">Our aim</h2>
          <p className="text-muted-foreground leading-relaxed">
            We want local libraries to stay busy. A reader who can check from home that a book is on
            the shelf is far more likely to walk in and borrow it, and a library that can show what
            its members read has a stronger case for new books and support. Bookary exists to make
            both of those easier.
          </p>
        </section>
      </article>
    </AppLayout>
  );
}
