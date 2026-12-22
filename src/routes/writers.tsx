import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useLibrary } from "@/lib/library";
import { AppLayout } from "@/components/AppLayout";
import { colorAt, fetchHomeData, slugify } from "@/lib/books";
import { useState, useMemo, useDeferredValue, useEffect } from "react";
import { Search as SearchIcon, Feather, ArrowDownUp } from "lucide-react";
import { BookLoader, BookLoaderInline } from "@/components/BookLoader";

type WriterSort = "popular" | "az";

export const Route = createFileRoute("/writers")({
  ssr: true,
  head: () => ({
    meta: [
      { title: "Writers · Bookary" },
      { name: "description", content: "Discover famous Malayalam authors and their works. Explore books by writers in your local libraries." },
      { property: "og:title", content: "Malayalam Writers & Authors · Bookary" },
      { property: "og:description", content: "Discover famous Malayalam authors and their works. Explore books by writers in your local libraries." },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <Outlet />,
});

const CSVG_KEYWORDS = ["csvg", "cherukad smaraka", "ചെറുകാട്"];

function isCsvg(name: string, ml: string | null): boolean {
  const hay = `${name} ${ml ?? ""}`.toLowerCase();
  return CSVG_KEYWORDS.some((k) => hay.includes(k));
}

export function WritersPage() {
  const { selectedId } = useLibrary();
  const { data, isPending, isFetching } = useQuery({
    queryKey: ["home-data", selectedId],
    queryFn: () => fetchHomeData(),
    staleTime: 30 * 60_000,
    enabled: Boolean(selectedId),
  });
  const writerData = useMemo(() => (data?.writers ?? []).filter(w => w.count > 0), [data?.writers]);
  const isLoading = (!selectedId || isPending) && writerData.length === 0;
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<WriterSort>("popular");
  const [filterBusy, setFilterBusy] = useState(false);
  // Defer the heavy list so typing/sorting doesn't block paint — the loader
  // stays visible until the deferred computation catches up.
  const deferredWriters = useDeferredValue(writerData);
  const deferredQ = useDeferredValue(q);
  const isDeferring = deferredWriters !== writerData || deferredQ !== q;

  useEffect(() => {
    if (isLoading) return;
    setFilterBusy(true);
    const id = window.setTimeout(() => setFilterBusy(false), 350);
    return () => window.clearTimeout(id);
  }, [q, sort, isLoading]);

  const authors = useMemo(
    () => deferredWriters.map((w) => [w.key, { count: w.count, ml: w.ml ?? null }] as const),
    [deferredWriters],
  );

  const sorted = useMemo(() => {
    const arr = [...authors];
    if (sort === "az") {
      arr.sort((a, b) => a[0].localeCompare(b[0]));
    } else {
      arr.sort((a, b) => b[1].count - a[1].count || a[0].localeCompare(b[0]));
    }
    return arr.sort((a, b) => Number(isCsvg(a[0], a[1].ml)) - Number(isCsvg(b[0], b[1].ml)));
  }, [authors, sort]);

  const filtered = useMemo(() => {
    const needle = deferredQ.trim().toLowerCase();
    if (!needle) return sorted;
    return sorted.filter(([a, info]) => a.toLowerCase().includes(needle) || (info.ml ?? "").toLowerCase().includes(needle));
  }, [sorted, deferredQ]);

  // Progressive rendering — paint first batch fast, then reveal the rest so
  // heavy grids never freeze the tab.
  const [visible, setVisible] = useState(60);
  useEffect(() => { setVisible(60); }, [deferredQ, sort]);
  useEffect(() => {
    if (visible >= filtered.length) return;
    const id = window.setTimeout(() => setVisible((v) => Math.min(v + 120, filtered.length)), 60);
    return () => window.clearTimeout(id);
  }, [visible, filtered.length]);
  const visibleList = filtered.slice(0, visible);
  const showBlockingLoader = isLoading;
  const showInlineLoader = !isLoading && (isFetching || isDeferring || filterBusy);
  const showBookLoader = showBlockingLoader || showInlineLoader;

  return (
    <AppLayout>
      <h1 className="mb-1 text-2xl font-bold">Famous Writers</h1>
      <p className="mb-5 text-sm text-muted-foreground">
        {isLoading ? <BookLoaderInline label="Loading writers…" /> : `${writerData.length} authors · ${(data?.total ?? 0).toLocaleString()} titles`}
      </p>

      {/* Search + sort row — sort sits to the right of the search box. */}
      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="glass-card flex flex-1 items-center gap-3 rounded-2xl px-4 py-3">
          <SearchIcon className="h-5 w-5 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a writer (English or Malayalam)…"
            className="w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface/60 px-3 py-2.5 text-sm">
          <ArrowDownUp className="h-3.5 w-3.5 text-muted-foreground" />
          <select aria-label="Sort writers by" value={sort} onChange={(e) => setSort(e.target.value as WriterSort)} className="cursor-pointer bg-transparent text-sm outline-none">
            <option value="popular" className="bg-background">Most titles</option>
            <option value="az" className="bg-background">Name A–Z</option>
          </select>
        </label>
      </div>

      {showBookLoader && (
        <BookLoader
          label={showBlockingLoader ? "Gathering writers…" : isDeferring ? "Updating writers…" : "Syncing latest shelf…"}
          className="py-4"
        />
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {showBlockingLoader
          ? Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="aspect-[4/3] animate-pulse rounded-xl bg-surface-elevated/60" />
            ))
          : visibleList.map(([author, info], i) => (
              <Link
                key={author}
                to="/writers/$slug"
                params={{ slug: slugify(author) }}
                preload={false}
                className={`cover cover-${colorAt(i)} aspect-[4/3] flex flex-col items-center justify-center text-center gap-2 !p-4 cursor-pointer transition-transform hover:scale-[1.02]`}
                style={{ contentVisibility: "auto", containIntrinsicSize: "180px" } as React.CSSProperties}
              >
                <Feather className="h-5 w-5 text-white/70" />
                <div>
                  <div className="text-base font-bold leading-tight line-clamp-2">{author}</div>
                  {info.ml && <div className="font-mal text-sm text-white/85 line-clamp-1">{info.ml}</div>}
                  <div className="mt-2 text-xs text-white/75">{info.count} title{info.count !== 1 && "s"}</div>
                </div>
              </Link>
            ))}
      </div>
      {visible < filtered.length && !showBlockingLoader && (
        <div className="mt-6 flex justify-center"><BookLoader label={`Loading ${filtered.length - visible} more…`} /></div>
      )}
      {!showBlockingLoader && filtered.length === 0 && <p className="mt-8 text-center text-sm text-muted-foreground">No writers match "{q}".</p>}
    </AppLayout>
  );
}
