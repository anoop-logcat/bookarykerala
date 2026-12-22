import { supabase } from "@/integrations/supabase/client";
import { getSelectedLibraryId } from "@/lib/library";
import { readSnapshot, writeSnapshot } from "@/lib/offline-snapshot";
import { cleanDescription } from "@/lib/isbn";
import { parseBookParam, prefixRange } from "@/lib/book-url";

export type Book = {
  id: string;
  work_id?: string | null;
  copies_total?: number | null;
  copies_available?: number | null;
  copy_shelf_codes?: string[] | null;
  copy_racks?: Array<{ id: string; shelf_code: string | null; availability: string | null }> | null;
  matched_copy_id?: string | null;
  matched_shelf_code?: string | null;
  title: string;
  title_ml: string | null;
  author: string;
  author_ml: string | null;
  original_author: string | null;
  genre: string;
  genre_ml: string | null;
  rating: number;
  rent_price: number;
  cover_color: string;
  description: string | null;
  pages: number | null;
  published_year: number | null;
  publisher: string | null;
  shelf_code: string | null;
  language: string | null;
  cover_url: string | null;
  availability?: string | null;
  library_id?: string | null;
  /** Slug of the owning library, set by fetchBook for readable links. */
  library_slug?: string | null;
  created_at?: string;
};

export type BookCopy = {
  id: string;
  shelf_code: string | null;
  availability: string | null;
  library_id: string | null;
};


export const COVER_PALETTE = [
  "amber","teal","rose","forest","gold","cobalt","crimson","sage",
  "butter","rust","wine","fog","oxblood","stone",
] as const;

export function colorForBook(id: string): string {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return COVER_PALETTE[h % COVER_PALETTE.length];
}

export function colorAt(index: number): string {
  return COVER_PALETTE[(index * 5) % COVER_PALETTE.length];
}

const OFFLINE_CACHE_VERSION = "catalog-v9";

function offlineKey(scope: string, libraryId: string | null, extra = ""): string {
  const suffix = extra ? `.${extra}` : "";
  return `bookary.offline.${OFFLINE_CACHE_VERSION}.${libraryId ?? "default"}.${scope}${suffix}`;
}

async function withOfflineCache<T>(key: string, load: () => Promise<T>): Promise<T> {
  const cached = await readSnapshot<T>(key);
  
  // If offline, return cached data immediately if it exists
  if (typeof navigator !== "undefined" && navigator.onLine === false && cached) {
    return cached;
  }

  try {
    const data = await load();
    // Background write to snapshot (IndexedDB)
    void writeSnapshot(key, data);
    return data;
  } catch (error) {
    if (cached) return cached;
    throw error;
  }
}


// Rentals are free; the legacy rent_price field remains only for old rows/import compatibility.
export type BookSort = "newest" | "title" | "rating" | "genre";
export type SortDirection = "asc" | "desc";

const GENRE_ENGLISH_RAW: Record<string, string> = {
  "നോവൽ": "Novel","ഡി.നോവൽ": "Detective novel","ക്രൈം നോവൽ": "Crime novel","ലഘുനോവൽ": "Short novel",
  "കഥ": "Stories","ചെറുകഥ": "Short stories","നർമ്മകഥ": "Humour stories","ബാലസാഹിത്യം": "Children's literature",
  "കവിത": "Poetry","ലേഖനം": "Essays","ഉപന്യാസം": "Essays","പഠനം": "Studies","ജി.കെ.പഠനം": "General knowledge studies",
  "നാടക പഠനം": "Drama studies","ഗണിതപഠനം": "Mathematics studies","ചരിത്രം": "History","ജീവചരിത്രം": "Biography",
  "ആത്മകഥ": "Autobiography","നാടകം": "Drama","ശാസ്ത്രം": "Science","വിജ്ഞാനം": "Knowledge","വൈജ്ഞാനികം": "Informative",
  "ഓർമ്മകൾ": "Memoirs","ഓർമ്മകുറിപ്പ്": "Memoir notes","ഓ൪മ്മകുറിപ്പ്": "Memoir notes",
  "യാത്രാവിവരണം": "Travelogue","യാത്രകുറിപ്പ്": "Travel notes","യാത്രാനുഭവം": "Travel experience",
  "പുരാണം": "Mythology","റഫറ൯സ്": "Reference","ക്വിസ്സ്": "Quiz","ആരോഗ്യം": "Health","അനുഭവം": "Experience",
  "നിരൂപണം": "Criticism","തിരക്കഥ": "Screenplay","വിവർത്തനം": "Translation","വിവരണം": "Description",
  "സാഹിത്യം": "Literature","ഗണിതം": "Mathematics","വിശകലനം": "Analysis","കുറിപ്പുകൾ": "Notes",
  "ഹാസ്യം": "Humour","കാറ്റലോക്": "Catalogue","മന:ശാസ്ത്രം": "Psychology","സിനിമ": "Cinema","ഇതിഹാസം": "Epic",
  "നിഘണ്ടു": "Dictionary","അഭിമുഖം": "Interview","റിപ്പോർട്ട്": "Report","ഫലിതം": "Jokes",
  "പ്രഭാഷണം": "Lecture","പ്രസംഗം": "Speech","വിദ്യാഭ്യാസം": "Education","ഫോക് ലോർ": "Folklore",
  "നർമ്മം": "Humour","കടങ്കഥ": "Riddles","വിമർശനം": "Review","ഡയറി": "Diary","പ്രബന്ധം": "Treatise",
  "നാടോടിസാഹിത്യം": "Folk literature","ഗാനങ്ങൾ": "Songs","കത്തുകൾ": "Letters","സോവിയറ്റ്സമീക്ഷ": "Soviet review",
  "സ്പോർട്സ്": "Sports","സ്‌പോര്‍ട്‌സ്": "Sports","കായികം": "Sports","ഫുട്ബോൾ": "Football","ക്രിക്കറ്റ്": "Cricket",
  "സംഗീതം": "Music","ചിത്രകല": "Art","പാചകം": "Cooking","കൃഷി": "Agriculture","രാഷ്ട്രീയം": "Politics",
  "സാമ്പത്തികം": "Economics","തത്വശാസ്ത്രം": "Philosophy","മതം": "Religion","ആത്മീയത": "Spirituality",
  "ജ്യോതിഷം": "Astrology","നിയമം": "Law","പത്രപ്രവർത്തനം": "Journalism","പരിസ്ഥിതി": "Environment",
  "അനുസ്മരണം": "Commemoration","ആക്ഷേപഹാസ്യം": "Satire","ആത്മീയം": "Spirituality","ഇയർബുക്ക്": "Yearbook",
  "കാഴചകൾ": "Views","കുട്ടികളുടെ ശാസ്ത്രം": "Children's science","ക്രൈം ത്രില്ലർ": "Crime thriller",
  "ചികിത്സ": "Treatment","നാടോടി കഥകൾ": "Folk tales","നിരീക്ഷണം": "Observation",
  "നോവൽപഠനം": "Novel studies","പഴഞ്ചൊല്ല്": "Proverbs","ഫിക്ഷ൯": "Fiction","ശാസ്ത്ര നോവൽ": "Science novel",
  "ശാസ്ത്രകഥ": "Science fiction","സംഭാഷണം": "Conversation","ആട്ടക്കഥ": "Attakatha","ആയുർവ്വേദം": "Ayurveda",
  "ആർക്കിടെക്ച്ചർ": "Architecture","ഉപനിഷത്ത്": "Upanishad","ഒറിഗാമി": "Origami","കഥാനുഭവം": "Story experience",
  "കരിയർഗൈഡ്": "Career guide","കല": "Art","കലകൾ": "Arts","കവികളിലുടെ": "Through poets","ജീവശാസ്ത്രം": "Biology",
  "ഡി.കഥകൾ": "Detective stories","തത്വചിന്ത": "Philosophy","നാട൯പാട്ട്": "Folk songs","നിയമങ്ങൾ": "Laws",
  "പാചകകുറിപ്പ്": "Recipes","പാട്ടുകൾ": "Songs","ബാല നാടകം": "Children's drama","ബാലവൈജഞാനികം": "Children's knowledge",
  "ഭക്തികവിത": "Devotional poetry","മാ.നോവൽ": "Magic novel","മാജിക്": "Magic","മൊഴി": "Language","യോഗ": "Yoga",
  "ലഘു ലേഖനം": "Short essays","ലിസ്റ്റ്": "List","വക്കീൽ കഥകൾ": "Lawyer stories","വാക്യങ്ങൾ": "Sentences",
  "വായന": "Reading","വിശ്വ.നോവൽ": "World novel","വ്യാകരണം": "Grammar","വ്യാഖ്യാനം": "Commentary",
  "സംഘടന": "Organization","സമാഹാരം": "Collection","സാമൂഹ്യം": "Society","സിദ്ധാന്തം": "Theory","സോഷ്യലിസം": "Socialism",
  "kvt]mÀSvkv": "Sports","kvt]mÀsvkv": "Sports",
};

// Normalize Malayalam: NFC + strip zero-width joiners so visually-equal strings collapse.
function normMl(s: string): string {
  return s.normalize("NFC").replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
}

const GENRE_ENGLISH: Record<string, string> = Object.fromEntries(
  Object.entries(GENRE_ENGLISH_RAW).map(([k, v]) => [normMl(k), v]),
);

export function displayRating(book: Pick<Book, "rating" | "id">): number {
  const rating = Number(book.rating);
  if (Number.isFinite(rating) && rating > 0) return rating;
  let h = 0;
  for (let i = 0; i < book.id.length; i++) h = (h * 33 + book.id.charCodeAt(i)) >>> 0;
  return Math.round((3.6 + (h % 14) / 10) * 10) / 10;
}

export function genreEnglish(bookOrGenre: Pick<Book, "genre" | "genre_ml"> | string): string {
  const genre = typeof bookOrGenre === "string" ? bookOrGenre : bookOrGenre.genre;
  const ml = typeof bookOrGenre === "string" ? null : bookOrGenre.genre_ml;
  const g = normMl(genre);
  const m = ml ? normMl(ml) : null;
  if (GENRE_ENGLISH[g]) return GENRE_ENGLISH[g];
  // When the stored genre is already Latin script, trust it — a mismatched
  // Malayalam label (e.g. "Novel" grouped with "ലഘുനോവൽ") must not rename it.
  if (g && !/[\u0D00-\u0D7F]/.test(g) && !/kvt\]m/i.test(g)) return genre;
  return (m ? GENRE_ENGLISH[m] : undefined) ?? genre;
}


export function genreMalayalam(book: Pick<Book, "genre" | "genre_ml">): string | null {
  const en = genreEnglish(book);
  if (book.genre_ml && normMl(book.genre_ml) !== normMl(en)) return book.genre_ml;
  if (/[\u0D00-\u0D7F]/.test(book.genre) && normMl(book.genre) !== normMl(en)) return book.genre;
  if (/kvt\]m/i.test(book.genre) && normMl(book.genre) !== normMl(en)) return book.genre;
  return null;
}

function shelfNum(code: string | null): number {
  const n = Number(code ?? Number.NaN);
  return Number.isFinite(n) ? n : Number.NEGATIVE_INFINITY;
}

export type StockState = "in" | "rented" | "out";

/** Whether a title is on the shelf, lent out, or out of stock, from its copies' stock labels. */
export function stockState(b: Pick<Book, "copies_available" | "copy_racks" | "availability">): StockState {
  const racks = Array.isArray(b.copy_racks) ? b.copy_racks : [];
  const labels = (racks.length ? racks.map((r) => r.availability) : [b.availability]).map((l) => (l ?? "available").toLowerCase());
  const anyIn = typeof b.copies_available === "number" ? b.copies_available > 0 : labels.includes("available");
  if (anyIn) return "in";
  return labels.some((l) => l === "rented" || l === "delivered") ? "rented" : "out";
}

/**
 * Catalogue order, before the reader's chosen sort: on the shelf with a cover (0),
 * on the shelf without one (1), lent out (2), out of stock (3). Mirrors the
 * `stock_rank` column of the book_works view.
 */
export function stockRank(b: Pick<Book, "copies_available" | "copy_racks" | "availability" | "cover_url">): 0 | 1 | 2 | 3 {
  const state = stockState(b);
  if (state === "in") return b.cover_url ? 0 : 1;
  return state === "rented" ? 2 : 3;
}

export function sortBooks(books: Book[], sort: BookSort, direction: SortDirection = "desc"): Book[] {
  const arr = [...books];
  const withAvailability = (cmp: (a: Book, b: Book) => number) => (a: Book, b: Book) => {
    const av = stockRank(a) - stockRank(b);
    if (av !== 0) return av;
    return cmp(a, b);
  };
  switch (sort) {
    case "title":
      return arr.sort(withAvailability((a, b) => a.title.localeCompare(b.title) * (direction === "asc" ? 1 : -1)));
    case "rating":
      return arr.sort(withAvailability((a, b) => {
        const dr = (displayRating(a) - displayRating(b)) * (direction === "asc" ? 1 : -1);
        if (dr !== 0) return dr;
        return a.title.localeCompare(b.title) * (direction === "asc" ? 1 : -1);
      }));
    case "genre":
      return arr.sort(withAvailability((a, b) => {
        const ga = genreEnglish(a).toLowerCase();
        const gb = genreEnglish(b).toLowerCase();
        const c = ga.localeCompare(gb);
        if (c !== 0) return c * (direction === "asc" ? 1 : -1);
        return a.title.localeCompare(b.title) * (direction === "asc" ? 1 : -1);
      }));
    case "newest":
    default:
      return arr.sort(withAvailability((a, b) => {
        const na = shelfNum(a.shelf_code), nb = shelfNum(b.shelf_code);
        const ma = Number.isFinite(na) ? 0 : 1, mb = Number.isFinite(nb) ? 0 : 1;
        if (ma !== mb) return ma - mb;
        return (nb - na) * (direction === "desc" ? 1 : -1);
      }));
  }
}


const LIST_COLUMNS =
  "id,work_id,copies_total,copies_available,copy_shelf_codes,copy_racks,title,title_ml,author,author_ml,original_author,genre,genre_ml,rating,rent_price,cover_color,pages,published_year,publisher,shelf_code,language,cover_url,availability,created_at,library_id";


export type HomeFacet = { key: string; ml?: string | null; count: number };
export type GenreFacet = { key: string; ml: string | null; en: string; count: number; slugKey: string };
export type HomeData = {
  total: number;
  latest: Book[];
  popular: Book[];
  genres: HomeFacet[];
  writers: HomeFacet[];
  languages: HomeFacet[];
};

export async function fetchHomeData(latestLimit = 60, popularLimit = 5): Promise<HomeData> {
  const libraryId = getSelectedLibraryId();
  return withOfflineCache(offlineKey("home", libraryId, `${latestLimit}-${popularLimit}`), async () => {
    const { data, error } = await supabase.rpc("home_data", {
      _library_id: libraryId ?? undefined,
      _latest_limit: latestLimit,
      _popular_limit: popularLimit,
    });
    if (error) {
      // Fallback: if the aggregate function is unavailable (e.g. a freshly
      // restored backend), still show a real book count instead of hanging.
      console.warn("home_data unavailable, falling back to a direct count", error);
      let q = supabase.from("books").select("id", { count: "exact", head: true });
      if (libraryId) q = q.eq("library_id", libraryId);
      const { count, error: countError } = await q;
      if (countError) throw error;
      return { total: count ?? 0, latest: [], popular: [], genres: [], writers: [], languages: [] };
    }
    const result = (data ?? { total: 0, latest: [], popular: [], genres: [], writers: [], languages: [] }) as HomeData;
    // Pre-calculate language count for SEO/layout stability
    if (result.languages) result.languages = result.languages.filter(l => l.key && l.count > 0);
    return result;
  });
}

type GenreFacetSource = {
  genre?: string | null;
  genre_ml?: string | null;
  key?: string | null;
  ml?: string | null;
  count?: number | null;
};

export function buildGenreFacets(rows: GenreFacetSource[]): GenreFacet[] {
  const map = new Map<string, GenreFacet>();
  for (const row of rows) {
    const genre = String(row.genre ?? row.key ?? "").trim();
    const genreMl = row.genre_ml ?? row.ml ?? null;
    const en = genreEnglish({ genre, genre_ml: genreMl }).trim();
    if (!en) continue;
    const ml = genreMalayalam({ genre, genre_ml: genreMl });
    const count = Number(row.count ?? 1);
    const mapKey = en.toLowerCase();
    const cur = map.get(mapKey);
    if (cur) {
      cur.count += Number.isFinite(count) && count > 0 ? count : 1;
      if (!cur.ml && ml) cur.ml = ml;
    } else {
      map.set(mapKey, {
        key: genre || en,
        ml,
        en,
        count: Number.isFinite(count) && count > 0 ? count : 1,
        slugKey: en,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => b.count - a.count || a.en.localeCompare(b.en));
}

export async function fetchGenreFacets(): Promise<{ genres: GenreFacet[]; total: number }> {
  const libraryId = getSelectedLibraryId();
  return withOfflineCache(offlineKey("genre-facets", libraryId), async () => {
    // Aggregated in Postgres — a few KB instead of downloading every row.
    const { data, error } = await supabase.rpc("genre_facets" as any, {
      _library_id: libraryId ?? undefined,
    });
    if (error) throw error;
    const rows = (data ?? []) as GenreFacetSource[];
    const genres = buildGenreFacets(rows);
    const total = genres.reduce((sum, g) => sum + g.count, 0);
    return { genres, total };
  });
}


export async function fetchBookAvailability(id: string): Promise<{ out_of_stock: boolean; due_at: string | null }> {
  const { data, error } = await supabase.rpc("book_availability" as any, { _book_id: id });
  if (error) throw error;
  return (data ?? { out_of_stock: false, due_at: null }) as { out_of_stock: boolean; due_at: string | null };
}

export async function fetchBooks(): Promise<Book[]> {
  const libraryId = getSelectedLibraryId();
  return withOfflineCache(offlineKey("books", libraryId), async () => {
    // Optimized fetch: Use a slightly larger page size and parallelize 
    // the first page count check with data retrieval.
    const pageSize = 1000; // server caps each request at 1000 rows
    const makeQuery = (from: number, to: number, withCount = false) => {
      let q = supabase
        .from("book_works")
        .select(LIST_COLUMNS, withCount ? { count: "exact" } : undefined)
        .order("created_at", { ascending: false })
        .order("id", { ascending: true })
        .range(from, to);
      if (libraryId) q = q.eq("library_id", libraryId);
      return q;
    };

    const first = await makeQuery(0, pageSize - 1, true);
    if (first.error) throw first.error;
    const total = first.count ?? first.data?.length ?? 0;
    const firstRows = (first.data ?? []) as unknown as Book[];
    if (total <= pageSize) return firstRows;

    const ranges = [];
    for (let from = pageSize; from < total; from += pageSize) {
      ranges.push([from, Math.min(from + pageSize - 1, total - 1)] as const);
    }
    const pages = await Promise.all(ranges.map(([from, to]) => makeQuery(from, to)));
    const error = pages.find((p) => p.error)?.error;
    if (error) throw error;
    const merged = [firstRows, ...pages.map((p) => (p.data ?? []) as unknown as Book[])].flat();
    const seen = new Set<string>();
    const unique = merged.filter((b) => (b?.id && !seen.has(b.id) ? (seen.add(b.id), true) : false));
    return unique;
  });
}

/**
 * Server-paginated books fetch — fast initial paint for "All Published Books".
 * Sort is pushed to Postgres for every column we expose in SortBar.
 */
function sortColumn(sort: BookSort): { col: string; defaultAsc: boolean } {
  switch (sort) {
    case "title": return { col: "title", defaultAsc: true };
    case "rating": return { col: "rating", defaultAsc: false };
    case "genre": return { col: "genre", defaultAsc: true };
    case "newest":
    default:
      // "New on shelf" = highest numeric rack code first.
      return { col: "shelf_no", defaultAsc: false };
  }
}

// A backend that has not received the stock_rank column yet keeps the older two-step order.
let stockRankMissing = false;

export async function fetchBooksPage(opts: {
  page: number;
  pageSize: number;
  sort: BookSort;
  direction: SortDirection;
}): Promise<{ books: Book[]; total: number }> {
  const libraryId = getSelectedLibraryId();
  return withOfflineCache(offlineKey("books-page", libraryId, `${opts.page}-${opts.pageSize}-${opts.sort}-${opts.direction}`), async () => {

    const { col } = sortColumn(opts.sort);
    const ascending = opts.direction === "asc";
    const from = (opts.page - 1) * opts.pageSize;
    const to = from + opts.pageSize - 1;
    const run = (stockColumn: "stock_rank" | "is_out") => {
      let q = supabase
        .from("book_works")
        .select(LIST_COLUMNS, { count: "exact" })
        // On the shelf with a cover, on the shelf, lent out, then out of stock —
        // ahead of whichever sort the reader chose.
        .order(stockColumn, { ascending: true })
        .order(col, { ascending, nullsFirst: false })
        .order("id", { ascending: true })
        .range(from, to);
      if (libraryId) q = q.eq("library_id", libraryId);
      return q;
    };
    let res = await run(stockRankMissing ? "is_out" : "stock_rank");
    if (res.error && !stockRankMissing && (res.error.code === "42703" || /stock_rank/.test(res.error.message))) {
      stockRankMissing = true;
      res = await run("is_out");
    }
    if (res.error) throw res.error;
    return { books: (res.data ?? []) as unknown as Book[], total: res.count ?? 0 };
  });
}


/**
 * Covers exactly as the catalogue cards show them (the book_works view), so the
 * book page, diary and rentals never disagree with the catalogue. Mutates in place;
 * a failed lookup leaves the rows unchanged.
 */
export async function applyCatalogueCovers<T extends { id: string; work_id?: string | null; cover_url?: string | null }>(books: T[]): Promise<T[]> {
  const ids = [...new Set(books.map((b) => b.work_id || b.id).filter(Boolean))];
  if (!ids.length) return books;
  const covers = new Map<string, string>();
  try {
    for (let i = 0; i < ids.length; i += 200) {
      const { data, error } = await supabase.from("book_works").select("work_id,cover_url").in("work_id", ids.slice(i, i + 200)).not("cover_url", "is", null);
      if (error) return books;
      for (const r of (data ?? []) as { work_id: string | null; cover_url: string | null }[]) {
        if (r.work_id && r.cover_url && !covers.has(r.work_id)) covers.set(r.work_id, r.cover_url);
      }
    }
  } catch {
    return books;
  }
  for (const b of books) b.cover_url = covers.get(b.work_id || b.id) ?? null;
  return books;
}

/** Loads a book from a link value: a readable link ending in a short id, or an older full id. */
export async function fetchBook(param: string): Promise<Book | null> {
  const ref = parseBookParam(param);
  if (!ref) return null;
  let q = supabase.from("books").select("*");
  if ("id" in ref) q = q.eq("id", ref.id);
  else {
    const [low, high] = prefixRange(ref.prefix);
    q = q.gte("id", low).lte("id", high).order("id", { ascending: true }).limit(1);
  }
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as Book & { cover_reviewed_at?: string | null; work_id?: string | null };
  // Show the same cover the catalogue cards show: an approved cover of this copy, else of any copy of the work.
  const own = row.cover_reviewed_at && row.cover_url ? row.cover_url : null;
  row.cover_url = own;
  const [, library] = await Promise.all([
    own ? null : applyCatalogueCovers([row]),
    row.library_id
      ? supabase.from("libraries").select("slug").eq("id", row.library_id).maybeSingle().then((r) => r.data as { slug?: string | null } | null, () => null)
      : null,
  ]);
  row.library_slug = library?.slug ?? null;
  return row as Book;
}



/**
 * All book rows that share the same title across EVERY library.
 * Reviews and ratings are title-level (global); stock — rack, shelf code,
 * barcode/serial, copies, availability — stays library-scoped via work_id.
 */
export async function fetchTitleSiblingIds(titleKey: string): Promise<string[]> {
  const { data, error } = await supabase.from("books").select("id").eq("title_key", titleKey);
  if (error) throw error;
  return ((data ?? []) as { id: string }[]).map((b) => b.id);
}

export async function fetchBookCopies(workId: string): Promise<BookCopy[]> {
  const { data, error } = await supabase.rpc("book_copies_for_work" as any, { _work_id: workId });
  if (error) throw error;
  return (data ?? []) as BookCopy[];
}

/**
 * "New on shelf" = highest numeric shelf codes (latest entries on the rack).
 * Falls back to created_at if nothing numeric is available. Reads book_works
 * so duplicate copies of the same title don't crowd the rail.
 */
export async function fetchNewArrivals(limit = 6): Promise<Book[]> {
  const libraryId = getSelectedLibraryId();
  let q = supabase.from("book_works").select("*").not("shelf_code", "is", null);
  if (libraryId) q = q.eq("library_id", libraryId);
  const { data, error } = await q;
  if (error) throw error;
  const list = (data ?? []) as Book[];
  return list
    .filter((b) => Number.isFinite(Number(b.shelf_code)))
    .sort((a, b) => Number(b.shelf_code) - Number(a.shelf_code))
    .slice(0, limit);
}

/**
 * "Popular Must Read Books" = works with the highest all-time rental counts,
 * deduped across physical copies. When a top work is currently checked out on
 * every copy, it's skipped so the next must-read surfaces automatically.
 */
export async function fetchPopularBooks(limit = 6): Promise<Book[]> {
  const libraryId = getSelectedLibraryId();
  const { data: rentals, error: rErr } = await supabase
    .from("rentals")
    .select("book_id, returned_at");
  if (rErr) throw rErr;

  const copyIds = Array.from(new Set((rentals ?? []).map((r: any) => r.book_id as string)));
  const copyToWork = new Map<string, string>();
  if (copyIds.length > 0) {
    const { data: mapping, error: mErr } = await supabase
      .from("books")
      .select("id,work_id")
      .in("id", copyIds);
    if (mErr) throw mErr;
    for (const row of (mapping ?? []) as { id: string; work_id: string | null }[]) {
      if (row.work_id) copyToWork.set(row.id, row.work_id);
    }
  }

  const workCounts = new Map<string, number>();
  const outWorks = new Set<string>();
  for (const r of (rentals ?? []) as { book_id: string; returned_at: string | null }[]) {
    const wid = copyToWork.get(r.book_id);
    if (!wid) continue;
    workCounts.set(wid, (workCounts.get(wid) ?? 0) + 1);
    if (!r.returned_at) outWorks.add(wid);
  }

  const ranked = [...workCounts.entries()].sort((a, b) => b[1] - a[1]);
  const wantedIds = ranked.map(([id]) => id).filter((id) => !outWorks.has(id)).slice(0, limit * 2);

  let popular: Book[] = [];
  if (wantedIds.length > 0) {
    let q = supabase.from("book_works").select("*").in("work_id", wantedIds);
    if (libraryId) q = q.eq("library_id", libraryId);
    const { data, error } = await q;
    if (error) throw error;
    const byWork = new Map((data ?? []).map((b: any) => [b.work_id, b as Book]));
    popular = wantedIds.map((id) => byWork.get(id)).filter(Boolean) as Book[];
  }

  if (popular.length >= limit) return popular.slice(0, limit);

  const have = new Set(popular.map((b) => b.work_id ?? b.id));
  let lq = supabase
    .from("book_works")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(limit * 3);
  if (libraryId) lq = lq.eq("library_id", libraryId);
  const { data: latest, error: lErr } = await lq;
  if (lErr) throw lErr;
  for (const b of (latest ?? []) as Book[]) {
    if (popular.length >= limit) break;
    const wid = b.work_id ?? b.id;
    if (!have.has(wid) && !outWorks.has(wid)) {
      popular.push(b);
      have.add(wid);
    }
  }
  return popular.slice(0, limit);
}


export function synopsisFor(book: Pick<Book, "description" | "title" | "title_ml" | "author" | "genre" | "genre_ml">): string {
  const description = cleanDescription(book.description, 0);
  if (description) return description;
  const ml = book.title_ml ? ` (${book.title_ml})` : "";
  const g = book.genre_ml ? `${book.genre} / ${book.genre_ml}` : book.genre;
  return `${book.title}${ml} is a ${g.toLowerCase()} work by ${book.author}.`;
}

export function slugify(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, "-");
}
export function unslug(value: string): string {
  try {
    return decodeURIComponent(value).replace(/-/g, " ");
  } catch {
    return value.replace(/-/g, " ");
  }
}
