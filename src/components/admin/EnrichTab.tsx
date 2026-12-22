import { useDeferredValue, useMemo, useRef, useState } from "react";
import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useMyLibraryScope } from "@/lib/admin";
import JSZip from "jszip";
import {
  Search, Image as ImageIcon, CheckCircle2, FileArchive, UploadCloud,
  Loader2, Link2, ShieldCheck, Wand2, Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { BookLoaderPanel } from "@/components/BookLoader";
import { Button } from "@/components/ui/button";
import { SafeImage } from "@/components/SafeImage";

type BookRow = {
  id: string;
  title: string | null;
  title_ml: string | null;
  author: string | null;
  shelf_code: string | null;
  library_id: string | null;
  cover_url: string | null;
};

type EntryStatus = "matched" | "unmatched" | "uploading" | "done" | "error";

type ZipEntry = {
  name: string;
  base: string;
  blob: Blob;
  preview: string;
  bookId: string | null;
  auto: boolean;
  status: EntryStatus;
  message?: string;
};

const IMG_RE = /\.(jpe?g|png|webp|gif|avif)$/i;

/** Books fetched per page in the cover catalogue. */
const CATALOG_PAGE = 60;

/** Normalise a string so filenames and titles can be compared loosely. */
function norm(s: string | null | undefined) {
  return (s || "")
    .toLowerCase()
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[_\-.]+/g, " ")
    .replace(/[^\p{L}\p{N} ]+/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Shrink an image in the browser before uploading it. */
async function compress(blob: Blob, maxSide = 900, quality = 0.82): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * scale);
    const h = Math.round(bitmap.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return blob;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const out: Blob | null = await new Promise((res) => canvas.toBlob(res, "image/jpeg", quality));
    return out && out.size < blob.size ? out : blob;
  } catch {
    return blob;
  }
}

function Stat({ label, value, tone = "default" }: { label: string; value: number | string; tone?: "default" | "good" | "warn" | "bad" }) {
  const toneClass =
    tone === "good" ? "text-emerald-400"
      : tone === "warn" ? "text-amber-400"
        : tone === "bad" ? "text-rose-400"
          : "text-foreground";
  return (
    <div className="min-w-0 rounded-xl border border-border/60 bg-background/40 px-3 py-2">
      <p className={`text-lg font-bold leading-tight ${toneClass}`}>{value}</p>
      <p className="truncate text-[10px] uppercase tracking-wider text-muted-foreground">{label}</p>
    </div>
  );
}

export function EnrichTab() {
  const scope = useMyLibraryScope();
  const scopeKey = scope === null ? "all" : scope.join(",");
  const qc = useQueryClient();

  const [q, setQ] = useState("");
  const deferredQ = useDeferredValue(q.trim());
  const [coverFilter, setCoverFilter] = useState<"all" | "missing" | "covered">("all");
  const [entries, setEntries] = useState<ZipEntry[]>([]);
  const [zipName, setZipName] = useState("");
  const [reading, setReading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [filter, setFilter] = useState<"all" | "matched" | "unmatched" | "done">("all");
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Books that still have no cover — these are the only rows we ever touch.
  const { data: books = [], isLoading } = useQuery<BookRow[]>({
    queryKey: ["admin-books-no-cover", scopeKey],
    queryFn: async () => {
      let query = supabase
        .from("books")
        .select("id, title, title_ml, author, shelf_code, library_id, cover_url")
        .is("cover_url", null)
        .limit(5000);
      if (scope !== null) {
        if (!scope.length) return [];
        query = query.in("library_id", scope);
      }
      const { data, error } = await query;
      if (error) throw error;
      return (data || []) as BookRow[];
    },
  });

  const { data: missingCount, isLoading: missingCountLoading } = useQuery<number>({
    queryKey: ["admin-books-no-cover-count", scopeKey],
    queryFn: async () => {
      let query = supabase.from("books").select("id", { count: "exact", head: true }).is("cover_url", null);
      if (scope !== null) {
        if (!scope.length) return 0;
        query = query.in("library_id", scope);
      }
      const { count, error } = await query;
      if (error) throw error;
      return count ?? 0;
    },
  });

  // Full catalogue — every book in scope, paged so nothing is ever cut off.
  const applyCatalogFilters = <T,>(query: T): T => {
    let q2 = query as any;
    if (scope !== null) q2 = q2.in("library_id", scope);
    if (coverFilter === "missing") q2 = q2.is("cover_url", null);
    if (coverFilter === "covered") q2 = q2.not("cover_url", "is", null);
    const term = deferredQ.replace(/[,%()]/g, " ").trim();
    if (term) {
      q2 = q2.or(
        `title.ilike.%${term}%,title_ml.ilike.%${term}%,author.ilike.%${term}%,shelf_code.ilike.%${term}%`,
      );
    }
    return q2 as T;
  };

  const {
    data: catalogPages,
    isLoading: catalogLoading,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
  } = useInfiniteQuery({
    queryKey: ["admin-enrich-catalog", scopeKey, coverFilter, deferredQ],
    initialPageParam: 0,
    getNextPageParam: (last: BookRow[], all) => (last.length < CATALOG_PAGE ? undefined : all.length),
    queryFn: async ({ pageParam }) => {
      if (scope !== null && !scope.length) return [] as BookRow[];
      const from = (pageParam as number) * CATALOG_PAGE;
      const query = applyCatalogFilters(
        supabase
          .from("books")
          .select("id, title, title_ml, author, shelf_code, library_id, cover_url")
          .order("title", { ascending: true })
          .range(from, from + CATALOG_PAGE - 1),
      );
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as BookRow[];
    },
  });

  const catalogBooks = useMemo(() => (catalogPages?.pages ?? []).flat(), [catalogPages]);

  const { data: catalogTotal } = useQuery<number>({
    queryKey: ["admin-enrich-count", scopeKey, coverFilter, deferredQ],
    queryFn: async () => {
      if (scope !== null && !scope.length) return 0;
      const { count, error } = await applyCatalogFilters(
        supabase.from("books").select("id", { count: "exact", head: true }),
      );
      if (error) throw error;
      return count ?? 0;
    },
  });

  // Lookup index: normalised title / malayalam title / shelf code / id -> book id
  const index = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of books) {
      for (const key of [b.title, b.title_ml, b.shelf_code, b.id]) {
        const n = norm(key);
        if (n && !map.has(n)) map.set(n, b.id);
      }
    }
    return map;
  }, [books]);

  const bookById = useMemo(() => new Map(books.map((b) => [b.id, b])), [books]);

  const matchName = (base: string): string | null => {
    const n = norm(base);
    if (!n) return null;
    if (index.has(n)) return index.get(n) ?? null;
    const stripped = n.replace(/^\d+\s+/, "");
    if (index.has(stripped)) return index.get(stripped) ?? null;
    if (n.length >= 6) {
      for (const [key, id] of index) {
        if (key.length >= 6 && (key.includes(n) || n.includes(key))) return id;
      }
    }
    return null;
  };

  const onZip = async (file: File) => {
    setReading(true);
    setZipName(file.name);
    setProgress(0);
    try {
      const zip = await JSZip.loadAsync(file);
      const found: ZipEntry[] = [];
      const files = Object.values(zip.files).filter(
        (f) => {
          const filename = f.name.split("/").pop() ?? "";
          return !f.dir && IMG_RE.test(f.name) && !filename.startsWith(".");
        },
      );
      for (const f of files) {
        const blob = await f.async("blob");
        const base = f.name.split("/").pop() || f.name;
        const bookId = matchName(base);
        found.push({
          name: f.name,
          base,
          blob,
          preview: URL.createObjectURL(blob),
          bookId,
          auto: !!bookId,
          status: bookId ? "matched" : "unmatched",
        });
      }
      setEntries(found);
      setFilter("all");
      const hits = found.filter((e) => e.bookId).length;
      if (!found.length) toast.error("No images found in that ZIP");
      else toast.success(`${found.length} images read · ${hits} matched automatically`);
    } catch (e: any) {
      toast.error(e?.message || "Could not read that ZIP");
    } finally {
      setReading(false);
    }
  };

  const takeFile = (f: File | undefined | null) => {
    if (!f) return;
    if (!/\.zip$/i.test(f.name)) { toast.error("Please choose a .zip file"); return; }
    onZip(f);
  };

  /** Upload one image and attach it — only when the book still has no cover. */
  const attach = async (entry: ZipEntry): Promise<string | null> => {
    if (!entry.bookId) return "No book selected";
    const book = bookById.get(entry.bookId);
    if (!book) return "Book not found";
    if (book.cover_url) return "Book already has a cover";
    const folder = book.library_id || "unassigned";
    const small = await compress(entry.blob);
    const path = `${folder}/${book.id}-${Date.now()}.jpg`;
    const up = await supabase.storage
      .from("book-covers")
      .upload(path, small, { upsert: true, contentType: "image/jpeg" });
    if (up.error) return up.error.message;
    const signed = await supabase.storage
      .from("book-covers")
      .createSignedUrl(path, 60 * 60 * 24 * 3650);
    if (signed.error || !signed.data?.signedUrl) return signed.error?.message || "Could not build image link";
    const { error } = await supabase
      .from("books")
      .update({ cover_url: signed.data.signedUrl, cover_reviewed_at: new Date().toISOString() } as any)
      .eq("id", book.id)
      .is("cover_url", null); // never overwrite an existing cover
    if (error) return error.message;
    return null;
  };

  const uploadAll = async () => {
    const targets = entries.filter((e) => e.bookId && e.status !== "done");
    if (!targets.length) { toast.error("Nothing matched to upload"); return; }
    setUploading(true);
    setProgress(0);
    let ok = 0;
    let n = 0;
    for (const entry of targets) {
      setEntries((prev) => prev.map((e) => (e.name === entry.name ? { ...e, status: "uploading" } : e)));
      const err = await attach(entry);
      setEntries((prev) =>
        prev.map((e) =>
          e.name === entry.name ? { ...e, status: err ? "error" : "done", message: err || undefined } : e,
        ),
      );
      if (!err) ok++;
      n++;
      setProgress(Math.round((n / targets.length) * 100));
    }
    setUploading(false);
    toast.success(`${ok} of ${targets.length} covers added`);
    qc.invalidateQueries({ queryKey: ["admin-books-no-cover"] });
    qc.invalidateQueries({ queryKey: ["admin-books-no-cover-count"] });
    qc.invalidateQueries({ queryKey: ["admin-enrich-catalog"] });
    qc.invalidateQueries({ queryKey: ["admin-enrich-count"] });
    qc.invalidateQueries({ queryKey: ["admin-books"] });
  };

  const updateCover = async (bookId: string, url: string) => {
    setBusy(bookId);
    try {
      const { error } = await supabase
        .from("books")
        .update({ cover_url: url, cover_reviewed_at: new Date().toISOString() } as any)
        .eq("id", bookId)
        .is("cover_url", null);
      if (error) throw error;
      toast.success("Cover added");
      qc.invalidateQueries({ queryKey: ["admin-books-no-cover"] });
      qc.invalidateQueries({ queryKey: ["admin-books-no-cover-count"] });
      qc.invalidateQueries({ queryKey: ["admin-enrich-catalog"] });
      qc.invalidateQueries({ queryKey: ["admin-enrich-count"] });
    } catch (e: any) {
      toast.error(e.message || "Could not add that cover");
    } finally {
      setBusy(null);
    }
  };

  const replaceCover = async (bookId: string, url: string) => {
    const nextUrl = url.trim();
    if (!nextUrl) return;
    setBusy(bookId);
    try {
      const { error } = await supabase
        .from("books")
        .update({ cover_url: nextUrl, cover_reviewed_at: new Date().toISOString() } as any)
        .eq("id", bookId);
      if (error) throw error;
      toast.success("Cover updated");
      qc.invalidateQueries({ queryKey: ["admin-enrich-catalog"] });
      qc.invalidateQueries({ queryKey: ["admin-enrich-count"] });
      qc.invalidateQueries({ queryKey: ["admin-books"] });
    } catch (e: any) {
      toast.error(e.message || "Could not update that cover");
    } finally {
      setBusy(null);
    }
  };

  const replaceCoverFile = async (book: BookRow, file: File) => {
    setBusy(book.id);
    try {
      const small = await compress(file);
      const folder = book.library_id || "unassigned";
      const path = `${folder}/${book.id}-${Date.now()}.jpg`;
      const up = await supabase.storage.from("book-covers").upload(path, small, {
        upsert: true,
        contentType: "image/jpeg",
      });
      if (up.error) throw up.error;
      const signed = await supabase.storage.from("book-covers").createSignedUrl(path, 60 * 60 * 24 * 3650);
      if (signed.error || !signed.data?.signedUrl) throw signed.error ?? new Error("Could not build image link");
      await replaceCover(book.id, signed.data.signedUrl);
    } catch (e: any) {
      toast.error(e.message || "Could not upload that cover");
      setBusy(null);
    }
  };

  const uploadOne = async (book: BookRow, file: File) => {
    setBusy(book.id);
    const err = await attach({
      name: file.name, base: file.name, blob: file, preview: "", bookId: book.id, auto: false, status: "matched",
    });
    setBusy(null);
    if (err) toast.error(err);
    else {
      toast.success("Cover added");
      qc.invalidateQueries({ queryKey: ["admin-books-no-cover"] });
      qc.invalidateQueries({ queryKey: ["admin-books-no-cover-count"] });
      qc.invalidateQueries({ queryKey: ["admin-enrich-catalog"] });
      qc.invalidateQueries({ queryKey: ["admin-enrich-count"] });
    }
  };


  const matchedCount = entries.filter((e) => e.bookId && e.status !== "done").length;
  const doneCount = entries.filter((e) => e.status === "done").length;
  const unmatchedCount = entries.filter((e) => !e.bookId).length;
  const errorCount = entries.filter((e) => e.status === "error").length;

  const visibleEntries = entries.filter((e) =>
    filter === "all" ? true
      : filter === "done" ? e.status === "done"
        : filter === "matched" ? !!e.bookId && e.status !== "done"
          : !e.bookId,
  );

  return (
    <div className="w-full min-w-0 space-y-5 overflow-x-clip">
      {/* Header */}
      <div className="glass-card rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-lg font-bold sm:text-xl">
              <ImageIcon className="h-5 w-5 text-primary" /> Enrich covers
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Drop a ZIP of cover images. Filenames are matched to book titles, Malayalam titles or shelf codes
              automatically — you can correct any match before uploading.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-[11px] font-semibold text-emerald-400">
            <ShieldCheck className="h-3.5 w-3.5" /> Existing covers are never replaced
          </span>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Stat label="Books without cover" value={missingCountLoading ? "…" : (missingCount ?? 0).toLocaleString()} />
          <Stat label="Ready to upload" value={matchedCount} tone="warn" />
          <Stat label="Added this session" value={doneCount} tone="good" />
          <Stat label="Needs a match" value={unmatchedCount} tone={unmatchedCount ? "bad" : "default"} />
        </div>
      </div>

      {/* Drop zone */}
      <div
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => { e.preventDefault(); setDragging(false); takeFile(e.dataTransfer.files?.[0]); }}
        className={`glass-card rounded-2xl border-2 border-dashed p-6 text-center transition ${
          dragging ? "border-primary bg-primary/5" : "border-border/60"
        }`}
      >
        <input
          ref={fileRef}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          onChange={(e) => { takeFile(e.target.files?.[0]); e.target.value = ""; }}
        />
        <FileArchive className="mx-auto h-8 w-8 text-primary/70" />
        <p className="mt-2 text-sm font-semibold">{zipName || "Drag a ZIP here"}</p>
        <p className="text-xs text-muted-foreground">JPG, PNG, WEBP or AVIF inside a .zip — any folder structure works</p>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <button
            onClick={() => fileRef.current?.click()}
            disabled={reading || uploading}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-border bg-background/50 px-4 py-2 text-sm font-medium hover:bg-surface-elevated disabled:opacity-50"
          >
            {reading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileArchive className="h-4 w-4" />}
            {zipName ? "Choose another ZIP" : "Choose ZIP"}
          </button>
          <button
            onClick={uploadAll}
            disabled={uploading || reading || !matchedCount}
            className="inline-flex cursor-pointer items-center gap-2 rounded-xl bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50"
          >
            {uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
            Upload {matchedCount || ""} matched
          </button>
          {entries.length > 0 && (
            <button
              onClick={() => { setEntries([]); setZipName(""); setProgress(0); }}
              disabled={uploading}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-xs text-muted-foreground hover:text-foreground disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" /> Clear
            </button>
          )}
        </div>

        {(uploading || (progress > 0 && progress < 100)) && (
          <div className="mx-auto mt-4 h-1.5 w-full max-w-md overflow-hidden rounded-full bg-surface">
            <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${progress}%` }} />
          </div>
        )}
      </div>

      {/* Review grid */}
      {entries.length > 0 && (
        <div className="glass-card rounded-2xl p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-bold">
              <Wand2 className="h-4 w-4 text-primary" /> Review matches
            </h3>
            <div className="flex flex-wrap gap-1.5 text-[11px]">
              {([
                ["all", `All ${entries.length}`],
                ["matched", `Matched ${matchedCount}`],
                ["unmatched", `Unmatched ${unmatchedCount}`],
                ["done", `Added ${doneCount}`],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setFilter(id)}
                  className={`cursor-pointer rounded-full px-3 py-1 font-medium transition ${
                    filter === id ? "bg-primary text-primary-foreground" : "bg-surface/60 text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {errorCount > 0 && (
            <p className="mt-2 text-[11px] text-rose-400">{errorCount} image{errorCount === 1 ? "" : "s"} could not be attached — see the notes below.</p>
          )}

          <div className="mt-3 grid max-h-[520px] gap-3 overflow-y-auto pr-1 sm:grid-cols-2 xl:grid-cols-3">
            {visibleEntries.map((e) => (
              <div
                key={e.name}
                className={`flex min-w-0 gap-3 rounded-xl border p-2 transition ${
                  e.status === "done" ? "border-emerald-500/40 bg-emerald-500/5"
                    : e.status === "error" ? "border-rose-500/40 bg-rose-500/5"
                      : e.bookId ? "border-border/60" : "border-amber-500/30 bg-amber-500/5"
                }`}
              >
                <SafeImage src={e.preview} alt={e.base} loading="lazy" className="h-20 w-14 shrink-0 rounded-md object-cover" fallback={<ImageIcon className="h-20 w-14 shrink-0 text-muted-foreground" />} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold" title={e.base}>{e.base}</p>
                  <select
                    value={e.bookId || ""}
                    disabled={e.status === "done" || e.status === "uploading"}
                    onChange={(ev) =>
                      setEntries((prev) =>
                        prev.map((x) =>
                          x.name === e.name
                            ? { ...x, bookId: ev.target.value || null, auto: false, status: ev.target.value ? "matched" : "unmatched" }
                            : x,
                        ),
                      )
                    }
                    className="mt-1 w-full max-w-full truncate rounded-md border border-border bg-background/50 px-2 py-1 text-[11px] disabled:opacity-60"
                  >
                    <option value="">— Pick a book —</option>
                    {books.slice(0, 1500).map((b) => (
                      <option key={b.id} value={b.id}>
                        {(b.title || b.title_ml || b.id.slice(0, 8)) + (b.shelf_code ? ` · ${b.shelf_code}` : "")}
                      </option>
                    ))}
                  </select>
                  <p
                    className={`mt-1 truncate text-[10px] ${
                      e.status === "done" ? "text-emerald-500"
                        : e.status === "error" ? "text-rose-500"
                          : "text-muted-foreground"
                    }`}
                  >
                    {e.status === "done" ? "Cover added"
                      : e.status === "error" ? e.message
                        : e.status === "uploading" ? "Uploading…"
                          : e.bookId ? (e.auto ? "Matched automatically" : "Matched manually")
                            : "Choose the matching book"}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Cover catalogue — every book, paged */}
      <div className="glass-card rounded-2xl p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            {([
              ["all", "All books"],
              ["missing", "Missing covers"],
              ["covered", "With covers"],
            ] as const).map(([id, label]) => (
              <Button
                key={id}
                size="sm"
                variant={coverFilter === id ? "default" : "outline"}
                onClick={() => setCoverFilter(id)}
              >
                {label}
              </Button>
            ))}
          </div>
          <span className="text-xs text-muted-foreground">
            {catalogBooks.length.toLocaleString()} of {(catalogTotal ?? catalogBooks.length).toLocaleString()} shown
          </span>
        </div>
        <div className="relative mt-3">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by title, author or shelf code..."
            className="w-full rounded-xl border border-border bg-background/50 py-2 pl-10 pr-4 text-sm outline-none focus:ring-2 focus:ring-primary/20"
          />
        </div>

        {catalogLoading ? (
          <BookLoaderPanel label="Finding books..." />
        ) : catalogBooks.length === 0 ? (
          <div className="py-10 text-center">
            <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-500/50" />
            <p className="text-sm text-muted-foreground">
              {coverFilter === "missing" ? "Every book here has a cover." : "No books match this search."}
            </p>
          </div>
        ) : (
          <>
            <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {catalogBooks.map((book) => (
                <BookCoverCard
                  key={book.id}
                  book={book}
                  busy={busy === book.id}
                  editable={!!book.cover_url}
                  onUrl={book.cover_url ? replaceCover : updateCover}
                  onFile={book.cover_url ? replaceCoverFile : uploadOne}
                />
              ))}
            </div>
            {hasNextPage && (
              <div className="mt-4 flex justify-center">
                <Button size="sm" variant="outline" onClick={() => fetchNextPage()} disabled={isFetchingNextPage}>
                  {isFetchingNextPage ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                  Load more books
                </Button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function BookCoverCard({
  book, busy, editable, onUrl, onFile,
}: {
  book: BookRow;
  busy: boolean;
  editable: boolean;
  onUrl: (id: string, url: string) => void;
  onFile: (book: BookRow, file: File) => void;
}) {
  const [url, setUrl] = useState("");
  const pick = useRef<HTMLInputElement | null>(null);

  return (
    <div className="flex flex-col rounded-xl border border-border/60 bg-background/30 p-3">
      <div className="flex min-w-0 flex-1 gap-3">
        {book.cover_url && (
          <SafeImage src={book.cover_url} bucket="book_covers" alt={`Cover of ${book.title || book.title_ml || "book"}`} loading="lazy" className="h-24 w-16 shrink-0 rounded-md object-cover" fallback={<ImageIcon className="h-24 w-16 shrink-0 text-muted-foreground" />} />
        )}
        <div className="min-w-0 flex-1">
        <h4 className="line-clamp-2 text-sm font-bold leading-tight">{book.title || book.title_ml}</h4>
        {book.title_ml && book.title && <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{book.title_ml}</p>}
        <p className="mt-1.5 line-clamp-1 text-[10px] font-semibold uppercase tracking-wider text-primary/70">
          {book.author}{book.shelf_code ? ` · ${book.shelf_code}` : ""}
        </p>
        </div>
      </div>

      <div className="mt-3 flex gap-2">
        <div className="relative min-w-0 flex-1">
          <Link2 className="absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder={editable ? "Paste replacement image link" : "Paste image link"}
            className="w-full rounded-lg border border-border bg-background/50 py-1.5 pl-7 pr-2 text-xs outline-none focus:border-primary"
            onKeyDown={(e) => { if (e.key === "Enter" && url) onUrl(book.id, url); }}
          />
        </div>
        <button
          disabled={busy || !url}
          onClick={() => onUrl(book.id, url)}
          className="cursor-pointer rounded-lg bg-primary px-2.5 text-xs font-medium text-primary-foreground hover:opacity-90 disabled:opacity-40"
        >
          Save
        </button>
        <input
          ref={pick}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) onFile(book, f); e.target.value = ""; }}
        />
        <button
          disabled={busy}
          onClick={() => pick.current?.click()}
          title="Upload an image"
          className="cursor-pointer rounded-lg border border-border p-1.5 hover:bg-surface-elevated disabled:opacity-40"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <UploadCloud className="h-4 w-4" />}
        </button>
      </div>
    </div>
  );
}
