import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, AlertTriangle, BookOpen, User as UserIcon, Tag as TagIcon, Download, Link2, X, Plus, Check, Lock } from "lucide-react";
import Papa from "papaparse";
import { SafeImage } from "@/components/SafeImage";
import { toast } from "sonner";

const csvCell = (v: string) => (/^[=+\-@\t\r]/.test(v) ? "'" + v : v);


type Row = {
  id: string;
  title: string | null;
  title_ml: string | null;
  author: string | null;
  author_ml: string | null;
  library_id: string | null;
  cover_url: string | null;
  copies_total: number | null;
  created_at: string | null;
  // extra fields loaded on demand for the review modal
  shelf_code?: string | null;
  shelf_no?: number | null;
  description?: string | null;
  publisher?: string | null;
  genre?: string | null;
  genre_ml?: string | null;
  language?: string | null;
  published_year?: number | null;
  pages?: number | null;
  work_id?: string | null;
};

type Lib = { id: string; name: string; slug: string | null };

async function fetchAllBooksForDupes(): Promise<Row[]> {
  const pageSize = 1000;
  const cols = "id,title,title_ml,author,author_ml,library_id,cover_url,copies_total,created_at,shelf_code,shelf_no,work_id,genre,genre_ml";
  const first = await supabase.from("book_works").select(cols, { count: "exact" }).order("id").range(0, pageSize - 1);
  if (first.error) throw first.error;
  const total = first.count ?? first.data?.length ?? 0;
  let out = (first.data ?? []) as any[];
  const promises: Promise<any>[] = [];
  for (let from = pageSize; from < total; from += pageSize) {
    promises.push(
      Promise.resolve(
        supabase.from("book_works").select(cols).order("id").range(from, Math.min(from + pageSize - 1, total - 1))
      )
    );
  }
  const pages = await Promise.all(promises);
  for (const p of pages) {
    if (p.error) throw p.error;
    out = out.concat(p.data ?? []);
  }
  return out as Row[];
}

async function fetchLibraries(): Promise<Lib[]> {
  const { data, error } = await supabase.from("libraries").select("id,name,slug");
  if (error) throw error;
  return (data ?? []) as Lib[];
}

// Normalisation: lowercase, strip punctuation, collapse whitespace,
// drop trailing volume/part markers that create false uniques.
function normalize(s: string | null | undefined): string {
  if (!s) return "";
  return s
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[\u200b-\u200f\u202a-\u202e]/g, "")
    .replace(/[.,'"“”‘’`_\-–—:;!?()\[\]{}/\\]/g, " ")
    .replace(/\s+(vol(ume)?|part|book|no)\s*\.?\s*\d+\s*$/i, "")
    .replace(/\s+\d+\s*$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function editDistance(a: string, b: string, cap = 3): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Array(n + 1);
  let curr = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    let rowMin = curr[0];
    for (let j = 1; j <= n; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(curr[j - 1] + 1, prev[j] + 1, prev[j - 1] + cost);
      if (curr[j] < rowMin) rowMin = curr[j];
    }
    if (rowMin > cap) return cap + 1;
    [prev, curr] = [curr, prev];
  }
  return prev[n];
}

function clusterKeys(keys: string[]): Map<string, string> {
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    let p = parent.get(k) ?? k;
    if (p === k) return k;
    const r = find(p);
    parent.set(k, r);
    return r;
  };
  const union = (a: string, b: string) => {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  keys.forEach((k) => parent.set(k, k));

  const buckets = new Map<string, string[]>();
  for (const k of keys) {
    if (!k) continue;
    const bk = `${k[0]}:${Math.floor(k.length / 4)}`;
    (buckets.get(bk) ?? buckets.set(bk, []).get(bk)!).push(k);
    const bk2 = `${k[0]}:${Math.floor(k.length / 4) + 1}`;
    (buckets.get(bk2) ?? buckets.set(bk2, []).get(bk2)!).push(k);
  }
  for (const arr of buckets.values()) {
    const uniq = Array.from(new Set(arr));
    for (let i = 0; i < uniq.length; i++) {
      for (let j = i + 1; j < uniq.length; j++) {
        const a = uniq[i], b = uniq[j];
        const cap = Math.max(a.length, b.length) >= 10 ? 3 : 2;
        if (editDistance(a, b, cap) <= cap) union(a, b);
      }
    }
  }
  const map = new Map<string, string>();
  for (const k of keys) map.set(k, find(k));
  return map;
}

export type BookGroup = { key: string; rows: Row[] };
export type MergeSeedRow = Row;
type AuthorGroup = { key: string; names: string[]; count: number; sample: Row[] };
type GenreGroup = { key: string; names: string[]; count: number; sample: Row[] };

// Fields that get UNIFIED across copies. Serial-ish fields (id, shelf_code,
// shelf_no, library_id, copies_total) stay per-copy and are shown locked.
const UNIFIABLE = [
  { key: "title", label: "Title" },
  { key: "title_ml", label: "Title (ML)" },
  { key: "author", label: "Author" },
  { key: "author_ml", label: "Author (ML)" },
  { key: "cover_url", label: "Cover URL" },
  { key: "description", label: "Description" },
  { key: "publisher", label: "Publisher" },
  { key: "genre", label: "Genre" },
  { key: "genre_ml", label: "Genre (ML)" },
  { key: "language", label: "Language" },
  { key: "published_year", label: "Published year" },
  { key: "pages", label: "Pages" },
] as const;

type FieldKey = typeof UNIFIABLE[number]["key"];

const DISMISS_KEY_BOOKS = "bookary.dup.dismissed.books.v1";
const DISMISS_KEY_AUTHORS = "bookary.dup.dismissed.authors.v1";
const DISMISS_KEY_GENRES = "bookary.dup.dismissed.genres.v1";
function readDismissed(key: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try { return new Set(JSON.parse(window.localStorage.getItem(key) || "[]")); } catch { return new Set(); }
}
function writeDismissed(key: string, set: Set<string>) {
  try { window.localStorage.setItem(key, JSON.stringify(Array.from(set))); } catch {}
}

export function DuplicatesTab() {
  const qc = useQueryClient();
  const { data: books, isLoading, error } = useQuery({
    queryKey: ["admin-duplicates-books"],
    queryFn: fetchAllBooksForDupes,
    staleTime: 60_000,
  });
  const { data: libs = [] } = useQuery({ queryKey: ["admin-duplicates-libs"], queryFn: fetchLibraries, staleTime: 300_000 });
  const libMap = useMemo(() => new Map(libs.map((l) => [l.id, l.name])), [libs]);
  const [dismissedBooks, setDismissedBooks] = useState<Set<string>>(() => readDismissed(DISMISS_KEY_BOOKS));
  const [dismissedAuthors, setDismissedAuthors] = useState<Set<string>>(() => readDismissed(DISMISS_KEY_AUTHORS));
  const [dismissedGenres, setDismissedGenres] = useState<Set<string>>(() => readDismissed(DISMISS_KEY_GENRES));
  const [authorMerge, setAuthorMerge] = useState<{ names: string[]; canonical: string } | null>(null);
  const [genreMerge, setGenreMerge] = useState<{ names: string[]; canonical: string } | null>(null);
  const dismissBookGroup = (key: string) => {
    const next = new Set(dismissedBooks); next.add(key);
    setDismissedBooks(next); writeDismissed(DISMISS_KEY_BOOKS, next);
  };
  const dismissAuthorGroup = (key: string) => {
    const next = new Set(dismissedAuthors); next.add(key);
    setDismissedAuthors(next); writeDismissed(DISMISS_KEY_AUTHORS, next);
  };
  const dismissGenreGroup = (key: string) => {
    const next = new Set(dismissedGenres); next.add(key);
    setDismissedGenres(next); writeDismissed(DISMISS_KEY_GENRES, next);
  };
  const restoreAll = () => {
    setDismissedBooks(new Set()); writeDismissed(DISMISS_KEY_BOOKS, new Set());
    setDismissedAuthors(new Set()); writeDismissed(DISMISS_KEY_AUTHORS, new Set());
    setDismissedGenres(new Set()); writeDismissed(DISMISS_KEY_GENRES, new Set());
  };

  const [mode, setMode] = useState<"books" | "authors" | "genres">("books");
  const [minGroup, setMinGroup] = useState(2);
  const [query, setQuery] = useState("");
  const [reviewGroup, setReviewGroup] = useState<BookGroup | null>(null);

  const { bookGroups, authorGroups, genreGroups } = useMemo(() => {
    if (!books) return { bookGroups: [] as BookGroup[], authorGroups: [] as AuthorGroup[], genreGroups: [] as GenreGroup[] };

    const combined = (b: Row) => {
      const t = normalize(b.title_ml) || normalize(b.title);
      const a = normalize(b.author_ml) || normalize(b.author);
      return `${t}|${a}`;
    };
    const keys = books.map(combined);
    const uniqueKeys = Array.from(new Set(keys.filter(Boolean)));
    const clustered = clusterKeys(uniqueKeys);

    const byCluster = new Map<string, Row[]>();
    books.forEach((b, i) => {
      const k = keys[i];
      if (!k || k === "|") return;
      const c = clustered.get(k) ?? k;
      (byCluster.get(c) ?? byCluster.set(c, []).get(c)!).push(b);
    });

    const bookGroups: BookGroup[] = Array.from(byCluster.entries())
      .filter(([, rows]) => rows.length >= 2)
      .map(([key, rows]) => ({ key, rows: rows.sort((x, y) => (x.library_id ?? "").localeCompare(y.library_id ?? "")) }))
      .sort((a, b) => b.rows.length - a.rows.length);

    const buildVariantGroups = (fields: (keyof Row)[]): { key: string; names: string[]; count: number; sample: Row[] }[] => {
      const set = new Map<string, { display: string; rows: Row[] }>();
      for (const b of books) {
        for (const f of fields) {
          const raw = (b as any)[f] as string | null | undefined;
          const n = normalize(raw);
          if (!n) continue;
          const e = set.get(n) ?? { display: (raw ?? "").trim(), rows: [] };
          e.rows.push(b);
          if (!e.display) e.display = (raw ?? "").trim();
          set.set(n, e);
        }
      }
      const clusteredKeys = clusterKeys(Array.from(set.keys()));
      const groupMap = new Map<string, { key: string; names: string[]; count: number; sample: Row[] }>();
      for (const [k, v] of set) {
        const c = clusteredKeys.get(k) ?? k;
        const g = groupMap.get(c) ?? { key: c, names: [], count: 0, sample: [] };
        if (!g.names.includes(v.display)) g.names.push(v.display);
        g.count += v.rows.length;
        if (g.sample.length < 5) g.sample.push(...v.rows.slice(0, 5 - g.sample.length));
        groupMap.set(c, g);
      }
      return Array.from(groupMap.values())
        .filter((g) => g.names.length >= 2)
        .sort((a, b) => b.count - a.count);
    };

    const authorGroups = buildVariantGroups(["author_ml", "author"]);
    const genreGroups = buildVariantGroups(["genre_ml", "genre"]);

    return { bookGroups, authorGroups, genreGroups };
  }, [books]);

  const filteredBookGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return bookGroups
      .filter((g) => g.rows.length >= minGroup)
      .filter((g) => !dismissedBooks.has(g.key))
      .filter((g) => !q || g.rows.some((r) => `${r.title ?? ""} ${r.title_ml ?? ""} ${r.author ?? ""} ${r.author_ml ?? ""}`.toLowerCase().includes(q)));
  }, [bookGroups, minGroup, query, dismissedBooks]);

  const filteredAuthorGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return authorGroups
      .filter((g) => !dismissedAuthors.has(g.key))
      .filter((g) => !q || g.names.some((n) => n.toLowerCase().includes(q)));
  }, [authorGroups, query, dismissedAuthors]);

  const filteredGenreGroups = useMemo(() => {
    const q = query.trim().toLowerCase();
    return genreGroups
      .filter((g) => !dismissedGenres.has(g.key))
      .filter((g) => !q || g.names.some((n) => n.toLowerCase().includes(q)));
  }, [genreGroups, query, dismissedGenres]);

  const exportCsv = () => {
    if (mode === "books") {
      const rows = filteredBookGroups.flatMap((g, i) =>
        g.rows.map((r) => ({
          group: i + 1,
          book_id: r.id,
          title: r.title ?? "",
          title_ml: r.title_ml ?? "",
          author: r.author ?? "",
          author_ml: r.author_ml ?? "",
          library: libMap.get(r.library_id ?? "") ?? r.library_id ?? "",
          copies_total: r.copies_total ?? "",
          cover_url: r.cover_url ?? "",
        }))
      );
      downloadCsv(Papa.unparse(rows, { escapeFormulae: true }), `duplicate-books-${new Date().toISOString().slice(0, 10)}.csv`);
    } else if (mode === "authors") {
      const rows = filteredAuthorGroups.map((g, i) => ({
        group: i + 1,
        variants: csvCell(g.names.join(" | ")),
        variant_count: g.names.length,
        book_count: g.count,
      }));
      downloadCsv(Papa.unparse(rows, { escapeFormulae: true }), `duplicate-authors-${new Date().toISOString().slice(0, 10)}.csv`);
    } else {
      const rows = filteredGenreGroups.map((g, i) => ({
        group: i + 1,
        variants: g.names.join(" | "),
        variant_count: g.names.length,
        book_count: g.count,
      }));
      downloadCsv(Papa.unparse(rows, { escapeFormulae: true }), `duplicate-genres-${new Date().toISOString().slice(0, 10)}.csv`);
    }
  };


  if (isLoading) {
    return (
      <div className="flex items-center gap-2 p-6 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Scanning the catalogue for near-duplicates…
      </div>
    );
  }
  if (error) {
    return (
      <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
        Failed to load books: {(error as Error).message}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-900 dark:text-amber-200 flex gap-2">
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
        <div>
          Suspected duplicates only — matched by fuzzy title + author (up to ~3 edit-distance). Click <b>Review &amp; merge</b> to pick a
          canonical value per field; each copy keeps its own serial / shelf code.
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-border bg-surface/60 p-1">
          <button
            type="button"
            onClick={() => setMode("books")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${mode === "books" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
          >
            <BookOpen className="h-3.5 w-3.5" /> Books ({bookGroups.length})
          </button>
          <button
            type="button"
            onClick={() => setMode("authors")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${mode === "authors" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
          >
            <UserIcon className="h-3.5 w-3.5" /> Authors ({authorGroups.length})
          </button>
          <button
            type="button"
            onClick={() => setMode("genres")}
            className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold ${mode === "genres" ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}
          >
            <TagIcon className="h-3.5 w-3.5" /> Genres ({genreGroups.length})
          </button>
        </div>

        <input
          type="search"
          placeholder="Filter groups…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-9 flex-1 min-w-[180px] rounded-lg border border-border bg-background px-3 text-sm"
        />

        {mode === "books" && (
          <label className="inline-flex items-center gap-2 text-xs text-muted-foreground">
            Min copies in group
            <select value={minGroup} onChange={(e) => setMinGroup(Number(e.target.value))} className="h-8 rounded-md border border-border bg-background px-2 text-xs">
              <option value={2}>2</option>
              <option value={3}>3</option>
              <option value={4}>4</option>
              <option value={5}>5</option>
            </select>
          </label>
        )}

        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface/60 px-3 py-1.5 text-xs font-semibold hover:bg-surface-elevated"
        >
          <Download className="h-3.5 w-3.5" /> Export CSV
        </button>
        {(dismissedBooks.size + dismissedAuthors.size + dismissedGenres.size) > 0 && (
          <button
            type="button"
            onClick={restoreAll}
            title="Show all dismissed groups again"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface/60 px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-surface-elevated hover:text-foreground"
          >
            Restore {dismissedBooks.size + dismissedAuthors.size + dismissedGenres.size} dismissed
          </button>
        )}
      </div>

      {mode === "books" ? (
        <div className="space-y-3">
          {filteredBookGroups.length === 0 && (
            <div className="rounded-xl border border-border bg-surface/40 p-6 text-center text-sm text-muted-foreground">
              No suspected duplicate books found.
            </div>
          )}
          {filteredBookGroups.map((g, i) => {
            const workIds = new Set(g.rows.map((r) => r.work_id).filter(Boolean));
            const allSameWork = workIds.size === 1 && g.rows.every((r) => r.work_id);
            return (
              <div key={g.key + i} className="rounded-xl border border-border bg-surface/40">
                <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2 text-xs">
                  <div className="font-semibold shrink-0">Group {i + 1} · {g.rows.length} entries</div>
                  <div className="text-muted-foreground truncate flex-1 min-w-0" title={g.key}>{g.key.replace("|", "  ·  ")}</div>
                  <button
                    type="button"
                    onClick={() => setReviewGroup(g)}
                    className="inline-flex items-center gap-1.5 shrink-0 rounded-md border border-primary/40 bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20"
                  >
                    <Link2 className="h-3 w-3" />
                    {allSameWork ? "Review linked copies" : "Review & merge"}
                  </button>
                  <button
                    type="button"
                    onClick={() => dismissBookGroup(g.key)}
                    title="Not a duplicate — hide this group"
                    className="inline-flex items-center gap-1 shrink-0 rounded-md border border-border bg-surface/60 px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-surface-elevated hover:text-foreground"
                  >
                    <X className="h-3 w-3" /> Dismiss
                  </button>
                </div>

                <div className="divide-y divide-border">
                  {g.rows.map((r) => (
                    <div key={r.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                      {r.cover_url ? (
                        <SafeImage src={r.cover_url} bucket="book_covers" alt="" className="h-10 w-8 rounded object-cover" loading="lazy" fallback={<div className="h-10 w-8 rounded bg-surface-elevated" />} />
                      ) : (
                        <div className="h-10 w-8 rounded bg-surface-elevated" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{r.title_ml || r.title || "(no title)"}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {(r.author_ml || r.author || "—")} · {libMap.get(r.library_id ?? "") ?? "—"} · Serial {r.shelf_code || r.shelf_no || "—"}
                        </div>
                      </div>
                      <a
                        href={`/books/${r.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="rounded-md border border-border px-2 py-1 text-xs hover:bg-surface-elevated"
                      >
                        Open
                      </a>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : mode === "authors" ? (
        <div className="space-y-2">
          {filteredAuthorGroups.length === 0 && (
            <div className="rounded-xl border border-border bg-surface/40 p-6 text-center text-sm text-muted-foreground">
              No suspected duplicate authors found.
            </div>
          )}
          {filteredAuthorGroups.map((g, i) => (
            <div key={g.key + i} className="rounded-xl border border-border bg-surface/40 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-muted-foreground">#{i + 1}</span>
                {g.names.map((n) => (
                  <span key={n} className="rounded-md border border-border bg-surface-elevated px-2 py-0.5 text-xs">{n}</span>
                ))}
                <span className="ml-auto text-xs text-muted-foreground">{g.count} books</span>
                <button
                  type="button"
                  onClick={() => setAuthorMerge({ names: g.names, canonical: g.names[0] })}
                  className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20"
                >
                  <Link2 className="h-3 w-3" /> Review & merge
                </button>
                <button
                  type="button"
                  onClick={() => dismissAuthorGroup(g.key)}
                  title="Not a duplicate — hide this group"
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-surface/60 px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-surface-elevated hover:text-foreground"
                >
                  <X className="h-3 w-3" /> Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredGenreGroups.length === 0 && (
            <div className="rounded-xl border border-border bg-surface/40 p-6 text-center text-sm text-muted-foreground">
              No suspected duplicate genres found.
            </div>
          )}
          {filteredGenreGroups.map((g, i) => (
            <div key={g.key + i} className="rounded-xl border border-border bg-surface/40 px-3 py-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-muted-foreground">#{i + 1}</span>
                {g.names.map((n) => (
                  <span key={n} className="rounded-md border border-border bg-surface-elevated px-2 py-0.5 text-xs">{n}</span>
                ))}
                <span className="ml-auto text-xs text-muted-foreground">{g.count} books</span>
                <button
                  type="button"
                  onClick={() => setGenreMerge({ names: g.names, canonical: g.names[0] })}
                  className="inline-flex items-center gap-1 rounded-md border border-primary/40 bg-primary/10 px-2 py-1 text-[11px] font-semibold text-primary hover:bg-primary/20"
                >
                  <Link2 className="h-3 w-3" /> Review & merge
                </button>
                <button
                  type="button"
                  onClick={() => dismissGenreGroup(g.key)}
                  title="Not a duplicate — hide this group"
                  className="inline-flex items-center gap-1 rounded-md border border-border bg-surface/60 px-2 py-1 text-[11px] font-medium text-muted-foreground hover:bg-surface-elevated hover:text-foreground"
                >
                  <X className="h-3 w-3" /> Dismiss
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {authorMerge && (
        <AuthorMergeModal
          names={authorMerge.names}
          initialCanonical={authorMerge.canonical}
          onClose={() => setAuthorMerge(null)}
          onDone={async () => {
            setAuthorMerge(null);
            await qc.invalidateQueries({ queryKey: ["admin-duplicates-books"] });
          }}
        />
      )}

      {genreMerge && (
        <GenreMergeModal
          names={genreMerge.names}
          initialCanonical={genreMerge.canonical}
          onClose={() => setGenreMerge(null)}
          onDone={async () => {
            setGenreMerge(null);
            await qc.invalidateQueries({ queryKey: ["admin-duplicates-books"] });
          }}
        />
      )}

      {reviewGroup && (
        <MergeReviewModal
          seed={reviewGroup}
          libMap={libMap}
          onClose={() => setReviewGroup(null)}
          onDone={async () => {
            setReviewGroup(null);
            await qc.invalidateQueries({ queryKey: ["admin-duplicates-books"] });
          }}
        />
      )}
    </div>
  );
}

/* ---------------- Merge review modal ---------------- */

export function MergeReviewModal({
  seed,
  libMap,
  onClose,
  onDone,
}: {
  seed: BookGroup;
  libMap: Map<string, string>;
  onClose: () => void;
  onDone: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [picks, setPicks] = useState<Record<FieldKey, string>>({} as Record<FieldKey, string>);
  const [busy, setBusy] = useState(false);

  // Search state for adding extra books not caught by fuzzy matcher
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<Row[]>([]);
  const [searching, setSearching] = useState(false);

  // Load full field data for the seed rows.
  useEffect(() => {
    (async () => {
      setLoading(true);
      const ids = seed.rows.map((r) => r.id);
      const { data, error } = await supabase
        .from("books")
        .select("id,title,title_ml,author,author_ml,library_id,cover_url,shelf_code,shelf_no,description,publisher,genre,genre_ml,language,published_year,pages,work_id")
        .in("id", ids);
      if (error) {
        toast.error(error.message);
        setLoading(false);
        return;
      }
      const enriched = (data ?? []) as any as Row[];
      setRows(enriched);
      setSelected(new Set(enriched.map((r) => r.id)));
      // seed picks with first non-empty value per field
      const p: Record<string, string> = {};
      for (const f of UNIFIABLE) {
        const first = enriched.map((r) => (r as any)[f.key]).find((v) => v !== null && v !== undefined && String(v).trim() !== "");
        if (first !== undefined) p[f.key] = String(first);
      }
      setPicks(p as any);
      setLoading(false);
    })();
  }, [seed]);

  // Debounced search among all books.
  useEffect(() => {
    const q = search.trim();
    if (q.length < 2) { setResults([]); return; }
    const t = setTimeout(async () => {
      setSearching(true);
      const like = `%${q}%`;
      const { data, error } = await supabase
        .from("books")
        .select("id,title,title_ml,author,author_ml,library_id,cover_url,shelf_code,shelf_no,description,publisher,genre,genre_ml,language,published_year,pages,work_id")
        .or(`title.ilike.${like},title_ml.ilike.${like},author.ilike.${like},author_ml.ilike.${like},shelf_code.ilike.${like}`)
        .limit(20);
      setSearching(false);
      if (error) return;
      const existing = new Set(rows.map((r) => r.id));
      setResults(((data ?? []) as any as Row[]).filter((r) => !existing.has(r.id)));
    }, 220);
    return () => clearTimeout(t);
  }, [search, rows]);

  const addRow = (r: Row) => {
    setRows((prev) => [...prev, r]);
    setSelected((s) => new Set(s).add(r.id));
    setResults((prev) => prev.filter((x) => x.id !== r.id));
    // If a pick is empty, adopt this row's value.
    setPicks((prev) => {
      const next = { ...prev };
      for (const f of UNIFIABLE) {
        const v = (r as any)[f.key];
        if ((!next[f.key] || next[f.key] === "") && v !== null && v !== undefined && String(v).trim() !== "") {
          next[f.key] = String(v);
        }
      }
      return next;
    });
  };

  const removeRow = (id: string) => {
    setRows((prev) => prev.filter((r) => r.id !== id));
    setSelected((s) => { const n = new Set(s); n.delete(id); return n; });
  };

  const toggleSelected = (id: string) => {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  };

  // For each unifiable field, collect distinct non-empty values across selected rows.
  const fieldOptions = useMemo(() => {
    const map: Record<string, string[]> = {};
    for (const f of UNIFIABLE) {
      const set = new Set<string>();
      for (const r of rows) {
        if (!selected.has(r.id)) continue;
        const v = (r as any)[f.key];
        if (v !== null && v !== undefined && String(v).trim() !== "") set.add(String(v));
      }
      map[f.key] = Array.from(set);
    }
    return map;
  }, [rows, selected]);

  const setPick = (key: FieldKey, value: string) => setPicks((p) => ({ ...p, [key]: value }));

  const confirmMerge = async () => {
    const ids = Array.from(selected);
    if (ids.length < 2) { toast.error("Select at least two copies to merge"); return; }
    const overrides: Record<string, string> = {};
    for (const f of UNIFIABLE) {
      const v = picks[f.key];
      if (v !== undefined) overrides[f.key] = v;
    }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("merge_book_copies" as any, { _ids: ids, _overrides: overrides });
      if (error) throw error;
      toast.success(`Linked ${ids.length} copies of the same book`);
      onDone();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to merge copies");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-4">
      <div className="my-8 w-full max-w-4xl rounded-2xl border border-border bg-background shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div>
            <div className="text-sm font-semibold">Review &amp; merge copies</div>
            <div className="text-xs text-muted-foreground">Pick one value per field to apply to every copy. Serial numbers stay distinct.</div>
          </div>
          <button onClick={onClose} className="rounded-md p-1.5 hover:bg-surface-elevated" aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 p-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading full details…
          </div>
        ) : (
          <div className="max-h-[75vh] overflow-y-auto">
            {/* Copies list */}
            <div className="border-b border-border p-4">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Copies in this merge ({selected.size} of {rows.length})
              </div>
              <div className="space-y-1.5">
                {rows.map((r) => {
                  const on = selected.has(r.id);
                  return (
                    <div key={r.id} className={`flex items-center gap-3 rounded-lg border px-3 py-2 text-sm ${on ? "border-primary/40 bg-primary/5" : "border-border bg-surface/40 opacity-60"}`}>
                      <input type="checkbox" checked={on} onChange={() => toggleSelected(r.id)} className="h-4 w-4" />
                      {r.cover_url ? (
                        <SafeImage src={r.cover_url} bucket="book_covers" alt="" className="h-10 w-8 rounded object-cover" fallback={<div className="h-10 w-8 rounded bg-surface-elevated" />} />
                      ) : (
                        <div className="h-10 w-8 rounded bg-surface-elevated" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{r.title_ml || r.title || "(no title)"}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {(r.author_ml || r.author || "—")} · {libMap.get(r.library_id ?? "") ?? "—"}
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-md border border-border bg-surface-elevated px-2 py-0.5 text-[11px] text-muted-foreground" title="Serial / shelf code stays unique per copy">
                        <Lock className="h-3 w-3" /> {r.shelf_code || (r.shelf_no != null ? `#${r.shelf_no}` : r.id.slice(0, 6))}
                      </span>
                      <button onClick={() => removeRow(r.id)} className="rounded-md p-1 text-muted-foreground hover:bg-surface-elevated" aria-label="Remove">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Add another book */}
            <div className="border-b border-border p-4">
              <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Missing a copy? Search and add it to this merge
              </div>
              <div className="relative">
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by title, author, or shelf code…"
                  className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm"
                />
                {searching && <Loader2 className="absolute right-2 top-2 h-4 w-4 animate-spin text-muted-foreground" />}
              </div>
              {results.length > 0 && (
                <div className="mt-2 max-h-56 overflow-y-auto rounded-lg border border-border">
                  {results.map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => addRow(r)}
                      className="flex w-full items-center gap-3 border-b border-border px-3 py-2 text-left text-sm last:border-b-0 hover:bg-surface-elevated"
                    >
                      {r.cover_url ? (
                        <SafeImage src={r.cover_url} bucket="book_covers" alt="" className="h-8 w-6 rounded object-cover" fallback={<div className="h-8 w-6 rounded bg-surface-elevated" />} />
                      ) : (
                        <div className="h-8 w-6 rounded bg-surface-elevated" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="truncate">{r.title_ml || r.title}</div>
                        <div className="truncate text-xs text-muted-foreground">
                          {(r.author_ml || r.author || "—")} · {libMap.get(r.library_id ?? "") ?? "—"} · {r.shelf_code || (r.shelf_no != null ? `#${r.shelf_no}` : "")}
                        </div>
                      </div>
                      <Plus className="h-4 w-4 text-primary" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Field pickers */}
            <div className="p-4 space-y-4">
              <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Choose canonical value per field
              </div>
              {UNIFIABLE.map((f) => {
                const opts = fieldOptions[f.key] ?? [];
                const current = picks[f.key] ?? "";
                return (
                  <div key={f.key} className="rounded-lg border border-border p-3">
                    <div className="mb-2 flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold">{f.label}</span>
                      {opts.length <= 1 && <span className="text-muted-foreground">All copies agree</span>}
                    </div>
                    {opts.length === 0 ? (
                      <input
                        type="text"
                        value={current}
                        onChange={(e) => setPick(f.key, e.target.value)}
                        placeholder="(empty — leave blank or type a value)"
                        className="h-8 w-full rounded-md border border-border bg-background px-2 text-sm"
                      />
                    ) : (
                      <div className="space-y-1.5">
                        {opts.map((v) => (
                          <label key={v} className={`flex items-start gap-2 rounded-md border p-2 text-sm cursor-pointer ${current === v ? "border-primary/50 bg-primary/5" : "border-border hover:bg-surface-elevated"}`}>
                            <input
                              type="radio"
                              name={`pick-${f.key}`}
                              checked={current === v}
                              onChange={() => setPick(f.key, v)}
                              className="mt-1"
                            />
                            <span className="flex-1 whitespace-pre-wrap break-words">{v}</span>
                            {current === v && <Check className="h-4 w-4 text-primary shrink-0" />}
                          </label>
                        ))}
                        <input
                          type="text"
                          value={opts.includes(current) ? "" : current}
                          onChange={(e) => setPick(f.key, e.target.value)}
                          placeholder="Or type a custom value…"
                          className="h-8 w-full rounded-md border border-dashed border-border bg-background px-2 text-xs"
                        />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3">
          <div className="text-xs text-muted-foreground">
            {selected.size} copies will share these details. Serial numbers stay distinct.
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="rounded-lg border border-border px-3 py-1.5 text-sm hover:bg-surface-elevated"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={confirmMerge}
              disabled={busy || selected.size < 2 || loading}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Link2 className="h-4 w-4" />}
              Merge {selected.size} copies
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function downloadCsv(csv: string, filename: string) {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function AuthorMergeModal(props: {
  names: string[];
  initialCanonical: string;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const { names, initialCanonical, onClose, onDone } = props;
  const [canonical, setCanonical] = useState(initialCanonical);
  const [custom, setCustom] = useState("");
  const [included, setIncluded] = useState<Set<string>>(() => new Set(names));
  const [alsoAuthorMl, setAlsoAuthorMl] = useState(true);
  const [busy, setBusy] = useState(false);
  const toggleIncluded = (n: string) =>
    setIncluded((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });


  // Fetch how many books each variant name affects (both author + author_ml columns).
  const { data: variantData = { counts: {}, sampleTitles: {} } } = useQuery({
    queryKey: ["author-merge-preview", names.join("|")],
    staleTime: 60_000,
    queryFn: async () => {
      const counts: Record<string, { en: number; ml: number; total: number }> = {};
      const sampleTitles: Record<string, string[]> = {};
      await Promise.all(
        names.map(async (n) => {
          const [{ data: rowsEn }, { data: rowsMl }] = await Promise.all([
            supabase.from("books").select("id,title,title_ml").eq("author", n).limit(50),
            supabase.from("books").select("id,title,title_ml").eq("author_ml", n).limit(50),
          ]);
          const ids = new Set<string>();
          const titles: string[] = [];
          for (const r of [...(rowsEn ?? []), ...(rowsMl ?? [])]) {
            if (!ids.has(r.id)) {
              ids.add(r.id);
              const t = (r as any).title ?? (r as any).title_ml;
              if (t && titles.length < 4) titles.push(t);
            }
          }
          counts[n] = { en: rowsEn?.length ?? 0, ml: rowsMl?.length ?? 0, total: ids.size };
          sampleTitles[n] = titles;
        }),
      );
      return { counts, sampleTitles };
    },
  });

  const chosen = names.filter((n) => included.has(n));
  const totalBooks = chosen.reduce((s, n) => s + (((variantData.counts as any)[n]?.total ?? 0) as number), 0);

  const runMerge = async () => {
    const target = (custom.trim() || canonical).trim();
    if (!target) { toast.error("Pick a canonical author name"); return; }
    if (chosen.length < 2) { toast.error("Tick at least two variants to merge"); return; }
    if (!custom.trim() && !included.has(canonical)) { toast.error("The canonical name must be ticked"); return; }
    if (!window.confirm(`Rewrite ${chosen.length} author variants (~${totalBooks} books) to "${target}"?`)) return;
    setBusy(true);
    try {
      const variants = chosen.filter((n) => n && n !== target);
      if (variants.length) {
        const { error: e1 } = await supabase.from("books").update({ author: target } as any).in("author", variants);
        if (e1) throw e1;
        if (alsoAuthorMl) {
          const { error: e2 } = await supabase.from("books").update({ author_ml: target } as any).in("author_ml", variants);
          if (e2) throw e2;
        }
      }
      toast.success(`Merged ${variants.length} variants into "${target}"`);
      await onDone();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to merge authors");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-background">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-bold">Merge author variants</h3>
          <button onClick={onClose} className="rounded-md p-1 hover:bg-surface"><X className="h-4 w-4" /></button>
        </div>
        <div className="max-h-[70vh] space-y-4 overflow-y-auto px-4 py-4 text-sm">
          <p className="text-xs text-muted-foreground">
            Tick only the variants you want to merge ({chosen.length} of {names.length} selected), then pick the canonical spelling. Books using a ticked variant — in the English author column or the Malayalam <code>author_ml</code> column — will be rewritten. Affects ~{totalBooks} book{totalBooks === 1 ? "" : "s"}.
          </p>
          <div className="space-y-1.5">
            {names.map((n) => {
              const c = (variantData.counts as any)[n] ?? { en: 0, ml: 0, total: 0 };
              const titles = (variantData.sampleTitles as any)[n] ?? [];
              const on = included.has(n);
              return (
                <div key={n} className={`flex items-start gap-2 rounded-md border border-border px-3 py-2 ${on ? "" : "opacity-50"}`}>
                  <input type="checkbox" className="mt-1 cursor-pointer" checked={on} onChange={() => toggleIncluded(n)} aria-label={`Include ${n}`} />
                  <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
                    <input type="radio" className="mt-1" name="canonical-author" disabled={!on} checked={canonical === n && !custom.trim()} onChange={() => { setCanonical(n); setCustom(""); }} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="break-words font-medium">{n}</span>
                        <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] text-muted-foreground">
                          {c.total} book{c.total === 1 ? "" : "s"}{c.en > 0 && c.ml > 0 ? ` · EN ${c.en} + ML ${c.ml}` : c.ml > 0 ? " · ML" : ""}
                        </span>
                      </div>
                      {titles.length > 0 && (
                        <div className="mt-1 truncate text-[11px] text-muted-foreground">e.g. {titles.join(" · ")}</div>
                      )}
                    </div>
                  </label>
                </div>
              );
            })}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Or type a custom canonical name</label>
            <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Custom name..." className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm" />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={alsoAuthorMl} onChange={(e) => setAlsoAuthorMl(e.target.checked)} />
            Also rewrite matching <code>author_ml</code> values
          </label>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
          <button onClick={onClose} className="rounded-md border border-border px-3 py-1.5 text-xs">Cancel</button>
          <button onClick={runMerge} disabled={busy} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">
            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Link2 className="h-3 w-3" />} Merge
          </button>
        </div>
      </div>
    </div>
  );
}

function GenreMergeModal(props: {
  names: string[];
  initialCanonical: string;
  onClose: () => void;
  onDone: () => void | Promise<void>;
}) {
  const { names, initialCanonical, onClose, onDone } = props;
  const [canonical, setCanonical] = useState(initialCanonical);
  const [custom, setCustom] = useState("");
  const [included, setIncluded] = useState<Set<string>>(() => new Set(names));
  const [alsoGenreMl, setAlsoGenreMl] = useState(true);
  const [busy, setBusy] = useState(false);
  const toggleIncluded = (n: string) =>
    setIncluded((prev) => {
      const next = new Set(prev);
      if (next.has(n)) next.delete(n);
      else next.add(n);
      return next;
    });


  const { data: variantData = { counts: {}, sampleTitles: {} } } = useQuery({
    queryKey: ["genre-merge-preview", names.join("|")],
    staleTime: 60_000,
    queryFn: async () => {
      const counts: Record<string, { en: number; ml: number; total: number }> = {};
      const sampleTitles: Record<string, string[]> = {};
      await Promise.all(
        names.map(async (n) => {
          const [{ data: rowsEn }, { data: rowsMl }] = await Promise.all([
            supabase.from("books").select("id,title,title_ml").eq("genre", n).limit(50),
            supabase.from("books").select("id,title,title_ml").eq("genre_ml", n).limit(50),
          ]);
          const ids = new Set<string>();
          const titles: string[] = [];
          for (const r of [...(rowsEn ?? []), ...(rowsMl ?? [])]) {
            if (!ids.has(r.id)) {
              ids.add(r.id);
              const t = (r as any).title_ml ?? (r as any).title;
              if (t && titles.length < 4) titles.push(t);
            }
          }
          counts[n] = { en: rowsEn?.length ?? 0, ml: rowsMl?.length ?? 0, total: ids.size };
          sampleTitles[n] = titles;
        }),
      );
      return { counts, sampleTitles };
    },
  });

  const chosen = names.filter((n) => included.has(n));
  const totalBooks = chosen.reduce((s, n) => s + (((variantData.counts as any)[n]?.total ?? 0) as number), 0);

  const runMerge = async () => {
    const target = (custom.trim() || canonical).trim();
    if (!target) { toast.error("Pick a canonical genre name"); return; }
    if (chosen.length < 2) { toast.error("Tick at least two variants to merge"); return; }
    if (!custom.trim() && !included.has(canonical)) { toast.error("The canonical name must be ticked"); return; }
    if (!window.confirm(`Rewrite ${chosen.length} genre variants (~${totalBooks} books) to "${target}"?`)) return;
    setBusy(true);
    try {
      const variants = chosen.filter((n) => n && n !== target);
      if (variants.length) {
        const { error: e1 } = await supabase.from("books").update({ genre: target } as any).in("genre", variants);
        if (e1) throw e1;
        if (alsoGenreMl) {
          const { error: e2 } = await supabase.from("books").update({ genre_ml: target } as any).in("genre_ml", variants);
          if (e2) throw e2;
        }
      }
      toast.success(`Merged ${variants.length} variants into "${target}"`);
      await onDone();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to merge genres");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-background">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="text-sm font-bold">Merge genre variants</h3>
          <button onClick={onClose} className="rounded-md p-1 hover:bg-surface"><X className="h-4 w-4" /></button>
        </div>
        <div className="max-h-[70vh] space-y-4 overflow-y-auto px-4 py-4 text-sm">
          <p className="text-xs text-muted-foreground">
            Tick only the variants you want to merge ({chosen.length} of {names.length} selected), then pick the canonical spelling. Books using a ticked variant — in the English <code>genre</code> column or the Malayalam <code>genre_ml</code> column — will be rewritten. Affects ~{totalBooks} book{totalBooks === 1 ? "" : "s"}.
          </p>
          <div className="space-y-1.5">
            {names.map((n) => {
              const c = (variantData.counts as any)[n] ?? { en: 0, ml: 0, total: 0 };
              const titles = (variantData.sampleTitles as any)[n] ?? [];
              const on = included.has(n);
              return (
                <div key={n} className={`flex items-start gap-2 rounded-md border border-border px-3 py-2 ${on ? "" : "opacity-50"}`}>
                  <input type="checkbox" className="mt-1 cursor-pointer" checked={on} onChange={() => toggleIncluded(n)} aria-label={`Include ${n}`} />
                  <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-2">
                    <input type="radio" className="mt-1" name="canonical-genre" disabled={!on} checked={canonical === n && !custom.trim()} onChange={() => { setCanonical(n); setCustom(""); }} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="break-words font-medium">{n}</span>
                        <span className="rounded-full bg-surface px-2 py-0.5 text-[10px] text-muted-foreground">
                          {c.total} book{c.total === 1 ? "" : "s"}{c.en > 0 && c.ml > 0 ? ` · EN ${c.en} + ML ${c.ml}` : c.ml > 0 ? " · ML" : ""}
                        </span>
                      </div>
                      {titles.length > 0 && (
                        <div className="mt-1 truncate text-[11px] text-muted-foreground">e.g. {titles.join(" · ")}</div>
                      )}
                    </div>
                  </label>
                </div>
              );
            })}
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-muted-foreground">Or type a custom canonical name</label>
            <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Custom genre..." className="w-full rounded-md border border-border bg-surface px-3 py-2 text-sm" />
          </div>
          <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
            <input type="checkbox" checked={alsoGenreMl} onChange={(e) => setAlsoGenreMl(e.target.checked)} />
            Also rewrite matching <code>genre_ml</code> values
          </label>
        </div>
        <div className="flex items-center justify-end gap-2 border-t border-border px-4 py-3">
          <button onClick={onClose} className="rounded-md border border-border px-3 py-1.5 text-xs">Cancel</button>
          <button onClick={runMerge} disabled={busy} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50">
            {busy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Link2 className="h-3 w-3" />} Merge
          </button>
        </div>
      </div>
    </div>
  );
}
