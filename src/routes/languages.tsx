import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useLibrary } from "@/lib/library";
import { AppLayout } from "@/components/AppLayout";
import { colorAt, fetchHomeData, slugify } from "@/lib/books";
import { useMemo, useState, useDeferredValue, useEffect, useLayoutEffect } from "react";
import { Languages as LangIcon, Search as SearchIcon, ArrowDownUp } from "lucide-react";
import { BookLoader } from "@/components/BookLoader";

type Sort = "popular" | "az";

export const Route = createFileRoute("/languages")({
  ssr: true,
  head: () => ({
    meta: [
      { title: "Languages · Bookary" },
      { name: "description", content: "Browse books by language — Malayalam, English, Hindi and more. Find multi-lingual titles in local libraries." },
      { property: "og:title", content: "Browse Books by Language · Bookary" },
      { property: "og:description", content: "Browse Malayalam books by language — Malayalam, English, Hindi and more. Find multi-lingual titles in local libraries." },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://bookary.in/languages" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Browse Books by Language · Bookary" },
      { name: "twitter:description", content: "Browse Malayalam books by language — Malayalam, English, Hindi and more." },
    ],
  }),
  component: () => <Outlet />,
});

export function LanguagesPage() {
  const { selectedId } = useLibrary();
  const { data, isPending, isFetching } = useQuery({
    queryKey: ["home-data", selectedId],
    queryFn: () => fetchHomeData(),
    staleTime: 30 * 60_000,
    enabled: Boolean(selectedId),
  });
  const languageData = data?.languages ?? [];
  const isLoading = (!selectedId || isPending) && languageData.length === 0;
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("popular");
  const [filterBusy, setFilterBusy] = useState(false);
  const deferredLanguages = useDeferredValue(languageData);
  const deferredQ = useDeferredValue(q);
  const isDeferring = deferredLanguages !== languageData || deferredQ !== q;

  useEffect(() => {
    if (isLoading) return;
    setFilterBusy(true);
    const id = window.setTimeout(() => setFilterBusy(false), 350);
    return () => window.clearTimeout(id);
  }, [q, sort, isLoading]);

  const sorted = useMemo(() => {
    const arr = deferredLanguages.map((l) => [l.key, l.count] as const);
    if (sort === "az") arr.sort((a, b) => a[0].localeCompare(b[0]));
    else arr.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    return arr;
  }, [deferredLanguages, sort]);

  const filtered = useMemo(() => {
    const needle = deferredQ.trim().toLowerCase();
    return needle ? sorted.filter(([name]) => name.toLowerCase().includes(needle)) : sorted;
  }, [sorted, deferredQ]);
  const showBlockingLoader = isLoading;
  const showInlineLoader = !isLoading && (isFetching || isDeferring || filterBusy);
  const showBookLoader = showBlockingLoader || showInlineLoader;

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <AppLayout>
      <h1 className="mb-1 text-2xl font-bold">Languages</h1>
      <p className="mb-5 text-sm text-muted-foreground">
        {isLoading
          ? "Loading languages…"
          : `${languageData.length} language${languageData.length !== 1 ? "s" : ""} · ${(data?.total ?? 0).toLocaleString()} titles`}
      </p>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="glass-card flex flex-1 items-center gap-3 rounded-2xl px-4 py-3">
          <SearchIcon className="h-5 w-5 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Find a language…"
            className="w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface/60 px-3 py-2.5 text-sm">
          <ArrowDownUp className="h-3.5 w-3.5 text-muted-foreground" />
          <select
            aria-label="Sort order"
            value={sort}
            onChange={(e) => setSort(e.target.value as Sort)}
            className="cursor-pointer bg-transparent text-sm outline-none"
          >
            <option value="popular" className="bg-background">Most titles</option>
            <option value="az" className="bg-background">Name A–Z</option>
          </select>
        </label>
      </div>

      {showBookLoader && (
        <BookLoader
          label={showBlockingLoader ? "Loading languages…" : isDeferring ? "Updating languages…" : "Syncing latest shelf…"}
          className="py-4"
        />
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {showBlockingLoader
          ? Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="aspect-[4/3] animate-pulse rounded-xl bg-surface-elevated/60" />
            ))
          : filtered.map(([name, count], i) => (
              <Link
                key={name}
                to="/languages/$slug"
                params={{ slug: slugify(name) }}
                className={`cover cover-${colorAt(i)} aspect-[4/3] flex flex-col items-center justify-center text-center gap-2 !p-4 cursor-pointer transition-transform hover:scale-[1.02]`}
              >
                <LangIcon className="h-5 w-5 text-white/70" />
                <div>
                  <div className="text-base font-bold leading-tight">{name}</div>
                  <div className="mt-2 text-xs text-white/75">
                    {count.toLocaleString()} title{count !== 1 && "s"}
                  </div>
                </div>
              </Link>
            ))}
      </div>

      {!showBlockingLoader && filtered.length === 0 && (
        <p className="mt-8 text-center text-sm text-muted-foreground">No languages match "{q}".</p>
      )}
    </AppLayout>
  );
}
