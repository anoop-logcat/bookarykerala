import { BookLoaderInline } from "@/components/BookLoader";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Star, StarOff, Search, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLibrary } from "@/lib/library";
import { toast } from "sonner";

type Row = {
  id: string;
  title: string;
  title_ml: string | null;
  author: string;
  shelf_code: string | null;
  is_popular: boolean;
  library_id: string | null;
  availability: string | null;
};

export function PopularBooksTab() {
  const { selectedId } = useLibrary();
  const qc = useQueryClient();
  const [search, setSearch] = useState("");

  const popularQ = useQuery({
    queryKey: ["admin", "popular-books", selectedId],
    queryFn: async () => {
      let q = supabase
        .from("books")
        .select("id,title,title_ml,author,shelf_code,is_popular,library_id,availability")
        .eq("is_popular", true)
        .order("shelf_code", { ascending: true });
      if (selectedId) q = q.eq("library_id", selectedId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const searchQ = useQuery({
    queryKey: ["admin", "popular-search", selectedId, search],
    enabled: search.trim().length >= 2,
    queryFn: async () => {
      const term = `%${search.trim()}%`;
      let q = supabase
        .from("books")
        .select("id,title,title_ml,author,shelf_code,is_popular,library_id,availability")
        .or(`title.ilike.${term},title_ml.ilike.${term},author.ilike.${term},shelf_code.ilike.${term}`)
        .limit(30);
      if (selectedId) q = q.eq("library_id", selectedId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });

  const toggleM = useMutation({
    mutationFn: async ({ id, next }: { id: string; next: boolean }) => {
      const { error } = await supabase.from("books").update({ is_popular: next }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_d, v) => {
      toast.success(v.next ? "Added to Popular Must Read" : "Removed from Popular");
      qc.invalidateQueries({ queryKey: ["admin", "popular-books"] });
      qc.invalidateQueries({ queryKey: ["admin", "popular-search"] });
      qc.invalidateQueries({ queryKey: ["home-data"] });
    },
    onError: (e: any) => toast.error(e?.message ?? "Update failed"),
  });

  const popularIds = useMemo(() => new Set((popularQ.data ?? []).map((r) => r.id)), [popularQ.data]);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-bold">Popular Must Read Books</h2>
        <p className="text-xs text-muted-foreground">
          The home page shows 5 of these. When a book is out or rented, the next popular book automatically takes its place.
        </p>
      </div>

      <section className="rounded-xl border border-border bg-surface/40 p-4">
        <h3 className="mb-3 text-sm font-semibold">
          Current picks{popularQ.data ? ` (${popularQ.data.length})` : ""}
        </h3>
        {popularQ.isLoading ? (
          <BookLoaderInline label="Loading…" />
        ) : (popularQ.data ?? []).length === 0 ? (
          <div className="text-xs text-muted-foreground">No popular books yet. Use the search below to add some.</div>
        ) : (
          <ul className="divide-y divide-border/60">
            {popularQ.data!.map((b) => (
              <li key={b.id} className="flex items-center gap-3 py-2 text-sm">
                <span className="inline-flex h-6 min-w-[3rem] items-center justify-center rounded bg-surface-elevated px-2 text-xs font-mono">
                  {b.shelf_code ?? "—"}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">{b.title}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {b.title_ml ? `${b.title_ml} · ` : ""}{b.author}
                  </div>
                </div>
                {b.availability && b.availability !== "available" && (
                  <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-[10px] font-medium text-red-400">
                    {b.availability}
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => toggleM.mutate({ id: b.id, next: false })}
                  disabled={toggleM.isPending}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs hover:bg-surface-elevated"
                >
                  <StarOff className="h-3.5 w-3.5" /> Remove
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-xl border border-border bg-surface/40 p-4">
        <h3 className="mb-3 text-sm font-semibold">Add books</h3>
        <div className="relative mb-3">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by title, author, or rack code…"
            className="w-full rounded-lg border border-border bg-surface-elevated py-2 pl-9 pr-9 text-sm outline-none focus:border-primary"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        {search.trim().length < 2 ? (
          <div className="text-xs text-muted-foreground">Type at least 2 characters to search.</div>
        ) : searchQ.isLoading ? (
          <BookLoaderInline label="Searching…" />
        ) : (searchQ.data ?? []).length === 0 ? (
          <div className="text-xs text-muted-foreground">No matches.</div>
        ) : (
          <ul className="divide-y divide-border/60">
            {searchQ.data!.map((b) => {
              const on = popularIds.has(b.id) || b.is_popular;
              return (
                <li key={b.id} className="flex items-center gap-3 py-2 text-sm">
                  <span className="inline-flex h-6 min-w-[3rem] items-center justify-center rounded bg-surface-elevated px-2 text-xs font-mono">
                    {b.shelf_code ?? "—"}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{b.title}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {b.title_ml ? `${b.title_ml} · ` : ""}{b.author}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggleM.mutate({ id: b.id, next: !on })}
                    disabled={toggleM.isPending}
                    className={`inline-flex cursor-pointer items-center gap-1 rounded-lg px-2 py-1 text-xs ${
                      on
                        ? "bg-primary text-primary-foreground"
                        : "border border-border hover:bg-surface-elevated"
                    }`}
                  >
                    <Star className={`h-3.5 w-3.5 ${on ? "fill-current" : ""}`} />
                    {on ? "Popular" : "Add"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
