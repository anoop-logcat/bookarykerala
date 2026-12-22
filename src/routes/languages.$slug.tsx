import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useLibrary } from "@/lib/library";
import { AppLayout } from "@/components/AppLayout";
import { fetchBooks, sortBooks, unslug, slugify, type BookSort } from "@/lib/books";
import { BooksGrid, type ViewMode } from "@/components/BooksGrid";
import { SortBar } from "@/components/SortBar";
import { BookLoader } from "@/components/BookLoader";
import { ArrowLeft, Languages as LangIcon, BookOpen, Library, PenLine } from "lucide-react";
import { useDeferredValue, useEffect, useMemo, useState } from "react";

export const Route = createFileRoute("/languages/$slug")({
  ssr: true,
  head: ({ params }) => {
    const lang = params.slug.charAt(0).toUpperCase() + params.slug.slice(1);
    return {
      meta: [
        { title: `${lang} Language Books · Bookary` },
        { name: "description", content: `Browse Malayalam and ${lang} titles. Find books in ${lang} and borrow them from your local reading library.` },
        { property: "og:title", content: `${lang} Language Books · Bookary` },
        { property: "og:description", content: `Explore our collection of ${lang} books.` },
        { property: "og:type", content: "website" },
        { name: "twitter:card", content: "summary_large_image" },
      ],
      links: [
        { rel: "canonical", href: `https://bookary.in/languages/${params.slug}` },
      ],
    };
  },
  component: LanguagePage,
});

function LanguagePage() {
  const { slug } = Route.useParams();
  const target = unslug(slug);
  const { selectedId } = useLibrary();
  const { data: books = [], isPending, isFetching } = useQuery({ queryKey: ["books", selectedId], queryFn: fetchBooks, staleTime: 30 * 60_000, enabled: Boolean(selectedId) });
  const isLoading = (!selectedId || isPending) && books.length === 0;
  const [sort, setSort] = useState<BookSort>("newest");
  const [view, setView] = useState<ViewMode>("tile");
  const [filterBusy, setFilterBusy] = useState(false);
  const deferredBooks = useDeferredValue(books);
  const deferredSort = useDeferredValue(sort);
  const isDeferring = deferredBooks !== books || deferredSort !== sort;

  useEffect(() => {
    if (isLoading) return;
    setFilterBusy(true);
    const id = window.setTimeout(() => setFilterBusy(false), 350);
    return () => window.clearTimeout(id);
  }, [sort, isLoading]);

  const inLang = useMemo(
    () => deferredBooks.filter((b) => (b.language ?? "").toLowerCase() === target.toLowerCase()),
    [deferredBooks, target],
  );
  const sorted = useMemo(() => sortBooks(inLang, deferredSort), [inLang, deferredSort]);
  const authors = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of inLang) m.set(b.author, (m.get(b.author) ?? 0) + 1);
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [inLang]);
  const showInlineLoader = !isLoading && (isFetching || isDeferring || filterBusy);
  const genres = useMemo(() => {
    const m = new Map<string, number>();
    for (const b of inLang) m.set(b.genre, (m.get(b.genre) ?? 0) + 1);
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [inLang]);

  return (
    <AppLayout>
      <Link to="/languages" className="mb-4 inline-flex cursor-pointer items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" /> All languages
      </Link>

      <div className="glass-card mb-6 grid gap-5 rounded-3xl p-6 md:grid-cols-[120px_1fr]">
        <div className="grid h-28 w-28 place-items-center rounded-2xl bg-gradient-to-br from-accent to-primary">
          <LangIcon className="h-12 w-12 text-white" />
        </div>
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
            <LangIcon className="h-3.5 w-3.5 text-accent" /> Language
          </div>
          <h1 className="text-3xl font-bold capitalize">{target}</h1>
          <div className="mt-4 flex flex-wrap gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-xs text-primary">
              <BookOpen className="h-3 w-3" /> {inLang.length.toLocaleString()} title{inLang.length !== 1 && "s"}
            </span>
            <span className="rounded-full bg-surface px-3 py-1 text-xs text-muted-foreground">{authors.length} author{authors.length !== 1 && "s"}</span>
          </div>
        </div>
      </div>

      {genres.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Library className="h-3.5 w-3.5 text-primary" /> Genres in {target} ({genres.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            {genres.slice(0, 24).map(([g, n]) => (
              <Link key={g} to="/genres/$slug" params={{ slug: slugify(g) }} className="cursor-pointer rounded-full border border-border bg-surface/60 px-3 py-1.5 text-xs hover:border-primary/60 hover:text-primary">
                {g} <span className="text-muted-foreground">· {n}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      {authors.length > 0 && (
        <section className="mb-6">
          <h2 className="mb-2 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <PenLine className="h-3.5 w-3.5 text-accent" /> Writers in {target} ({authors.length})
          </h2>
          <div className="flex flex-wrap gap-2">
            {authors.slice(0, 30).map(([a, n]) => (
              <Link key={a} to="/writers/$slug" params={{ slug: slugify(a) }} className="cursor-pointer rounded-full border border-border bg-surface/60 px-3 py-1.5 text-xs hover:border-accent/60 hover:text-accent">
                {a} <span className="text-muted-foreground">· {n}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <SortBar count={inLang.length} sort={sort} onSortChange={setSort} view={view} onViewChange={setView} />
      {showInlineLoader && <BookLoader label={isDeferring ? `Arranging ${target} books…` : "Syncing latest shelf…"} className="py-4" />}
      {isLoading ? (
        <>
          <BookLoader label={`Opening ${target} shelf…`} />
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
