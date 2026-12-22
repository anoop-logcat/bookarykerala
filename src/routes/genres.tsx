import { createFileRoute, Link, Outlet } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { AppLayout } from "@/components/AppLayout";
import { fetchGenreFacets, colorAt, slugify } from "@/lib/books";
import { useLibrary } from "@/lib/library";
import { BookOpen, Search as SearchIcon, ArrowDownUp } from "lucide-react";
import { BookLoader } from "@/components/BookLoader";
import { useMemo, useState } from "react";

type GenreSort = "popular" | "az";

export const Route = createFileRoute("/genres")({
  ssr: true,
  head: () => ({
    meta: [
      { title: "Genres · Bookary" },
      { name: "description", content: "Browse Malayalam books by genre. Find novels, poetry, history, and more in local libraries." },
      { property: "og:title", content: "Browse Book Genres · Bookary" },
      { property: "og:description", content: "Browse Malayalam books by genre. Find novels, poetry, history, and more in local libraries." },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <Outlet />,
});

export function GenresPage() {
  const { selectedId } = useLibrary();
  const { data, isPending, isFetching } = useQuery({ queryKey: ["genre-facets", selectedId], queryFn: fetchGenreFacets, enabled: Boolean(selectedId), staleTime: 30 * 60_000 });
  const isLoading = (!selectedId || isPending) && !data;
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<GenreSort>("popular");

  const genres = useMemo(() => {
    const arr = [...(data?.genres ?? [])];
    if (sort === "az") arr.sort((a, b) => a.en.localeCompare(b.en));
    else arr.sort((a, b) => b.count - a.count || a.en.localeCompare(b.en));
    return arr;
  }, [data?.genres, sort]);

  const filtered = q.trim()
    ? genres.filter((info) => info.key.toLowerCase().includes(q.toLowerCase()) || info.en.toLowerCase().includes(q.toLowerCase()) || (info.ml ?? "").includes(q))
    : genres;

  return (
    <AppLayout>
      <h1 className="mb-1 text-2xl font-bold">Genres</h1>
      <p className="mb-5 text-sm text-muted-foreground">
        {isLoading ? "Loading genres…" : `${genres.length} genres · ${(data?.total ?? 0).toLocaleString()} titles total`}
      </p>

      <div className="mb-6 flex flex-wrap items-center gap-3">
        <div className="glass-card flex flex-1 items-center gap-3 rounded-2xl px-4 py-3">
          <SearchIcon className="h-5 w-5 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Filter genres in English or Malayalam…"
            className="w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
          />
        </div>
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-surface/60 px-3 py-2.5 text-sm">
          <ArrowDownUp className="h-3.5 w-3.5 text-muted-foreground" />
          <select aria-label="Sort genres by" value={sort} onChange={(e) => setSort(e.target.value as GenreSort)} className="cursor-pointer bg-transparent text-sm outline-none">
            <option value="popular" className="bg-background">Most titles</option>
            <option value="az" className="bg-background">Name A–Z</option>
          </select>
        </label>
      </div>

      {(isLoading || isFetching) && <BookLoader label={isLoading ? "Sorting genres…" : "Syncing genres…"} />}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {isLoading
          ? Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="aspect-[4/3] animate-pulse rounded-xl bg-surface-elevated/60" />
            ))
          : filtered.map((info, i) => (
              <Link
                key={info.en}
                to="/genres/$slug"
                params={{ slug: slugify(info.slugKey) }}
                className={`cover cover-${colorAt(i)} aspect-[4/3] flex flex-col items-center justify-center text-center gap-2 !p-4 cursor-pointer transition-transform hover:scale-[1.02]`}
              >
                <BookOpen className="h-5 w-5 text-white/70" />
                <div>
                  <div className="text-lg font-bold leading-tight">{info.en}</div>
                  {info.ml && info.ml !== info.en && <div className="font-mal text-sm text-white/85">{info.ml}</div>}
                  <div className="mt-2 text-xs text-white/75">{info.count} title{info.count !== 1 && "s"}</div>
                </div>
              </Link>
            ))}
      </div>
      {!isLoading && filtered.length === 0 && <p className="mt-8 text-center text-sm text-muted-foreground">No genres match "{q}".</p>}
    </AppLayout>
  );
}
