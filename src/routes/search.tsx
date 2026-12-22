import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useLibrary } from "@/lib/library";
import { AppLayout } from "@/components/AppLayout";
import {
  displayRating, fetchBooks, sortBooks, stockState, type BookSort, type SortDirection,
} from "@/lib/books";
import { BooksGrid, type ViewMode } from "@/components/BooksGrid";
import { SortBar } from "@/components/SortBar";
import { BookLoader } from "@/components/BookLoader";
import { Search as SearchIcon, Lightbulb } from "lucide-react";
import { useState, useMemo, useEffect, useRef } from "react";
import { z } from "zod";
import { useSession } from "@/lib/auth";
import { useSuggestBook } from "@/lib/userdata";
import { toast } from "sonner";
import { CoverThumb } from "@/components/BookCover";
import { bookParam } from "@/lib/book-url";

const searchSchema = z.object({ q: z.string().optional() });

export const Route = createFileRoute("/search")({
  ssr: true,
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Search the catalog · Bookary" },
      { name: "description", content: "Search thousands of Malayalam books across local libraries. Find titles by author, genre, or shelf code." },
      { property: "og:title", content: "Search the Malayalam Book Catalog · Bookary" },
      { property: "og:description", content: "Search thousands of Malayalam books across local libraries." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bookary.in/search" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Search the catalog · Bookary" },
      { name: "twitter:description", content: "Search thousands of Malayalam books across local libraries." },
    ],
    links: [
      { rel: "canonical", href: "https://bookary.in/search" },
    ],
  }),
  component: SearchPage,
});

const PAGE_SIZE = 40;

function SearchPage() {
  const { q: initialQ } = Route.useSearch();
  const [q, setQ] = useState(initialQ ?? "");
  const [debouncedQ, setDebouncedQ] = useState(initialQ ?? "");
  const [visible, setVisible] = useState(PAGE_SIZE);
  const [sort, setSort] = useState<BookSort>("rating");
  const [direction, setDirection] = useState<SortDirection>("desc");
  const [view, setView] = useState<ViewMode>("tile");
  const [showDropdown, setShowDropdown] = useState(false);
  const { selectedId, libraries } = useLibrary();
  const navigate = useNavigate();
  const { data: books = [], isPending, isFetching } = useQuery({ queryKey: ["books", selectedId], queryFn: fetchBooks, staleTime: 30 * 60_000 });
  const isLoading = (!selectedId || isPending) && books.length === 0;
  const { user } = useSession();
  const suggest = useSuggestBook();
  const [suggestAuthor, setSuggestAuthor] = useState("");
  const [suggestPublisher, setSuggestPublisher] = useState("");
  const [suggestNote, setSuggestNote] = useState("");
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  const totalCopies = useMemo(
    () => (books as any[]).reduce((sum, b) => sum + Math.max(1, Number((b as any).copies_total ?? 1)), 0),
    [books],
  );

  const trimmed = debouncedQ.trim();
  const liveTrimmed = q.trim();

  // Debounce filtering so each keystroke isn't a 4,650-book scan.
  useEffect(() => {
    const t = setTimeout(() => setDebouncedQ(q), 120);
    return () => clearTimeout(t);
  }, [q]);

  // Pre-normalize every book once. Subsequent searches reuse these strings.
  const indexed = useMemo(
    () =>
      books.map((b) => {
        const copyRacks = Array.isArray((b as any).copy_racks) ? (b as any).copy_racks as Array<{ id?: string; shelf_code?: string | null; availability?: string | null }> : [];
        const shelfCodes = Array.from(new Set([
          b.shelf_code,
          ...(Array.isArray((b as any).copy_shelf_codes) ? (b as any).copy_shelf_codes : []),
          ...copyRacks.map((r) => r.shelf_code),
        ].filter(Boolean).map((s) => String(s))));
        return {
          book: b,
          title: `${b.title ?? ""} ${b.title_ml ?? ""}`.toLowerCase(),
          author: `${b.author ?? ""} ${b.author_ml ?? ""} ${b.original_author ?? ""}`.toLowerCase(),
          shelf: shelfCodes.join(" ").toLowerCase(),
          shelfCodes,
          copyRacks,
          other: `${b.genre ?? ""} ${b.genre_ml ?? ""} ${b.publisher ?? ""}`.toLowerCase(),
        };
      }),
    [books],
  );

  const indexedById = useMemo(() => new Map(indexed.map((row) => [row.book.id, row])), [indexed]);

  type Ranked = { book: typeof books[number]; score: number; bucket: 0 | 1 | 2 };
  const rankIn = (hay: string, n: string): number => {
    if (!hay) return -1;
    if (hay.startsWith(n)) return 0;
    const wordStart = hay.indexOf(" " + n);
    if (wordStart >= 0) return 1;
    if (hay.includes(n)) return 2;
    return -1;
  };
  const decorateMatchedCopy = (row: typeof indexed[number], shelfCode?: string | null, copyId?: string | null) => {
    if (!shelfCode) return row.book;
    return { ...row.book, matched_shelf_code: shelfCode, matched_copy_id: copyId ?? row.book.id };
  };

  // Global rule: any-field STARTS-WITH beats any-field CONTAINS.
  // Priority within starts-with: shelf-exact > shelf-prefix > title-prefix > author-prefix > other-prefix.
  // Word-boundary matches are a middle tier. Substring matches come last.
  const scoreIndexed = (row: typeof indexed[number], n: string): { score: number; bucket: 0 | 1 | 2; matchedShelf?: string | null; matchedCopyId?: string | null } | null => {
    // Shelf: exact/prefix rank highest.
    if (row.shelfCodes.length) {
      const racks = row.copyRacks.length
        ? row.copyRacks
        : row.shelfCodes.map((s) => ({ id: row.book.id, shelf_code: s, availability: row.book.availability }));
      const byAvailability = [...racks].sort((a, b) => Number((b.availability ?? "available") === "available") - Number((a.availability ?? "available") === "available"));
      for (const r of byAvailability) {
        const code = String(r.shelf_code ?? "").toLowerCase();
        if (code === n) return { score: -3, bucket: 2, matchedShelf: r.shelf_code ?? null, matchedCopyId: r.id ?? row.book.id };
      }
      for (const r of byAvailability) {
        const code = String(r.shelf_code ?? "").toLowerCase();
        if (code.startsWith(n)) return { score: -2, bucket: 2, matchedShelf: r.shelf_code ?? null, matchedCopyId: r.id ?? row.book.id };
      }
    }
    // Prefix tier (all fields grouped together, ahead of any "contains")
    const tRank = rankIn(row.title, n);
    const aRank = rankIn(row.author, n);
    const oRank = rankIn(row.other, n);
    if (tRank === 0) return { score: 0, bucket: 0 };
    if (aRank === 0) return { score: 1, bucket: 1 };
    if (oRank === 0) return { score: 2, bucket: 2 };
    // Word-boundary tier
    if (tRank === 1) return { score: 10, bucket: 0 };
    if (aRank === 1) return { score: 11, bucket: 1 };
    if (oRank === 1) return { score: 12, bucket: 2 };
    // Substring tier
    if (tRank === 2) return { score: 20, bucket: 0 };
    if (aRank === 2) return { score: 21, bucket: 1 };
    if (row.shelf.includes(n)) {
      const r = row.copyRacks.find((copy) => String(copy.shelf_code ?? "").toLowerCase().includes(n));
      const code = r?.shelf_code ?? row.shelfCodes.find((s) => s.toLowerCase().includes(n)) ?? null;
      return { score: 22, bucket: 2, matchedShelf: code, matchedCopyId: r?.id ?? row.book.id };
    }
    if (oRank === 2) return { score: 23, bucket: 2 };
    return null;
  };




  // Lookup used by the dropdown's grouped rendering — cheap because it uses the same index.
  const bucketFor = (b: typeof books[number], n: string): 0 | 1 | 2 | null => {
    const row = indexedById.get(b.id);
    if (!row) return null;
    return scoreIndexed(row, n)?.bucket ?? null;
  };

  const alphaTitle = (a: typeof books[number], b: typeof books[number]) =>
    (a.title || "").localeCompare(b.title || "", undefined, { sensitivity: "base" });

  const liveSuggestions = useMemo(() => {
    const n = liveTrimmed.toLowerCase();
    if (!n || n.length < 2) return [];
    const ranked: Ranked[] = [];
    for (const row of indexed) {
      const m = scoreIndexed(row, n);
      if (m) ranked.push({ book: decorateMatchedCopy(row, m.matchedShelf, m.matchedCopyId), score: m.score, bucket: m.bucket });
      if (ranked.length > 50) break;
    }
    ranked.sort((x, y) => x.score - y.score || alphaTitle(x.book, y.book));
    return ranked.slice(0, 10).map((r) => r.book);
  }, [indexed, liveTrimmed]);

  const filtered = useMemo(() => {
    if (!trimmed) return sortBooks(books, sort, direction);
    const n = trimmed.toLowerCase();
    const ranked: Ranked[] = [];
    for (const row of indexed) {
      const m = scoreIndexed(row, n);
      if (m) ranked.push({ book: decorateMatchedCopy(row, m.matchedShelf, m.matchedCopyId), score: m.score, bucket: m.bucket });
    }
    // On-the-shelf books rank above lent-out ones, and out-of-stock books come
    // last, even when the query score is a better textual match on an out copy.
    const outFlag = (b: typeof books[number]): 0 | 1 | 2 => {
      const state = stockState(b);
      return state === "in" ? 0 : state === "rented" ? 1 : 2;
    };
    ranked.sort((x, y) => outFlag(x.book) - outFlag(y.book) || x.score - y.score || displayRating(y.book) - displayRating(x.book) || alphaTitle(x.book, y.book));
    return ranked.map((r) => r.book);
  }, [books, indexed, trimmed, sort, direction]);



  useEffect(() => { setVisible(PAGE_SIZE); }, [q, sort, direction]);

  const pageItems = filtered.slice(0, visible);
  const hasMore = visible < filtered.length;

  useEffect(() => {
    if (!hasMore) return;
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) {
        setVisible((v) => v + PAGE_SIZE);
      }
    }, { rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, filtered.length]);

  const submitSuggestion = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trimmed) return;
    if (!user) return toast.error("Sign in to suggest a book");
    suggest.mutate(
      { title: trimmed, author: suggestAuthor, note: suggestNote, publisher: suggestPublisher },
      { onSuccess: () => { setSuggestAuthor(""); setSuggestPublisher(""); setSuggestNote(""); } },
    );
  };


  return (
    <AppLayout>
      <h1 className="mb-1 text-2xl font-bold">Search the catalog</h1>
      <p className="mb-5 text-sm text-muted-foreground">
        {isLoading
          ? "Loading catalog…"
          : `${totalCopies.toLocaleString()} copies across ${books.length.toLocaleString()} unique titles — search by title, author, genre, or shelf code.`}
      </p>
      <div className="relative mb-4">
        <div className="glass-card flex items-center gap-3 rounded-2xl px-4 py-3">
          <SearchIcon className="h-5 w-5 text-muted-foreground" />
          <input
            autoFocus
            aria-label="Search the catalog"
            value={q}
            onChange={(e) => { setQ(e.target.value); setShowDropdown(true); }}
            onFocus={() => setShowDropdown(true)}
            onBlur={() => setTimeout(() => setShowDropdown(false), 150)}
            placeholder="Try 'Basheer', 'നോവൽ', 'Aadujeevitham', or a shelf number…"
            className="w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
          {q && <button onClick={() => setQ("")} className="cursor-pointer text-xs text-muted-foreground hover:text-foreground">Clear</button>}
        </div>

        {/* Live autocomplete dropdown — grouped: Books → Authors → Other */}
        {showDropdown && liveSuggestions.length > 0 && (() => {
          const n = liveTrimmed.toLowerCase();
          const titleHits = liveSuggestions.filter((b) => bucketFor(b, n) === 0);
          const authorHits = liveSuggestions.filter((b) => bucketFor(b, n) === 1);
          const otherHits = liveSuggestions.filter((b) => bucketFor(b, n) === 2);
          const Group = ({ label, items }: { label: string; items: typeof liveSuggestions }) =>
            items.length === 0 ? null : (
              <div>
                <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.15em] text-muted-foreground">{label}</div>
                <ul>
                  {items.map((b) => (
                    <li key={b.id}>
                      <button
                        type="button"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          setShowDropdown(false);
                          const target = (b as any).matched_copy_id ?? b.id;
                          navigate({ to: "/books/$id", params: { id: bookParam({ id: target, title: b.title, library_id: b.library_id ?? null }, libraries) } });
                        }}
                        className="flex w-full cursor-pointer items-center gap-3 px-3 py-2 text-left hover:bg-surface-elevated"
                      >
                        <CoverThumb book={b} className="h-11 w-8">
                          <div className="grid h-11 w-8 shrink-0 place-items-center rounded bg-gradient-to-br from-primary/30 to-accent/20 text-[10px] font-bold text-primary">
                            {(b as any).matched_shelf_code ?? b.shelf_code ?? "—"}
                          </div>
                        </CoverThumb>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-medium">{b.title}</div>
                          <div className="truncate text-xs text-muted-foreground">{b.author}{b.genre ? ` · ${b.genre}` : ""}{b.cover_url && ((b as any).matched_shelf_code ?? b.shelf_code) ? ` · #${(b as any).matched_shelf_code ?? b.shelf_code}` : ""}</div>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          return (
            <div className="absolute left-0 right-0 top-full z-40 mt-1 rounded-2xl border border-border bg-popover shadow-2xl">
              <Group label="Books" items={titleHits} />
              {titleHits.length > 0 && (authorHits.length > 0 || otherHits.length > 0) && <div className="border-t border-border/40" />}
              <Group label="Authors" items={authorHits} />
              {authorHits.length > 0 && otherHits.length > 0 && <div className="border-t border-border/40" />}
              <Group label="Other" items={otherHits} />
            </div>
          );
        })()}

      </div>


      <SortBar
        count={filtered.length}
        total={books.length}
        sort={sort}
        onSortChange={setSort}
        direction={direction}
        onDirectionChange={setDirection}
        view={view}
        onViewChange={setView}
        unit="title"
      />

      {!isLoading && isFetching && <BookLoader label="Syncing latest catalogue…" className="py-4" />}
      {isLoading ? (
        <>
          <BookLoader label="Fetching the catalogue…" />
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
      ) : filtered.length === 0 ? (
        <div className="glass-card mt-6 rounded-2xl p-6">
          <div className="mb-3 flex items-start gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-full bg-amber-500/15 text-amber-300">
              <Lightbulb className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-semibold">No matches for "{trimmed}"</h3>
              <p className="text-sm text-muted-foreground">Don't see what you're looking for? Suggest it to the library — we'll consider adding it to the next batch.</p>
            </div>
          </div>
          <form onSubmit={submitSuggestion} className="grid gap-3 sm:grid-cols-2">
            <input
              value={trimmed}
              readOnly
              className="rounded-xl border border-border bg-background/60 px-4 py-2.5 text-sm text-muted-foreground"
            />
            <input
              value={suggestAuthor}
              onChange={(e) => setSuggestAuthor(e.target.value)}
              placeholder="Author (optional)"
              className="rounded-xl border border-border bg-background/50 px-4 py-2.5 text-sm outline-none focus:border-primary"
            />
            <input
              value={suggestPublisher}
              onChange={(e) => setSuggestPublisher(e.target.value)}
              placeholder="Publisher (optional)"
              className="rounded-xl border border-border bg-background/50 px-4 py-2.5 text-sm outline-none focus:border-primary sm:col-span-2"
            />
            <textarea
              value={suggestNote}
              onChange={(e) => setSuggestNote(e.target.value)}
              placeholder="Why should we add it? (optional)"
              rows={2}
              className="rounded-xl border border-border bg-background/50 px-4 py-2.5 text-sm outline-none focus:border-primary sm:col-span-2"
            />
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={!trimmed || suggest.isPending}
                className="cursor-pointer rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {suggest.isPending ? "Sending…" : "Suggest this book to the library"}
              </button>
            </div>
          </form>
        </div>
      ) : (
        <BooksGrid books={pageItems} view={view} />
      )}

      {filtered.length > 0 && (
        <>
          <div ref={sentinelRef} className="h-10" />
          <p className="mt-2 text-center text-xs text-muted-foreground">
            {hasMore
              ? `Showing ${pageItems.length} of ${filtered.length.toLocaleString()} — scroll for more`
              : `All ${filtered.length.toLocaleString()} results shown`}
          </p>
        </>
      )}
    </AppLayout>
  );
}
