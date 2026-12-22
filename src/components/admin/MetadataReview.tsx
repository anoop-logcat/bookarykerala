import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { readSnapshot, writeSnapshot } from "@/lib/offline-snapshot";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useMyLibraryScope } from "@/lib/admin";
import { lookupIsbn, searchDcTitle, cleanDescription, compareShelf, otherPublisherOf, OTHER_PUBLISHERS, type IsbnDetails } from "@/lib/isbn";
import { findStorePublisherMatch, lookupChinthaIsbn, searchOtherPublishers, searchPublisherTitles } from "@/lib/isbn-publishers.functions";
import { findDcMatch, fetchDcRecord, needsDcExtras, withDcExtras, extraDetails, type BookMatch, type FoundMetadata } from "@/lib/metadata-match";
import { REVIEW_FIELDS, enrichArea, metadataPatch, inMetadataQueue, groupCopies, titleGroupKey, type MetadataQueue, type EnrichArea, type ReviewField } from "@/lib/metadata-review";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SafeImage } from "@/components/SafeImage";
import { toast } from "sonner";

type Row = { id: string; title: string; title_ml: string | null; author: string; author_ml: string | null; library_id: string | null; created_at?: string; shelf_code?: string | null } & Record<ReviewField, string | number | null>;
type Result = BookMatch | "error";
type Meta = { sources: string[]; used: boolean; done: boolean };
const ALL_SOURCES = ["dc", "chintha", "mathrubhumi"];
const SOURCE_LABEL: Record<FoundMetadata["source"], string> = { "DC Books": "DC Books", "Chintha Publishers": "Chintha", "Mathrubhumi Books": "Mathrubhumi", "Google Books": "Google Books" };
const AREAS: { key: MetadataQueue; label: string }[] = [
  { key: "all", label: "All" }, { key: "found", label: "Data found" },
  { key: "exact", label: "Exact match" }, { key: "review", label: "Review" },
  { key: "missing", label: "Not found" }, { key: "used", label: "Used" }, { key: "done", label: "Done" },
];
type Sort = "newest" | "oldest" | "title" | "best" | "rack";
type Quality = "all" | "verified" | "review" | "conflict";
type SourceFilter = string;
const PUBLISHER_FILTERS = ["DC Books", "Chintha Publishers", "Mathrubhumi Books", ...OTHER_PUBLISHERS];
const publisherOfMatch = (f: FoundMetadata) => f.source === "Google Books" ? (otherPublisherOf(f.publisher) ?? f.publisher) : f.source;
const RANK = { verified: 3, review: 2, conflict: 1 } as const;
const BOOK_COLUMNS = "id,title,title_ml,author,author_ml,isbn,publisher,pages,published_year,language,genre,description,cover_url,library_id,created_at,shelf_code";

export function MetadataReview() {
  const scope = useMyLibraryScope();
  const scopeKey = scope === null ? "all" : scope.join(",");
  const qc = useQueryClient();
  const chintha = useServerFn(lookupChinthaIsbn);
  const titleSearch = useServerFn(searchPublisherTitles);
  const otherSearch = useServerFn(searchOtherPublishers);
  const storeMatch = useServerFn(findStorePublisherMatch);
  const [view, setView] = useState<"books" | "publisher">("publisher");
  const [layout, setLayout] = useState<"gallery" | "compact">("gallery");
  const [showSynopses, setShowSynopses] = useState(true);
  const route = getRouteApi("/admin");
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const area: MetadataQueue = AREAS.find(a => a.key === search.metaQueue)?.key ?? "found";
  const sort: Sort = (["newest", "oldest", "title", "best", "rack"] as const).find(v => v === search.metaSort) ?? "newest";
  const quality: Quality = (["all", "verified", "review", "conflict"] as const).find(v => v === search.metaQuality) ?? "all";
  const sourceFilter: SourceFilter = PUBLISHER_FILTERS.find(v => v === search.metaPublisher) ?? "all";
  const [query, setQueryText] = useState(search.metaSearch ?? "");
  const queryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const updateSearch = (patch: Partial<typeof search>) => { void navigate({ search: prev => ({ ...prev, ...patch }), replace: true, resetScroll: false }); };
  const setArea = (value: MetadataQueue) => updateSearch({ metaQueue: value, metaQuality: "all", metaPublisher: "all" });
  const setSort = (value: Sort) => updateSearch({ metaSort: value });
  const setQuality = (value: Quality) => updateSearch({ metaQuality: value });
  const setSourceFilter = (value: SourceFilter) => updateSearch({ metaPublisher: value });
  // The list filters as you type; the address bar is updated once typing pauses.
  const setQuery = (value: string) => { setQueryText(value); if (queryTimer.current) clearTimeout(queryTimer.current); queryTimer.current = setTimeout(() => updateSearch({ metaSearch: value }), 500); };
  useEffect(() => () => { if (queryTimer.current) clearTimeout(queryTimer.current); }, []);
  const [resultsVersion, setResultsVersion] = useState(0);
  const [limit, setLimit] = useState(50);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [scan, setScan] = useState<Record<string, Result>>({});
  const [meta, setMeta] = useState<Record<string, Meta>>({});
  const [running, setRunning] = useState(false);
  const [hasNewResults, setHasNewResults] = useState(false);
  const [restored, setRestored] = useState(false);
  const [page, setPage] = useState(0);
  const [book, setBook] = useState<Row | null>(null);
  const [term, setTerm] = useState("");
  const [candidate, setCandidate] = useState<IsbnDetails | null>(null);
  const [selected, setSelected] = useState<ReviewField[]>([]);
  const [verified, setVerified] = useState(false);
  // Background workers update these refs only. The visible state changes on restore, a staff action,
  // or Show new results, so an arriving match cannot reorder cards or interrupt a comparison.
  const scanRef = useRef<Record<string, Result>>({});
  const metaRef = useRef<Record<string, Meta>>({});
  // shared: results saved for all staff; extended: the backend also stores searched stores and Used/Done marks.
  const shared = useRef(true);
  const extended = useRef(true);
  const SCAN_KEY = `publisher-scan-v1:${scopeKey}`;
  const FLAGS_KEY = `enrich-flags-v2:${scopeKey}`;

  // Every book in this staff member's libraries, newest first. Loaded once per visit; saves patch it in place.
  const allBooks = useQuery({
    queryKey: ["metadata-review-all", scope],
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    queryFn: async () => {
      if (scope !== null && !scope.length) return [] as Row[];
      const out: Row[] = [];
      for (let from = 0; ; from += 1000) {
        let q = supabase.from("books").select(BOOK_COLUMNS).order("created_at", { ascending: false }).order("id").range(from, from + 999);
        if (scope !== null) q = q.in("library_id", scope);
        const { data, error } = await q;
        if (error) throw new Error("Could not load the catalogue for checking.");
        out.push(...(data as unknown as Row[]));
        if (!data || data.length < 1000) break;
      }
      return out;
    },
  });
  const rowsRef = useRef<Row[]>([]);
  rowsRef.current = allBooks.data ?? [];
  // Copies of one title (same title and writer, any library) are reviewed once and saved together.
  const groups = useMemo(() => groupCopies(allBooks.data ?? []), [allBooks.data]);
  const groupOf = useMemo(() => { const m = new Map<string, Row[]>(); for (const g of groups.values()) for (const r of g) m.set(r.id, g); return m; }, [groups]);
  const groupOfRef = useRef(groupOf); groupOfRef.current = groupOf;
  const copiesOf = (row: Row) => groupOfRef.current.get(row.id) ?? [row];
  const catalogue = useQuery({
    queryKey: ["metadata-review-books", scope, page],
    enabled: view === "books",
    staleTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      if (scope !== null && !scope.length) return [];
      let q = supabase.from("books").select(BOOK_COLUMNS).order("created_at", { ascending: false }).order("id").range(page * 50, page * 50 + 49);
      if (scope !== null) q = q.in("library_id", scope);
      const { data, error } = await q;
      if (error) throw new Error("Could not load metadata. On bookary.in, confirm the ISBN column script has been run.");
      return data as unknown as Row[];
    },
  });
  function patchRows(ids: string | string[], patch: Partial<Row>) {
    const set = new Set(Array.isArray(ids) ? ids : [ids]);
    const fix = (rows?: Row[]) => rows?.map(r => (set.has(r.id) ? { ...r, ...patch } : r));
    rowsRef.current = fix(rowsRef.current) ?? [];
    qc.setQueryData<Row[]>(["metadata-review-all", scope], fix);
    qc.setQueryData<Row[]>(["metadata-review-books", scope, page], fix);
  }

  // Restore earlier results once per visit. Shared results first, then this device's copy.
  // A book with no result of its own reuses the result of a book with the same title and writer in any library.
  const loadedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!allBooks.isSuccess || loadedFor.current === scopeKey) return;
    loadedFor.current = scopeKey;
    const rows = rowsRef.current;
    let live = true;
    let finished = false;
    void (async () => {
      const next: Record<string, Result> = {};
      const nextMeta: Record<string, Meta> = {};
      const sigs = new Map(rows.map(r => [r.id, signature(r)]));
      const bySig = new Map<string, { r: Result; m: Meta }>();
      try {
        for (let from = 0; ; from += 1000) {
          const cols = extended.current ? "book_id,signature,status,found,sources,used_at,done_at" : "book_id,signature,status,found";
          const res = await supabase.from("book_metadata_matches").select(cols).order("book_id").range(from, from + 999);
          if (res.error && extended.current) { extended.current = false; from -= 1000; continue; }
          if (res.error) throw res.error;
          const data = (res.data ?? []) as unknown as { book_id: string; signature: string; status: string; found: unknown; sources?: string[]; used_at?: string | null; done_at?: string | null }[];
          for (const m of data) {
            const r: Result = m.status === "none" || !m.found ? null : { status: m.status as NonNullable<BookMatch>["status"], found: m.found as FoundMetadata };
            const mm: Meta = { sources: m.sources ?? ["dc"], used: !!m.used_at, done: !!m.done_at };
            const prev = bySig.get(m.signature);
            if (r && (!prev || !prev.r)) bySig.set(m.signature, { r, m: { ...mm, used: false, done: false } });
            else if (!prev) bySig.set(m.signature, { r, m: { ...mm, used: false, done: false } });
            if (sigs.get(m.book_id) !== m.signature) continue;
            next[m.book_id] = r; nextMeta[m.book_id] = mm;
          }
          if (data.length < 1000) break;
        }
      } catch {
        shared.current = false; extended.current = false;
        const saved = await readSnapshot<Record<string, { sig: string; r: BookMatch }>>(SCAN_KEY);
        for (const row of rows) { const v = saved?.[row.id]; if (v && v.sig === signature(row)) { next[row.id] = v.r; nextMeta[row.id] = { sources: ["dc"], used: false, done: false }; } }
      }
      for (const row of rows) {
        if (row.id in next) continue;
        const twin = bySig.get(signature(row));
        if (twin) { next[row.id] = twin.r; nextMeta[row.id] = twin.m; }
      }
      if (!extended.current) {
        const flags = await readSnapshot<Record<string, { used?: boolean; done?: boolean }>>(FLAGS_KEY);
        for (const [id, f] of Object.entries(flags ?? {})) nextMeta[id] = { ...(nextMeta[id] ?? { sources: ["dc"], used: false, done: false }), used: !!f.used, done: !!f.done };
      }
      if (!live) return;
      scanRef.current = { ...scanRef.current, ...next }; metaRef.current = { ...metaRef.current, ...nextMeta };
      setScan(scanRef.current); setMeta(metaRef.current);
      finished = true;
      setRestored(true);
    })();
    return () => { live = false; if (!finished && loadedFor.current === scopeKey) loadedFor.current = null; };
  }, [allBooks.isSuccess, scopeKey, SCAN_KEY, FLAGS_KEY, resultsVersion]);

  const complete = (id: string) => {
    const r = scanRef.current[id];
    if (r === undefined || r === "error") return false;
    if (r || !extended.current) return true; // without the shared sources column, only DC Books is checked automatically
    return ALL_SOURCES.every(s => (metaRef.current[id]?.sources ?? []).includes(s));
  };
  const storeTried = useRef(new Set<string>());

  // Check remaining books automatically, newest first: DC Books, then Chintha and Mathrubhumi for books DC does not have.
  useEffect(() => {
    if (view !== "publisher" || !running || !restored) return;
    const rows = rowsRef.current;
    const seen = new Set<string>();
    const todo = rows.filter(r => { if (complete(r.id) || storeTried.current.has(r.id)) return false; const k = titleGroupKey(r); if (seen.has(k)) return false; seen.add(k); return true; });
    if (!todo.length) return;
    const ctrl = new AbortController();
    let next = 0;
    let pending: Record<string, unknown>[] = [];
    const persist = () => {
      if (shared.current) {
        const batch = pending; pending = [];
        if (batch.length) void supabase.from("book_metadata_matches").upsert(batch as never).then(({ error }) => { if (error) shared.current = false; });
        return;
      }
      const keep: Record<string, { sig: string; r: BookMatch }> = {};
      for (const row of rowsRef.current) { const r = scanRef.current[row.id]; if (r !== undefined && r !== "error") keep[row.id] = { sig: signature(row), r }; }
      void writeSnapshot(SCAN_KEY, keep);
    };
    const worker = async () => {
      while (!ctrl.signal.aborted && next < todo.length) {
        const row = todo[next++];
        if (!row) break;
        const prior = scanRef.current[row.id];
        let result: Result = prior === undefined ? "error" : prior;
        const sources = new Set(metaRef.current[row.id]?.sources ?? []);
        try {
          if (prior === undefined || prior === "error") { result = await findDcMatch(row, ctrl.signal); sources.add("dc"); }
          if (result === null && !ctrl.signal.aborted) {
            storeTried.current.add(row.id);
            result = await storeMatch({ data: { title: row.title, title_ml: row.title_ml, author: row.author, author_ml: row.author_ml } });
            sources.add("chintha"); sources.add("mathrubhumi");
          }
        } catch { if (!sources.has("dc")) result = "error"; }
        if (ctrl.signal.aborted) return;
        // The result is shared by every copy of this title that is not finished yet.
        const copies = copiesOf(row).filter(c => c.id === row.id || !complete(c.id));
        for (const c of copies) {
          const cur = metaRef.current[c.id];
          const m: Meta = { used: cur?.used ?? false, done: cur?.done ?? false, sources: [...new Set([...(cur?.sources ?? []), ...sources])] };
          scanRef.current = { ...scanRef.current, [c.id]: result }; metaRef.current = { ...metaRef.current, [c.id]: m };
          if (result !== "error") {
            const base = { book_id: c.id, signature: signature(c), status: result ? result.status : "none", found: result ? result.found : null, checked_at: new Date().toISOString() };
            pending.push(extended.current ? { ...base, sources: m.sources } : base);
          }
        }
        setHasNewResults(true);
        if (pending.length >= 10) persist();
      }
    };
    void Promise.all(Array.from({ length: 4 }, worker)).then(() => { if (!ctrl.signal.aborted) persist(); });
    return () => { ctrl.abort(); persist(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, running, restored, SCAN_KEY]);

  // Matches saved before genre, edition, format, binding and price were read get them quietly; nothing moves in the list.
  const extrasTried = useRef(new Set<string>());
  useEffect(() => {
    if (!restored) return;
    const byUrl = new Map<string, string[]>();
    for (const [id, r] of Object.entries(scanRef.current)) {
      if (!r || r === "error" || !needsDcExtras(r.found) || extrasTried.current.has(r.found.url)) continue;
      const ids = byUrl.get(r.found.url); if (ids) ids.push(id); else byUrl.set(r.found.url, [id]);
    }
    const todo = [...byUrl.entries()];
    if (!todo.length) return;
    const ctrl = new AbortController();
    let next = 0;
    const worker = async () => {
      while (!ctrl.signal.aborted && next < todo.length) {
        const item = todo[next++];
        if (!item) break;
        const [url, ids] = item;
        extrasTried.current.add(url);
        const fresh = await fetchDcRecord(url, ctrl.signal).catch(() => null);
        if (!fresh || ctrl.signal.aborted) continue;
        const state = { ...scanRef.current };
        let found: FoundMetadata | null = null;
        for (const id of ids) { const r = state[id]; if (r && r !== "error") { found = withDcExtras(r.found, fresh); state[id] = { ...r, found }; } }
        scanRef.current = state;
        setHasNewResults(true);
        if (found && shared.current) void supabase.from("book_metadata_matches").update({ found } as never).in("book_id", ids).then(() => undefined);
      }
    };
    void Promise.all(Array.from({ length: 4 }, worker));
    return () => { ctrl.abort(); };
  }, [restored]);

  // Used / Done marks are shared with all staff where the backend supports it, otherwise kept on this device.
  function setFlag(picked: string[], flag: "used" | "done", value: boolean) {
    // Marks apply to every copy of the title; a copy without its own result shares the picked copy's.
    const origin = new Map<string, string>();
    for (const id of picked) for (const c of groupOfRef.current.get(id) ?? [{ id }]) if (!origin.has(c.id)) origin.set(c.id, id);
    const ids = [...origin.keys()];
    const nextMeta = { ...metaRef.current };
    const changed: Record<string, Meta> = {};
    for (const id of ids) {
      const updated: Meta = { ...(nextMeta[id] ?? { sources: [], used: false, done: false }), [flag]: value };
      nextMeta[id] = updated;
      changed[id] = updated;
    }
    metaRef.current = nextMeta;
    // Apply only the marks chosen by staff; unrelated background results remain waiting.
    setMeta(current => ({ ...current, ...changed }));
    if (shared.current && extended.current) {
      const stamp = value ? new Date().toISOString() : null;
      const rowsById = new Map(rowsRef.current.map(r => [r.id, r]));
      const payload = ids.flatMap(id => {
        const row = rowsById.get(id); if (!row) return [];
        const r = scanRef.current[id] ?? scanRef.current[origin.get(id) ?? id];
        return [{ book_id: id, signature: signature(row), status: r && r !== "error" ? r.status : "none", found: r && r !== "error" ? r.found : null, sources: nextMeta[id]?.sources ?? [], [`${flag}_at`]: stamp }];
      });
      if (payload.length) void supabase.from("book_metadata_matches").upsert(payload as never).then(({ error }) => { if (error) toast.error("Could not share this change with other staff. It is kept on this screen."); });
    } else {
      const flags: Record<string, { used?: boolean; done?: boolean }> = {};
      for (const [id, m] of Object.entries(nextMeta)) if (m.used || m.done) flags[id] = { used: m.used, done: m.done };
      void writeSnapshot(FLAGS_KEY, flags);
    }
  }

  const lookup = useMutation({
    mutationFn: async ({ mode, value }: { mode: "title" | "chintha" | "mathrubhumi" | "isbn" | "other"; value: string }) => {
      if (mode === "other") return otherSearch({ data: { title: value } });
      if (mode === "title") return searchDcTitle(value);
      if (mode === "chintha" || mode === "mathrubhumi") return titleSearch({ data: { title: value, source: mode } });
      const result = await lookupIsbn(value, undefined, { chintha: code => chintha({ data: { isbn: code } }) });
      if (!result.details) throw new Error(result.message);
      return [result.details];
    },
  });
  const save = useMutation({
    mutationFn: async () => {
      if (!book || !candidate || !verified) throw new Error("Verify the edition before saving.");
      const patch = metadataPatch(candidate, selected);
      if (!Object.keys(patch).length) throw new Error("Choose at least one supplied field.");
      // Compare the original fields to avoid overwriting another staff member's edits.
      // A cover chosen from verified publisher data counts as staff-reviewed, so readers can see it.
      const update = patch.cover_url ? { ...patch, cover_reviewed_at: new Date().toISOString() } : patch;
      // Every copy of the title gets the same chosen fields, each guarded by its own current values.
      const copies = copiesOf(book);
      const ids: string[] = [];
      for (const copy of copies) {
        let q = supabase.from("books").update(update).eq("id", copy.id);
        for (const key of Object.keys(patch) as ReviewField[]) q = copy[key] == null ? q.is(key, null) : q.eq(key, copy[key]);
        const { data, error } = await q.select("id");
        if (error && copy.id === book.id) throw new Error("Could not save. Check your library permissions and try again.");
        if (data?.length) ids.push(copy.id);
      }
      if (!ids.length) throw new Error("This book changed or is no longer editable. Reopen it and compare again.");
      return { ids, total: copies.length, patch: patch as Partial<Row> };
    },
    onSuccess: ({ ids, total, patch }) => {
      toast.success(total > 1 ? `Saved to ${ids.length} of ${total} copies · moved to Used` : "Saved · moved to Used");
      patchRows(ids, patch); setFlag(ids, "used", true);
      const next = advanceRef.current; advanceRef.current = null;
      if (next) openRow(next); else closeCompare(true);
    },
  });
  const batch = useMutation({
    mutationFn: async (ids: string[]) => {
      let ok = 0;
      const rowsById = new Map(rowsRef.current.map(r => [r.id, r]));
      for (const id of ids) {
        const rep = rowsById.get(id); const m = scan[id];
        if (!rep || !m || m === "error" || !inMetadataQueue("exact", areaOf.get(id) ?? "waiting", m.status)) continue;
        const details = toDetails(m.found);
        let filled = false;
        // Fill each copy's own empty fields so no copy loses data it already has.
        for (const row of copiesOf(rep)) {
          const fields = REVIEW_FIELDS.filter(([key, , src]) => details[src] && (row[key] == null || row[key] === "")).map(([key]) => key);
          let patch: ReturnType<typeof metadataPatch>;
          try { patch = metadataPatch(details, fields); } catch { continue; }
          if (!Object.keys(patch).length) { filled = true; continue; }
          const update = patch.cover_url ? { ...patch, cover_reviewed_at: new Date().toISOString() } : patch;
          let q = supabase.from("books").update(update).eq("id", row.id);
          for (const key of Object.keys(patch) as ReviewField[]) q = row[key] === "" ? q.eq(key, "") : q.is(key, null);
          const { data } = await q.select("id");
          if (data?.length) { patchRows(row.id, patch as Partial<Row>); filled = true; }
        }
        if (filled) { setFlag([id], "used", true); ok++; }
      }
      return { ok, total: ids.length };
    },
    onSuccess: ({ ok, total }) => { toast.success(`${ok} of ${total} titles filled · moved to Used`); setPicked(new Set()); },
  });
  const busy = lookup.isPending || save.isPending;
  // Continuous review: the list on screen is the queue; the next book is chosen before saving
  // because a saved book moves to Used and leaves the list.
  const queueRef = useRef<Row[]>([]);
  const advanceRef = useRef<Row | null>(null);
  function neighbour(step: 1 | -1): Row | null {
    if (!book) return null;
    const q = queueRef.current; const i = q.findIndex(r => r.id === book.id);
    if (i < 0) return null;
    return q[i + step] ?? null;
  }
  function openRow(row: Row) {
    const m = scan[row.id];
    if (m && m !== "error" && m.found) applyFound(row, m); else open(row);
  }
  function preset(kind: "empty" | "all" | "none") {
    if (!book || !candidate) return;
    if (kind === "none") return setSelected([]);
    setSelected(REVIEW_FIELDS.filter(([key, , src]) => candidate[src] && (kind === "all" || book[key] == null || book[key] === "")).map(([key]) => key));
  }
  function closeCompare(force = false) { if (busy && !force) return; setBook(null); setCandidate(null); setSelected([]); setVerified(false); }
  function choose(details: IsbnDetails) { setCandidate(details); setSelected([]); setVerified(false); save.reset(); }
  function open(row: Row) { setBook(row); setTerm(row.title_ml || row.title); setCandidate(null); setSelected([]); setVerified(false); lookup.reset(); save.reset(); }
  function applyFound(row: Row, match: NonNullable<BookMatch>) {
    open(row);
    const details = toDetails(match.found);
    setCandidate(details);
    // Pre-tick fields that are empty in Bookary and supplied by the publisher; staff can change any of them.
    setSelected(REVIEW_FIELDS.filter(([key, , src]) => details[src] && (row[key] == null || row[key] === "")).map(([key]) => key));
    setVerified(match.status === "verified");
  }

  const allRows = allBooks.data ?? [];
  // `scan` and `meta` are read through state so the lists update as results arrive.
  const areaOf = useMemo(() => {
    const out = new Map<string, EnrichArea>();
    for (const r of allRows) {
      const res = scan[r.id]; const m = meta[r.id];
      const done = res !== undefined && res !== "error" && (res !== null || !extended.current || ALL_SOURCES.every(s => (m?.sources ?? []).includes(s)));
      out.set(r.id, enrichArea(r, res, { complete: done, ...(m?.used ? { used: true } : {}), ...(m?.done ? { done: true } : {}) }));
    }
    return out;
  }, [allRows, scan, meta]);
  // One entry per title: the copy that still needs the most work stands for all copies.
  const reps = useMemo(() => [...groups.values()].map(g => g.length === 1 ? g[0]! : g.reduce((best, r) => {
    const pa = AREA_PRIORITY[areaOf.get(r.id) ?? "waiting"]; const pb = AREA_PRIORITY[areaOf.get(best.id) ?? "waiting"];
    return pa > pb || (pa === pb && rankOf(scan[r.id]) > rankOf(scan[best.id])) ? r : best;
  })), [groups, areaOf, scan]);
  const counts = useMemo(() => {
    const c: Record<EnrichArea | MetadataQueue | "stores", number> = { all: reps.length, exact: 0, review: 0, waiting: 0, found: 0, missing: 0, used: 0, done: 0, stores: 0 };
    for (const r of reps) {
      const id = r.id; const a = areaOf.get(id) ?? "waiting";
      c[a]++;
      const result = scan[id];
      const status = result && result !== "error" ? result.status : undefined;
      if (inMetadataQueue("exact", a, status)) c.exact++;
      if (inMetadataQueue("review", a, status)) c.review++;
      if (a === "missing" && extended.current && !ALL_SOURCES.every(x => (meta[id]?.sources ?? []).includes(x))) c.stores++;
    }
    return c;
  }, [areaOf, meta, scan, reps]);
  const needle = query.trim().toLowerCase();
  const filtered = useMemo(() => {
    const list = reps.filter(r => {
      const res = scan[r.id]; const f = res && res !== "error" ? res : null;
      if (!inMetadataQueue(area, areaOf.get(r.id) ?? "waiting", f?.status)) return false;
      if (quality !== "all" && f?.status !== quality) return false;
      if (sourceFilter !== "all" && (!f || publisherOfMatch(f.found) !== sourceFilter)) return false;
      if (needle && !copiesOf(r).some(c => [c.title, c.title_ml, c.author, c.author_ml, String(c.isbn ?? ""), c.shelf_code].some(v => (v ?? "").toLowerCase().includes(needle)))) return false;
      return true;
    });
    if (sort === "oldest") list.reverse();
    else if (sort === "title") list.sort((a, b) => (a.title_ml || a.title).localeCompare(b.title_ml || b.title, "ml"));
    else if (sort === "rack") list.sort((a, b) => compareShelf(racksOf(copiesOf(a))[0] ?? null, racksOf(copiesOf(b))[0] ?? null));
    else if (sort === "best") list.sort((a, b) => rankOf(scan[b.id]) - rankOf(scan[a.id]));
    return list;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reps, areaOf, area, scan, quality, sourceFilter, needle, sort]);
  const shown = filtered.slice(0, limit);
  // Book list: one line per title in this batch, so copies are compared and saved together.
  const bookList = (catalogue.data ?? []).filter((r, i, all) => all.findIndex(o => titleGroupKey(o) === titleGroupKey(r)) === i);
  queueRef.current = view === "books" ? bookList : filtered;
  const total = reps.length;
  const checked = total - counts.waiting - counts.stores;
  const activeQueue = area === "found" || area === "exact" || area === "review" || area === "all" || area === "missing";
  const pickable = (r: Row) => activeQueue && !["used", "done", "waiting"].includes(areaOf.get(r.id) ?? "waiting");
  const togglePick = (id: string) => setPicked(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const resetList = () => { setLimit(50); setPicked(new Set()); };
  const showNewResults = () => {
    setRunning(false);
    setScan({ ...scanRef.current });
    setMeta({ ...metaRef.current });
    setHasNewResults(false);
  };

  return <section aria-label="Book metadata comparison" className="rounded-xl border border-border p-4 space-y-4">
    <div><h2 className="text-lg font-semibold">Metadata</h2><p className="text-sm text-muted-foreground">Check every book against DC Books, Chintha, Mathrubhumi and other Kerala publishers (through Google Books). Publisher searches run only when you press Resume. Background results never change the cards until you press Show new results. No book details change until you choose. Saved data moves to Used; reviewed books can be marked Done.</p></div>
    <div role="tablist" aria-label="Metadata view" className="flex flex-wrap gap-2">
      <Button role="tab" aria-selected={view === "publisher"} variant={view === "publisher" ? "default" : "outline"} onClick={() => setView("publisher")}>Publisher data</Button>
      <Button role="tab" aria-selected={view === "publisher" && area === "exact" && layout === "gallery"} variant={view === "publisher" && area === "exact" && layout === "gallery" ? "default" : "outline"} onClick={() => { setView("publisher"); setArea("exact"); setLayout("gallery"); setShowSynopses(true); resetList(); }}>Exact Match Cover Gallery</Button>
      <Button role="tab" aria-selected={view === "books"} variant={view === "books" ? "default" : "outline"} onClick={() => setView("books")}>Book list</Button>
    </div>
    {view === "publisher" && <>
      {allBooks.isPending && <p role="status">Loading all books…</p>}
      {allBooks.isError && <p role="alert">{allBooks.error.message}</p>}
      {allBooks.isSuccess && !restored && <p role="status">Loading saved publisher results…</p>}
      {restored && total > 0 && <>
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
          <p role="status" className="min-w-0 text-sm text-muted-foreground">{checked < total ? `${running ? "Checking" : "Paused at"} ${checked} of ${total} titles` : `Checked all ${total} titles (${allRows.length} books)`}{counts.stores ? ` · ${counts.stores} not in DC Books still to check at Chintha and Mathrubhumi` : ""}</p>
          {checked < total && <Button size="sm" variant="outline" className="shrink-0" onClick={() => setRunning(r => !r)}>{running ? "Pause" : "Resume"}</Button>}
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-[width]" style={{ width: `${total ? (checked / total) * 100 : 0}%` }} /></div>
        {!extended.current && <p className="text-xs text-muted-foreground">This database checks DC Books only and keeps Used/Done marks on this device. Run own-backend-metadata-matches-v2.sql to add Chintha, Mathrubhumi and shared marks.</p>}
        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <Button size="sm" variant="outline" onClick={() => { setRunning(false); setHasNewResults(false); setRestored(false); loadedFor.current = null; setResultsVersion(v => v + 1); }}>Load latest saved results</Button>
          <span>Exact match means matching title and writer, not a confirmed edition. Review the edition before filling.</span>
        </div>
        <div className="grid min-h-8 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-xs">
          <p role="status" className="truncate text-muted-foreground">{hasNewResults ? "New results ready — your list is unchanged." : "Background results wait here; your list stays still."}</p>
          <Button size="sm" variant="outline" disabled={!hasNewResults} onClick={showNewResults}>Show new results</Button>
        </div>
        <div role="tablist" aria-label="Metadata progress" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {AREAS.map(a => <Button key={a.key} role="tab" aria-selected={area === a.key} size="sm" variant={area === a.key ? "default" : "outline"} onClick={() => { setArea(a.key); resetList(); }}>{a.label} ({counts[a.key]})</Button>)}
        </div>
        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
          <input aria-label="Search title or writer" placeholder="Search title, writer or ISBN" value={query} onChange={e => { setQuery(e.target.value); resetList(); }} className="min-w-0 rounded-lg border border-border bg-background px-3 py-2 text-sm" />
          <select aria-label="Sort" value={sort} onChange={e => { setSort(e.target.value as Sort); resetList(); }} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
            <option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="title">Title A–Z</option><option value="best">Best match first</option><option value="rack">Rack number</option>
          </select>
          {(area !== "missing") && <>
            <select aria-label="Match quality" value={quality} onChange={e => { setQuality(e.target.value as Quality); resetList(); }} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
              <option value="all">All matches</option><option value="verified">Exact title and writer</option><option value="review">Needs review</option><option value="conflict">Different writer</option>
            </select>
            <select aria-label="Publisher" value={sourceFilter} onChange={e => { setSourceFilter(e.target.value as SourceFilter); resetList(); }} className="rounded-lg border border-border bg-background px-3 py-2 text-sm">
              <option value="all">All publishers</option><option value="DC Books">DC Books</option><option value="Chintha Publishers">Chintha</option><option value="Mathrubhumi Books">Mathrubhumi</option>{OTHER_PUBLISHERS.map(p => <option key={p} value={p}>{p}</option>)}
            </select>
          </>}
        </div>
        {activeQueue && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2 text-sm">
          <span className="text-muted-foreground">{picked.size} selected</span>
          <Button size="sm" variant="outline" onClick={() => setPicked(new Set(filtered.filter(r => { const m = scan[r.id]; return pickable(r) && m && m !== "error" && m.status === "verified"; }).map(r => r.id)))}>Select exact matches</Button>
          <Button size="sm" variant="outline" onClick={() => setPicked(new Set(shown.filter(pickable).map(r => r.id)))}>Select shown</Button>
          {picked.size > 0 && <Button size="sm" variant="ghost" onClick={() => setPicked(new Set())}>Clear</Button>}
          <Button size="sm" disabled={!picked.size || batch.isPending || [...picked].some(id => areaOf.get(id) !== "found" || (scan[id] && scan[id] !== "error" ? scan[id].status : "") !== "verified")} onClick={() => batch.mutate([...picked])}>{batch.isPending ? "Filling…" : `Fill empty fields for ${picked.size}`}</Button>
          <Button size="sm" variant="outline" disabled={!picked.size} onClick={() => { setFlag([...picked], "done", true); setPicked(new Set()); }}>Mark done</Button>
          <p className="basis-full text-xs text-muted-foreground">Batch fill is available only for exact title-and-writer matches. Select review candidates individually in Compare; existing fields are kept.</p>
        </div>}
        <p className="text-xs text-muted-foreground">Showing {Math.min(limit, filtered.length)} of {filtered.length}{counts.waiting ? ` · ${counts.waiting} waiting to be checked` : ""}</p>
        <div className="flex flex-wrap items-center gap-2" aria-label="Comparison display">
          <Button size="sm" variant={layout === "gallery" ? "default" : "outline"} aria-pressed={layout === "gallery"} onClick={() => setLayout("gallery")}>Cover gallery</Button>
          <Button size="sm" variant={layout === "compact" ? "default" : "outline"} aria-pressed={layout === "compact"} onClick={() => setLayout("compact")}>Compact list</Button>
          <Button size="sm" variant="outline" aria-pressed={showSynopses} onClick={() => setShowSynopses(v => !v)}>{showSynopses ? "Hide synopses" : "Show synopses"}</Button>
          <p className="basis-full text-xs text-muted-foreground">Current and publisher values appear side by side. Highlighted fields differ. Choose Review &amp; select fields to decide what to save; nothing is applied from this gallery.</p>
        </div>
        <div className={layout === "gallery" ? "grid items-start gap-4 xl:grid-cols-2" : "space-y-3"}>{shown.map(row => <FoundRow key={row.id} row={row} copies={copiesOf(row)} match={scan[row.id]} area={areaOf.get(row.id) ?? "waiting"} gallery={layout === "gallery"} showSynopses={showSynopses} storesPending={scan[row.id] === null && extended.current && !ALL_SOURCES.every(x => (meta[row.id]?.sources ?? []).includes(x))} onUse={m => applyFound(row, m)} onCompare={() => openRow(row)} picked={pickable(row) ? picked.has(row.id) : undefined} onPick={() => togglePick(row.id)} onUndo={() => setFlag([row.id], areaOf.get(row.id) === "used" ? "used" : "done", false)} onDone={() => setFlag([row.id], "done", true)} />)}</div>
        {shown.length === 0 && <p className="text-sm text-muted-foreground">No books here yet.</p>}
        {filtered.length > limit && <Button variant="outline" onClick={() => setLimit(l => l + 50)}>Show 50 more ({filtered.length - limit} left)</Button>}
      </>}
    </>}
    {view === "books" && catalogue.isPending && <p role="status">Loading newest books…</p>}
    {view === "books" && catalogue.isError && <p role="alert">{catalogue.error.message}</p>}
    {view === "books" && <div className="max-h-80 overflow-y-auto divide-y divide-border">{bookList.map(row => <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-3"><div className="min-w-0"><p className="truncate font-medium">{row.title_ml || row.title}</p><p className="text-xs text-muted-foreground">{row.author} · ISBN {row.isbn || "not recorded"}<CopiesLine copies={copiesOf(row)} /></p></div><Button variant="outline" onClick={() => open(row)}>Compare</Button></div>)}</div>}
    {view === "books" && catalogue.data?.length === 0 && <p>No books in this batch.</p>}
    {view === "books" && <div className="flex items-center gap-3"><Button variant="outline" disabled={page === 0 || catalogue.isFetching} onClick={() => setPage(p => p - 1)}>Previous 50</Button><span className="text-xs">Batch {page + 1}</span><Button variant="outline" disabled={catalogue.data?.length !== 50 || catalogue.isFetching} onClick={() => setPage(p => p + 1)}>Next 50</Button></div>}

    <Dialog open={!!book} onOpenChange={o => { if (!o) closeCompare(); }}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        {book && <>
          <DialogHeader>
            <DialogTitle>{book.title_ml || book.title}</DialogTitle>
            <DialogDescription>{book.author}{(() => { const q = queueRef.current; const i = q.findIndex(r => r.id === book.id); return i >= 0 ? ` · Book ${i + 1} of ${q.length}` : ""; })()}</DialogDescription>
            <div className="flex flex-wrap gap-2 pt-2">
              <Button size="sm" variant="outline" disabled={busy || !neighbour(-1)} onClick={() => { const r = neighbour(-1); if (r) openRow(r); }}>← Previous</Button>
              <Button size="sm" variant="outline" disabled={busy || !neighbour(1)} onClick={() => { const r = neighbour(1); if (r) openRow(r); }}>Skip →</Button>
              <Button size="sm" variant="outline" disabled={busy} onClick={() => { const r = neighbour(1); setFlag([book.id], "done", true); if (r) openRow(r); else closeCompare(); }}>Mark done &amp; next</Button>
            </div>
          </DialogHeader>
          <div className="space-y-4">
            <CurrentCard book={book} copies={copiesOf(book)} />
            <label className="block text-sm">Publisher title search or ISBN<input aria-label="Publisher title search or ISBN" value={term} disabled={busy} onChange={e => { setTerm(e.target.value); lookup.reset(); setCandidate(null); }} className="mt-1 block w-full rounded-lg border border-border bg-background px-3 py-2" /></label>
            <div className="flex flex-wrap gap-2">
              <Button disabled={busy || !term.trim()} onClick={() => { setCandidate(null); lookup.mutate({ mode: "title", value: term }); }}>Search DC Books</Button>
              <Button variant="outline" disabled={busy || !term.trim()} onClick={() => { setCandidate(null); lookup.mutate({ mode: "chintha", value: term }); }}>Search Chintha</Button>
              <Button variant="outline" disabled={busy || !term.trim()} onClick={() => { setCandidate(null); lookup.mutate({ mode: "mathrubhumi", value: term }); }}>Search Mathrubhumi</Button>
              <Button variant="outline" disabled={busy || !term.trim()} onClick={() => { setCandidate(null); lookup.mutate({ mode: "other", value: term }); }}>Search other publishers</Button>
              <Button variant="outline" disabled={busy || !term.trim()} onClick={() => { setCandidate(null); lookup.mutate({ mode: "isbn", value: term }); }}>Look up ISBN</Button>
            </div>
            <p className="text-xs text-muted-foreground">ISBN: DC Books, Chintha, Open Library and Google Books. Mathrubhumi and Chintha list no writer. "Other publishers" covers Don, Green, Current, NBS, Lipi, Manorama, Kerala Sahitya Akademi and more through Google Books, so only titles listed there appear. Search results are not verified matches.</p>
            {lookup.isPending && <p role="status">Searching publisher catalogue…</p>}
            {lookup.isError && <p role="alert" className="text-destructive">{lookup.error.message}</p>}
            {lookup.data?.length === 0 && <p role="status">No publisher candidates found. Try another title spelling or ISBN.</p>}
            <div className="flex flex-wrap gap-2">{lookup.data?.map((details, i) => <Button key={`${details.isbn}-${i}`} variant={candidate === details ? "default" : "outline"} disabled={save.isPending} onClick={() => choose(details)} className="h-auto max-w-full whitespace-normal text-left">{details.title} · {details.author || "Writer not listed"} · {details.isbn || "no ISBN"}</Button>)}</div>
            {candidate && <>
              <p className="text-sm">Source: <strong>{candidate.source}</strong> · Check title, writer, ISBN and edition against the physical book.</p>
              {(() => { const m = scan[book.id]; return m && m !== "error" && m.found.source === candidate.source && m.found.isbn === candidate.isbn ? <ExtraDetails found={m.found} /> : null; })()}
              <div className="flex flex-wrap items-center gap-2 text-sm"><span className="text-muted-foreground">Quick pick:</span>
                <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => preset("empty")}>Only empty fields</Button>
                <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => preset("all")}>Select all</Button>
                <Button size="sm" variant="outline" disabled={save.isPending} onClick={() => preset("none")}>Clear</Button>
              </div>
              <div className="space-y-3">{REVIEW_FIELDS.map(([key, label, source]) => {
                const incoming = candidate[source];
                return <div key={key} className="rounded-lg border border-border p-3 space-y-2"><label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={selected.includes(key)} disabled={!incoming || save.isPending} onChange={e => setSelected(s => e.target.checked ? [...s, key] : s.filter(k => k !== key))} />Use publisher {label.toLowerCase()}</label><div className="grid gap-3 sm:grid-cols-2"><div className="min-w-0"><p className="text-xs text-muted-foreground">Current {label}</p><Value value={book[key]} cover={key === "cover_url"} /></div><div className="min-w-0"><p className="text-xs text-muted-foreground">Publisher {label}</p><Value value={incoming} cover={key === "cover_url"} /></div></div></div>;
              })}</div>
              <label className="flex gap-2 text-sm"><input type="checkbox" checked={verified} disabled={save.isPending} onChange={e => setVerified(e.target.checked)} />I have verified this is the correct book and edition.</label>
              {save.isError && <p role="alert" className="text-destructive">{save.error.message}</p>}
              <div className="sticky bottom-0 flex flex-wrap gap-2 bg-background py-2">
                <Button disabled={!verified || !selected.length || busy} onClick={() => { advanceRef.current = neighbour(1); save.mutate(); }}>{save.isPending ? "Saving…" : `Save ${selected.length} & next`}</Button>
                <Button variant="outline" disabled={!verified || !selected.length || busy} onClick={() => { advanceRef.current = null; save.mutate(); }}>Save &amp; close</Button>
                <Button variant="outline" disabled={busy} onClick={() => closeCompare()}>Close</Button>
              </div>
              <p className="text-xs text-muted-foreground">Unchecked fields, library assignment, rack, price and availability are kept. No images or files are deleted.</p>
            </>}
          </div>
        </>}
      </DialogContent>
    </Dialog>
  </section>;
}

const AREA_PRIORITY: Record<EnrichArea, number> = { found: 4, missing: 3, waiting: 2, used: 1, done: 0 };
function racksOf(copies: Row[]) { return [...new Set(copies.map(c => c.shelf_code).filter((v): v is string => !!v))].sort((a, b) => compareShelf(a, b)); }
function CopiesLine({ copies, bare }: { copies: Row[]; bare?: boolean }) {
  const racks = racksOf(copies); const libs = new Set(copies.map(c => c.library_id)).size;
  const parts = [racks.length ? `${racks.length > 1 ? "Racks" : "Rack"} ${racks.map(r => `#${r}`).join(", ")}` : "", !bare && copies.length > 1 ? `${copies.length} copies` : "", libs > 1 ? `${libs} libraries` : ""].filter(Boolean);
  return parts.length ? <>{` · ${parts.join(" · ")}`}</> : null;
}
function signature(r: Pick<Row, "title" | "title_ml" | "author" | "author_ml">) { return [r.title, r.title_ml, r.author, r.author_ml].join("|"); }
function rankOf(r: Result | undefined) { return r && r !== "error" ? RANK[r.status] : 0; }
function statusLabel(f: NonNullable<BookMatch>) {
  if (f.status === "verified") return "Same title and writer";
  if (f.status === "review") return f.found.author.trim() ? "Writer name differs slightly" : "Title matches · publisher lists no writer";
  return "Different writer";
}
function toDetails(f: FoundMetadata): IsbnDetails {
  return { isbn: f.isbn, title: f.titleMl || f.title, author: f.author, publisher: f.publisher, genre: f.genre ?? "", language: f.language, pages: f.pages ? String(f.pages) : "", year: f.year ? String(f.year) : "", description: cleanDescription(f.description), coverUrl: f.coverUrl, source: f.source ?? "DC Books" };
}
function FoundRow({ row, copies, match, area, storesPending, gallery, showSynopses, onUse, onCompare, picked, onPick, onUndo, onDone }: { row: Row; copies: Row[]; match: Result | undefined; area: EnrichArea; storesPending: boolean; gallery: boolean; showSynopses: boolean; onUse: (m: NonNullable<BookMatch>) => void; onCompare: () => void; picked?: boolean; onPick: () => void; onUndo: () => void; onDone: () => void }) {
  const found = match && match !== "error" ? match : null;
  const badge = area === "used" ? "Used" : area === "done" ? "Done" : area === "waiting" ? (found === null && match === null ? "Checking Chintha and Mathrubhumi…" : "Checking…") : found ? (found.status === "verified" ? "Exact match" : "Review") : storesPending ? "Not in DC Books · checking Chintha and Mathrubhumi" : "Not found in any publisher";
  return <article aria-label={`Metadata for ${row.title_ml || row.title}`} className="min-w-0 rounded-lg border border-border p-3 space-y-3">
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] items-start">
      <div className="min-w-0 flex items-start gap-2">{picked !== undefined && <input type="checkbox" aria-label={`Select ${row.title_ml || row.title}`} checked={picked} onChange={onPick} className="mt-1 shrink-0" />}<div className="min-w-0"><p className="truncate font-medium">{row.title_ml || row.title}</p><p className="text-xs text-muted-foreground">{row.author}<CopiesLine copies={copies} /></p></div></div>
      <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${area === "used" || (found && found.status === "verified") ? "bg-primary/20 text-primary" : found ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground"}`}>{badge}</span>
    </div>
    {found && gallery && <GalleryComparison row={row} copies={copies} found={found.found} showSynopses={showSynopses} />}
    {found && !gallery && <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
      {found.found.coverUrl ? <SafeImage referrerPolicy="no-referrer" src={found.found.coverUrl} alt={`Publisher cover of ${found.found.titleMl || found.found.title}`} className="h-24 w-16 rounded object-cover" fallback={<div className="h-24 w-16 rounded bg-muted" />} /> : <div className="h-24 w-16 rounded bg-muted" />}
      <dl className="min-w-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">
        <dt className="text-muted-foreground">Match</dt><dd>{statusLabel(found)} · {SOURCE_LABEL[found.found.source] ?? found.found.source}</dd>
        <dt className="text-muted-foreground">Title</dt><dd className="break-words">{found.found.titleMl || found.found.title}{found.found.titleMl && found.found.title ? ` · ${found.found.title}` : ""}<Now v={row.title_ml || row.title} /></dd>
        <dt className="text-muted-foreground">Author</dt><dd className="break-words">{found.found.author || "Not listed"}<Now v={row.author} /></dd>
        <dt className="text-muted-foreground">ISBN</dt><dd>{found.found.isbn || "Not listed"}<Now v={row.isbn} /></dd>
        <dt className="text-muted-foreground">Publisher</dt><dd className="break-words">{found.found.publisher || "Not listed"}<Now v={row.publisher} /></dd>
        <dt className="text-muted-foreground">Genre</dt><dd>{found.found.genre || "Not listed"}<Now v={row.genre} /></dd>
        <dt className="text-muted-foreground">Language</dt><dd>{found.found.language || "Not listed"}<Now v={row.language} /></dd>
        {extraDetails(found.found).map(([label, value]) => <Fragment key={label}><dt className="text-muted-foreground">{label}</dt><dd className="break-words">{value}</dd></Fragment>)}
        <dt className="text-muted-foreground">Pages · Year</dt><dd>{found.found.pages ?? "—"} · {found.found.year ?? "—"}<Now v={`${row.pages ?? "—"} · ${row.published_year ?? "—"}`} /></dd>
        {showSynopses && <><dt className="text-muted-foreground">Synopsis</dt><dd className="whitespace-pre-wrap break-words">{cleanDescription(found.found.description) || "Not supplied"}<Now v={cleanDescription(String(row.description ?? ""))} /></dd></>}
      </dl>
    </div>}
    {area !== "waiting" && <div className="flex flex-wrap gap-2">
      {found && area === "found" && <Button size="sm" onClick={() => onUse(found)}>Review &amp; select fields</Button>}
      <Button size="sm" variant="outline" onClick={onCompare}>{found ? "Compare / search again" : "Search manually"}</Button>
      {(area === "found" || area === "missing" || area === "used") && <Button size="sm" variant="ghost" onClick={onDone}>Mark done</Button>}
      {area === "done" && <Button size="sm" variant="ghost" onClick={onUndo}>Move back</Button>}
      {found && <a href={found.found.url} target="_blank" rel="noopener noreferrer" className="self-center text-xs underline">Open on {SOURCE_LABEL[found.found.source] ?? "publisher site"}</a>}
    </div>}
  </article>;
}

function GalleryComparison({ row, copies, found, showSynopses }: { row: Row; copies: Row[]; found: FoundMetadata; showSynopses: boolean }) {
  const fields: [string, (copy: Row) => string, string][] = [
    ["Title", c => [c.title_ml, c.title].filter(Boolean).join(" · "), [found.titleMl, found.title].filter(Boolean).join(" · ")],
    ["Author", c => [c.author_ml, c.author].filter(Boolean).join(" · "), found.author],
    ["Publisher", c => String(c.publisher ?? ""), found.publisher],
    ["ISBN", c => String(c.isbn ?? ""), found.isbn],
    ["Year", c => String(c.published_year ?? ""), String(found.year ?? "")],
    ["Pages", c => String(c.pages ?? ""), String(found.pages ?? "")],
    ["Language", c => String(c.language ?? ""), found.language],
    ["Genre", c => String(c.genre ?? ""), found.genre ?? ""],
    ...(showSynopses ? [["Synopsis", (c: Row) => cleanDescription(String(c.description ?? "")), cleanDescription(found.description)] as [string, (copy: Row) => string, string]] : []),
  ];
  return <div className="space-y-3">
    <div className="grid grid-cols-2 gap-3">
      {([["Current cover", row.cover_url], ["Publisher cover", found.coverUrl]] as const).map(([label, url]) => <div key={label} className="min-w-0 space-y-1">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {url ? <a href={String(url)} target="_blank" rel="noopener noreferrer" aria-label={`View ${label.toLowerCase()} for ${row.title_ml || row.title}`}><SafeImage loading="lazy" width={120} height={170} referrerPolicy="no-referrer" src={String(url)} alt={`${label} of ${row.title_ml || row.title}`} className="h-40 w-28 rounded bg-muted object-contain" fallback={<div className="grid h-40 w-28 place-items-center rounded bg-muted text-xs text-muted-foreground">Cover unavailable</div>} /></a> : <div className="grid h-40 w-28 place-items-center rounded bg-muted text-xs text-muted-foreground">No cover</div>}
      </div>)}
    </div>
    <p className="text-xs text-muted-foreground">{SOURCE_LABEL[found.source] ?? found.source} · Click a cover to view it full size.</p>
    <table aria-label={`Metadata comparison for ${row.title_ml || row.title}`} className="w-full table-fixed text-xs">
      <thead><tr className="border-b border-border text-left"><th scope="col" className="w-20 p-2">Field</th><th scope="col" className="p-2">Current in Bookary</th><th scope="col" className="p-2">Publisher match</th></tr></thead>
      <tbody>{fields.map(([label, getValue, incoming]) => {
        const values = [...new Set(copies.map(getValue))];
        const differs = values.some(v => v.trim().toLowerCase() !== incoming.trim().toLowerCase());
        return <tr key={label} className={`border-b border-border align-top ${differs ? "bg-primary/10" : ""}`}>
          <th scope="row" className="p-2 text-left font-medium">{label}{differs && <span className="block text-[10px] font-normal text-primary">Different</span>}</th>
          <td className="p-2 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{values.map((v, i) => <div key={i} className={i ? "mt-2 border-t border-border pt-2" : ""}>{values.length > 1 && <span className="block text-muted-foreground">{copies.filter(c => getValue(c) === v).map(c => c.shelf_code ? `#${c.shelf_code}` : "Unassigned rack").join(", ")}</span>}{v || "Not recorded"}</div>)}</td>
          <td className="p-2 whitespace-pre-wrap break-words [overflow-wrap:anywhere]">{incoming || "Not supplied"}</td>
        </tr>;
      })}</tbody>
    </table>
    <ExtraDetails found={found} />
  </div>;
}

/** Publisher details with no Bookary field (edition, format, binding, list price): shown for checking the edition, never saved. */
function ExtraDetails({ found }: { found: FoundMetadata }) {
  const items = extraDetails(found);
  if (!items.length) return null;
  return <dl aria-label="More from the publisher" className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg bg-muted/40 p-2 text-xs">
    {items.map(([label, value]) => <div key={label} className="min-w-0"><dt className="inline text-muted-foreground">{label}: </dt><dd className="inline break-words">{value}</dd></div>)}
  </dl>;
}

function Value({ value, cover }: { value: string | number | null; cover: boolean }) {
  if (!value) return <p className="text-sm text-muted-foreground">Not supplied</p>;
  if (cover) return <SafeImage referrerPolicy="no-referrer" src={String(value)} alt="Book cover comparison" className="h-32 w-24 rounded object-cover" fallback={<p className="text-xs">Cover unavailable</p>} />;
  return <p className="text-sm whitespace-pre-wrap break-words max-h-48 overflow-y-auto">{value}</p>;
}

function Now({ v }: { v: string | number | null | undefined }) {
  return <span className="block text-muted-foreground">Now: {v || "empty"}</span>;
}
function CurrentCard({ book, copies }: { book: Row; copies: Row[] }) {
  const rows: [string, string | number | null][] = [["Title", book.title_ml || book.title], ["Writer", book.author], ["ISBN", book.isbn], ["Publisher", book.publisher], ["Pages", book.pages], ["Year", book.published_year], ["Language", book.language], ["Genre", book.genre]];
  return <div className="rounded-lg border border-border bg-muted/30 p-3">
    <p className="mb-2 text-sm font-medium">Current details in Bookary</p>
    {copies.length > 1 && <p className="mb-2 text-xs text-muted-foreground">{copies.length} copies<CopiesLine copies={copies} bare /> · saving updates every copy you can edit, so ratings and reviews stay together.</p>}
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-3">
      {book.cover_url ? <SafeImage referrerPolicy="no-referrer" src={String(book.cover_url)} alt="Current cover" className="h-24 w-16 rounded object-cover" fallback={<div className="h-24 w-16 rounded bg-muted" />} /> : <div className="grid h-24 w-16 place-items-center rounded bg-muted text-[10px] text-muted-foreground">No cover</div>}
      <dl className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-0.5 text-xs">{rows.map(([k, v]) => <Fragment key={k}><dt className="text-muted-foreground">{k}</dt><dd className="break-words">{v || "empty"}</dd></Fragment>)}</dl>
    </div>
    {book.description && <p className="mt-2 whitespace-pre-wrap break-words text-xs text-muted-foreground">{cleanDescription(String(book.description))}</p>}
  </div>;
}
