import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, keepPreviousData } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { fetchHomeData, fetchBooksPage, fetchGenreFacets, type BookSort, type SortDirection, slugify } from "@/lib/books";
import { BooksGrid, type ViewMode } from "@/components/BooksGrid";
import { BookCard } from "@/components/BookCard";
import { colorAt } from "@/lib/books";
import { SortBar } from "@/components/SortBar";
import { BookLoader, BookLoaderInline } from "@/components/BookLoader";
import { useLibrary } from "@/lib/library";
import { SuggestionWidget } from "@/components/SuggestionWidget";



import {
  Pagination, PaginationContent, PaginationItem, PaginationLink,
  PaginationPrevious, PaginationNext, PaginationEllipsis,
} from "@/components/ui/pagination";
import { ArrowRight, Library, PenLine, Languages as LangIcon, Flame, ChevronsLeft, ChevronsRight, Building2, Check, MapPin } from "lucide-react";
import { useMemo, useState, useEffect, useRef } from "react";
import { AdSlot, AD_SLOTS } from "@/components/AdSlot";
import { AdBanner } from "@/components/AdBanner";




export const Route = createFileRoute("/home")({
  ssr: true,
  head: () => ({
    meta: [
      { title: "Discover · Bookary" },
      { name: "description", content: "Discover and borrow thousands of Malayalam books from local libraries near you. Browse by genre, author, or language and join the reading community." },
      { property: "og:title", content: "Discover · Bookary" },
      { property: "og:description", content: "Discover and borrow thousands of Malayalam books from local libraries near you. Browse by genre, author, or language and join the reading community." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bookary.in/home" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Discover · Bookary" },
      { name: "twitter:description", content: "Discover and borrow thousands of Malayalam books from local libraries near you." },
    ],
    links: [
      { rel: "canonical", href: "https://bookary.in/home" },
    ],
  }),
  component: HomePage,
});

const HOME_LIMIT = 60;
const PAGE_SIZE = 30;

const ONBOARDING_KEY = "bookary.onboarding_done";

function HomePage() {
  const navigate = useNavigate();
  const { libraries, selected, selectedId, setSelectedId } = useLibrary();
  const [showPicker, setShowPicker] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [onboardingChecked, setOnboardingChecked] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const done = window.localStorage.getItem(ONBOARDING_KEY);
    if (!done && libraries.length >= 1) {
      setShowPicker(true);
    }
    setOnboardingChecked(true);
  }, [libraries.length]);

  const confirmLibrary = (id: string) => {
    setSelectedId(id);
    window.localStorage.setItem(ONBOARDING_KEY, "1");
    setShowPicker(false);
  };
  const filteredLibraries = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    if (!q) return libraries;
    return libraries.filter((l) =>
      [l.name, l.name_ml ?? "", l.location ?? ""].some((s) => s.toLowerCase().includes(q))
    );
  }, [libraries, pickerQuery]);



  const { data, isLoading, isError: homeError, refetch: refetchHome } = useQuery({
    queryKey: ["home-data", selectedId],
    queryFn: () => fetchHomeData(HOME_LIMIT, 5),
    staleTime: 24 * 60 * 60_000, // Home data is stable, cache for 24h
    gcTime: 24 * 60 * 60_000,
  });
  const popular = useMemo(() => (data?.popular ?? []).slice(0, 5), [data]);
  const writers = data?.writers ?? [];
  const languages = data?.languages ?? [];
  const { data: genreData, isLoading: genreLoading } = useQuery({
    queryKey: ["genre-facets", selectedId],
    queryFn: fetchGenreFacets,
    staleTime: 24 * 60 * 60_000,
    gcTime: 24 * 60 * 60_000,
  });
  const genres = genreData?.genres ?? [];
  // Never block on facet lengths: an empty or failed facet must not leave the
  // hero stuck on "Counting the shelves…".
  const statsReady = !isLoading && !genreLoading;

  const [sort, setSort] = useState<BookSort>("rating");
  const [direction, setDirection] = useState<SortDirection>("desc");
  const [view, setView] = useState<ViewMode>("tile");
  const [page, setPage] = useState(1);
  const allBooksRef = useRef<HTMLElement>(null);

  const goToPage = (nextPage: number) => {
    setPage(nextPage);
    window.requestAnimationFrame(() => {
      allBooksRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  // Server-paginated "All Published Books" — only fetches the current page.
  const { data: pageData, isLoading: pageLoading, isFetching: pageFetching } = useQuery({
    queryKey: ["books-page", { page, sort, direction, pageSize: PAGE_SIZE, libraryId: selectedId }],
    queryFn: () => fetchBooksPage({ page, pageSize: PAGE_SIZE, sort, direction }),
    staleTime: 30 * 60_000, // Catalog pages can stay fresh for 30m
    gcTime: 60 * 60_000,
    placeholderData: keepPreviousData,
  });
  // Books already featured under "Popular Must Read" are not repeated at the top of the full list.
  const shown = useMemo(() => {
    const list = pageData?.books ?? [];
    if (page !== 1 || popular.length === 0) return list;
    const featured = new Set(popular.map((b) => b.work_id ?? b.id));
    return list.filter((b) => !featured.has(b.work_id ?? b.id));
  }, [pageData, page, popular]);
  const totalAll = pageData?.total ?? data?.total ?? 0;
  const total = data?.total ?? totalAll;
  const pageCount = Math.max(1, Math.ceil(totalAll / PAGE_SIZE));
  // Clamp page if list shrinks.
  useEffect(() => { if (page > pageCount) setPage(1); }, [pageCount, page]);
  // Reset to page 1 whenever sort changes.
  useEffect(() => { setPage(1); }, [sort, direction]);

  const start = (page - 1) * PAGE_SIZE;

  // Build a compact page-number list with ellipses around the current page.
  const pageNumbers = useMemo(() => {
    const pages: (number | "…")[] = [];
    const add = (n: number) => { if (!pages.includes(n)) pages.push(n); };
    add(1);
    for (let n = page - 2; n <= page + 2; n++) {
      if (n > 1 && n < pageCount) add(n);
    }
    if (pageCount > 1) add(pageCount);
    const withGaps: (number | "…")[] = [];
    for (let i = 0; i < pages.length; i++) {
      const cur = pages[i] as number;
      const prev = pages[i - 1] as number | undefined;
      if (prev !== undefined && cur - prev > 1) withGaps.push("…");
      withGaps.push(cur);
    }
    return withGaps;
  }, [page, pageCount]);



  if (!onboardingChecked || isLoading) {
    return (
      <AppLayout>
        <div className="flex min-h-[60vh] flex-col items-center justify-center py-20">
          <BookLoader label={!onboardingChecked ? "Checking your library selection..." : "Opening the library..."} />
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      {showPicker && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4 backdrop-blur">
          <div className="glass-card w-full max-w-lg rounded-3xl p-7">
            <div className="mb-4 flex items-center gap-3">
              <div className="grid h-11 w-11 place-items-center rounded-2xl bg-gradient-to-br from-primary to-accent shadow-lg shadow-primary/30">
                <Building2 className="h-5 w-5 text-white" />
              </div>
              <div>
                <h2 className="text-xl font-bold">Welcome to Bookary</h2>
                <p className="text-xs text-muted-foreground">Pick your library to see its shelves. You can switch anytime from the top bar.</p>
              </div>
            </div>
            <input
              type="text"
              value={pickerQuery}
              onChange={(e) => setPickerQuery(e.target.value)}
              placeholder="Search libraries by name or location…"
              className="mb-3 w-full rounded-xl border border-border bg-background/50 px-4 py-2.5 text-sm outline-none focus:border-primary"
            />
            <div className="max-h-[50vh] space-y-2 overflow-y-auto pr-1">
              {filteredLibraries.length === 0 ? (
                <p className="rounded-xl border border-border bg-surface/40 px-4 py-6 text-center text-sm text-muted-foreground">No libraries match "{pickerQuery}".</p>
              ) : filteredLibraries.map((l) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => confirmLibrary(l.id)}
                  className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border px-4 py-3 text-left transition hover:border-primary/60 hover:bg-surface/60 ${
                    selectedId === l.id ? "border-primary/60 bg-primary/5" : "border-border bg-surface/30"
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="font-semibold">{l.name}</span>
                      {l.is_default && <span className="rounded-full bg-primary/15 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-primary">Default</span>}
                    </div>
                    {l.name_ml && <div className="font-mal text-sm text-accent">{l.name_ml}</div>}
                    {l.location && <div className="text-[11px] text-muted-foreground">{l.location}</div>}
                  </div>
                  {selectedId === l.id && <Check className="h-4 w-4 text-primary" />}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => { window.localStorage.setItem(ONBOARDING_KEY, "1"); setShowPicker(false); }}
              className="mt-4 w-full cursor-pointer rounded-lg border border-border py-2 text-xs text-muted-foreground hover:text-foreground"
            >
              Skip for now
            </button>
          </div>
        </div>
      )}


      {/* Hero — dynamic per selected library */}
      <section className="glass-card relative mb-8 overflow-hidden rounded-3xl p-6 md:p-10">
        <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-primary/30 blur-3xl" />
        <div className="absolute -bottom-24 -left-10 h-64 w-64 rounded-full bg-accent/20 blur-3xl" />
        <div className="relative max-w-2xl">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-[11px] uppercase tracking-wider text-white/80 backdrop-blur">
            {selected?.name ?? "Bookary"}
          </div>
          <h1 className="text-3xl font-bold leading-tight md:text-5xl">
            {selected?.name_ml ? (
              <>
                <span className="font-mal text-accent" lang="ml">{selected.name_ml}</span>
                <span className="block text-xl font-semibold text-foreground/80 mt-2 md:text-2xl">{selected.name}</span>
              </>
            ) : (
              <span>{selected?.name ?? "Bookary — Explore Malayalam Books & Local Libraries"}</span>
            )}
          </h1>
          <p className="mt-4 text-base text-foreground/80 md:text-lg">
            {selected?.location ? <span className="mr-2 inline-flex items-center gap-1.5 text-muted-foreground"><MapPin className="h-3.5 w-3.5" /> {selected.location} ·</span> : null}
            {homeError && !data ? (
              <span className="text-muted-foreground">
                Couldn't load shelf stats.{" "}
                <button type="button" onClick={() => refetchHome()} className="cursor-pointer font-semibold text-primary underline-offset-2 hover:underline">Retry</button>
              </span>
            ) : statsReady ? (
              <>
                <span suppressHydrationWarning>{total ? total.toLocaleString() : "..."} copies</span> · {genres.length} genres · {writers.length} writers.
              </>
            ) : (
              <BookLoaderInline label="Counting the shelves…" />
            )}
          </p>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link to="/search" className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:opacity-90">
              Browse the catalog <ArrowRight className="h-4 w-4" />
            </Link>
            {selected?.slug && (
              <Link to="/libraries/$slug" params={{ slug: selected.slug }} className="glow-pulse inline-flex cursor-pointer items-center gap-2 rounded-xl border border-primary/40 bg-primary/10 px-5 py-3 text-sm font-semibold text-primary hover:bg-primary/20">
                <Building2 className="h-4 w-4" /> Library profile
              </Link>
            )}
            <Link to="/genres" className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface/50 px-5 py-3 text-sm font-semibold hover:bg-surface">
              <Library className="h-4 w-4" /> Explore genres
            </Link>
            <Link to="/writers" className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface/50 px-5 py-3 text-sm font-semibold hover:bg-surface">
              <PenLine className="h-4 w-4" /> Explore writers
            </Link>
            <Link to="/languages" className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface/50 px-5 py-3 text-sm font-semibold hover:bg-surface">
              <LangIcon className="h-4 w-4" /> Explore languages
            </Link>
          </div>
        </div>
      </section>

      {/* Popular Must Read */}
      {popular.length > 0 && (
        <section className="mb-10">
          <div className="mb-4 flex items-end justify-between gap-3">
            <div>
              <div className="mb-1 flex items-center gap-2 text-xs uppercase tracking-wider text-amber-300">
                <Flame className="h-4 w-4" /> Most rented all-time
              </div>
              <h2 className="text-xl font-bold">Popular Must Read Books</h2>
            </div>
            <span className="hidden text-xs text-muted-foreground sm:inline">Currently available — out books rotate automatically</span>
          </div>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
            {popular.map((b, i) => (
              <BookCard key={b.id} book={b} coverColor={colorAt(i)} />
            ))}
          </div>
        </section>
      )}




      <AdBanner position="middle" />

      <AdSlot
        slot={AD_SLOTS.homeDisplay.slot}
      slotKey={AD_SLOTS.homeDisplay.key}
        className="mb-10 overflow-hidden rounded-2xl border border-border/60 bg-card/40"
      />

      {/* All Books */}
      <section ref={allBooksRef} className="scroll-mt-4">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="mb-1 flex items-center gap-2 text-xs uppercase tracking-wider text-muted-foreground">
              <Library className="h-4 w-4 text-primary" />
              The full collection
            </div>
            <h2 className="text-xl font-bold">All Published Books</h2>
          </div>
          <Link to="/search" className="cursor-pointer text-sm font-medium text-primary hover:underline">
            See all {total.toLocaleString()} ›
          </Link>
        </div>
        <SortBar
          count={shown.length}
          total={total}
          sort={sort}
          onSortChange={setSort}
          direction={direction}
          onDirectionChange={setDirection}
          view={view}
          onViewChange={setView}
        />
        {(isLoading || pageLoading) && shown.length === 0 ? (
          <>
            <BookLoader label="Opening the shelves…" />
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
              {Array.from({ length: 15 }).map((_, i) => (
                <div key={i} className="aspect-[2/3] animate-pulse rounded-xl bg-surface" />
              ))}
            </div>
          </>
        ) : (
          <div className={pageFetching ? "opacity-70 transition-opacity" : ""}>
            <BooksGrid books={shown} view={view} hideShelf middleAd={false} />
            {pageCount > 1 && (
              <div className="mt-8 flex flex-col items-center gap-2">
                <Pagination>
                  <PaginationContent className="flex-wrap justify-center">
                    <PaginationItem>
                      <PaginationLink
                        aria-label="Go to first page"
                        size="default"
                        className={`gap-1 px-2.5 ${page === 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}`}
                        onClick={() => page > 1 && goToPage(1)}
                      >
                        <ChevronsLeft className="h-4 w-4" />
                        <span className="hidden sm:inline">First</span>
                      </PaginationLink>
                    </PaginationItem>
                    <PaginationItem>
                      <PaginationPrevious
                        className={page === 1 ? "pointer-events-none opacity-50" : "cursor-pointer"}
                        onClick={() => page > 1 && goToPage(page - 1)}
                      />
                    </PaginationItem>
                    {pageNumbers.map((p, i) =>
                      p === "…" ? (
                        <PaginationItem key={`e-${i}`}><PaginationEllipsis /></PaginationItem>
                      ) : (
                        <PaginationItem key={p}>
                          <PaginationLink
                            isActive={p === page}
                            className="cursor-pointer"
                            onClick={() => goToPage(p)}
                          >
                            {p}
                          </PaginationLink>
                        </PaginationItem>
                      ),
                    )}
                    <PaginationItem>
                      <PaginationNext
                        className={page === pageCount ? "pointer-events-none opacity-50" : "cursor-pointer"}
                        onClick={() => page < pageCount && goToPage(page + 1)}
                      />
                    </PaginationItem>
                    <PaginationItem>
                      <PaginationLink
                        aria-label="Go to last page"
                        size="default"
                        className={`gap-1 px-2.5 ${page === pageCount ? "pointer-events-none opacity-50" : "cursor-pointer"}`}
                        onClick={() => page < pageCount && goToPage(pageCount)}
                      >
                        <span className="hidden sm:inline">Last</span>
                        <ChevronsRight className="h-4 w-4" />
                      </PaginationLink>
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
                <p className="text-xs text-muted-foreground">
                  Page {page} of {pageCount} · Showing {start + 1}–{Math.min(start + PAGE_SIZE, totalAll)} of {totalAll.toLocaleString()}
                </p>
              </div>
            )}
          </div>
        )}

      </section>
      <footer className="mx-auto max-w-6xl px-4 pb-8 pt-4 text-center text-xs text-muted-foreground">
        <Link to="/about" className="hover:text-foreground hover:underline">About Us</Link>
        <span className="mx-2">·</span>
        <Link to="/contact" className="hover:text-foreground hover:underline">Contact</Link>
        <span className="mx-2">·</span>
        <Link to="/privacy" className="hover:text-foreground hover:underline">Privacy Policy</Link>
        <span className="mx-2">·</span>
        <Link to="/terms" className="hover:text-foreground hover:underline">Terms & Conditions</Link>
      </footer>
      <SuggestionWidget />
    </AppLayout>
  );
}


