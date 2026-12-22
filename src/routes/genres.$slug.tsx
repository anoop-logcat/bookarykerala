import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useLibrary } from "@/lib/library";
import { AppLayout } from "@/components/AppLayout";
import { fetchBooks, genreEnglish, genreMalayalam, sortBooks, unslug, type BookSort } from "@/lib/books";
import { BooksGrid, type ViewMode } from "@/components/BooksGrid";
import { SortBar } from "@/components/SortBar";
import { BookLoader } from "@/components/BookLoader";
import { ArrowLeft, Library, BookOpen } from "lucide-react";
import { useMemo, useState } from "react";

export const Route = createFileRoute("/genres/$slug")({
  ssr: true,
  head: ({ params }) => {
    const genre = params.slug.split("-").map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(" ");
    return {
      meta: [
        { title: `${genre} Malayalam Books · Bookary` },
        { name: "description", content: `Browse the best Malayalam ${genre} books. Find top-rated titles and borrow them from your local library.` },
        { property: "og:title", content: `${genre} Malayalam Books · Bookary` },
        { property: "og:description", content: `Explore the collection of ${genre} books available for rental.` },
        { property: "og:type", content: "website" },
        { property: "og:url", content: `https://bookary.in/genres/${params.slug}` },
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: `${genre} Malayalam Books · Bookary` },
        { name: "twitter:description", content: `Explore the collection of ${genre} books available for rental.` },
      ],
      links: [
        { rel: "canonical", href: `https://bookary.in/genres/${params.slug}` },
      ],
    };
  },
  component: GenrePage,
});

function GenrePage() {
  const { slug } = Route.useParams();
  const target = unslug(slug);
  const { selectedId } = useLibrary();
  const { data: books = [], isPending, isFetching } = useQuery({ queryKey: ["books", selectedId], queryFn: fetchBooks, enabled: Boolean(selectedId), staleTime: 30 * 60_000 });
  const isLoading = (!selectedId || isPending) && books.length === 0;
  const [sort, setSort] = useState<BookSort>("newest");
  const [view, setView] = useState<ViewMode>("tile");

  const inGenre = useMemo(
    () => books.filter((b) => b.genre.toLowerCase() === target.toLowerCase() || genreEnglish(b).toLowerCase() === target.toLowerCase()),
    [books, target],
  );
  const sorted = useMemo(() => sortBooks(inGenre, sort), [inGenre, sort]);
  const mlName = inGenre[0] ? genreMalayalam(inGenre[0]) : null;
  const enName = inGenre[0] ? genreEnglish(inGenre[0]) : genreEnglish(target);
  const authors = [...new Set(inGenre.map((b) => b.author))];
  const avgRating = inGenre.length ? inGenre.reduce((s, b) => s + Number(b.rating), 0) / inGenre.length : 0;

  return (
    <AppLayout>
      <Link to="/genres" className="mb-4 inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> All genres
      </Link>

      <div className="glass-card mb-6 grid gap-5 rounded-3xl p-6 md:grid-cols-[120px_1fr]">
        <div className="grid h-28 w-28 place-items-center rounded-2xl bg-gradient-to-br from-primary to-accent">
          <Library className="h-12 w-12 text-white" />
        </div>
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
            <Library className="h-3.5 w-3.5 text-primary" /> Genre
          </div>
          <h1 className="text-3xl font-bold capitalize">{enName}</h1>
          {mlName && <p className="font-mal mt-1 text-xl text-accent">{mlName}</p>}
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-xs text-primary">
              <BookOpen className="h-3 w-3" /> {inGenre.length.toLocaleString()} title{inGenre.length !== 1 && "s"}
            </span>
            <span className="rounded-full bg-surface px-3 py-1 text-xs text-muted-foreground">{authors.length} author{authors.length !== 1 && "s"}</span>
            {avgRating > 0 && <span className="rounded-full bg-amber-500/10 px-3 py-1 text-xs text-amber-300">★ {avgRating.toFixed(1)} avg rating</span>}
          </div>
        </div>
      </div>

      <SortBar count={inGenre.length} sort={sort} onSortChange={setSort} view={view} onViewChange={setView} />
      {!isLoading && isFetching && <BookLoader label={`Syncing ${enName} books…`} className="py-4" />}
      {isLoading ? (
        <>
          <BookLoader label={`Opening ${enName} shelf…`} />
          <div className="mt-2 grid grid-cols-2 gap-4 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
            {Array.from({ length: 10 }).map((_, i) => (
              <div key={i} className="animate-pulse">
                <div className="aspect-[2/3] w-full rounded-xl bg-surface-elevated/60" />
                <div className="mt-2 h-3 w-3/4 rounded bg-surface-elevated/60" />
                <div className="mt-1.5 h-3 w-1/2 rounded bg-surface-elevated/40" />
              </div>
            ))}
          </div>
        </>
      ) : (
        <BooksGrid books={sorted} view={view} />
      )}
    </AppLayout>
  );
}
