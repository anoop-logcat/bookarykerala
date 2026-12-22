import { z } from "zod";

/** Only book ISBNs are accepted. QR URLs are read as text, never opened. */
export function normalizeIsbn(raw: string): string | null {
  const clean = raw.trim().replace(/^ISBN(?:-1[03])?\s*:?\s*/i, "").replace(/[\s-]/g, "").toUpperCase();
  const valid = (value: string) => {
    if (/^97[89]\d{10}$/.test(value)) return [...value].reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0) % 10 === 0;
    if (/^\d{9}[\dX]$/.test(value)) return [...value].reduce((n, d, i) => n + (d === "X" ? 10 : Number(d)) * (10 - i), 0) % 11 === 0;
    return false;
  };
  if (valid(clean)) return clean;
  // Only extract from labelled ISBN text or an ISBN-bearing URL, not arbitrary numbers.
  if (!/isbn|^https?:\/\//i.test(raw)) return null;
  const candidates = raw.match(/97[89](?:[\s-]?\d){10}|(?<!\d)\d(?:[\s-]?\d){8}[\s-]?[\dXx](?!\d)/g) ?? [];
  for (const candidate of candidates) {
    const value = candidate.replace(/[\s-]/g, "").toUpperCase();
    if (valid(value)) return value;
  }
  return null;
}

export function isbn13(isbn: string): string {
  if (isbn.length === 13) return isbn;
  const base = `978${isbn.slice(0, 9)}`;
  const sum = [...base].reduce((n, d, i) => n + Number(d) * (i % 2 ? 3 : 1), 0);
  return `${base}${(10 - sum % 10) % 10}`;
}

export type IsbnDetails = {
  isbn: string; title: string; author: string; publisher: string; genre: string;
  language: string; pages: string; year: string; description: string; coverUrl: string;
  source: "Open Library" | "Google Books" | "DC Books" | "Chintha Publishers" | "Mathrubhumi Books" | "Bookary catalogue";
};
const names = z.array(z.object({ name: z.string() })).optional();
const openRecord = z.object({
  title: z.string(), authors: names, publishers: names, subjects: names,
  number_of_pages: z.number().optional(), publish_date: z.string().optional(),
  cover: z.object({ medium: z.string().optional(), large: z.string().optional() }).optional(),
});
const googleVolume = z.object({ volumeInfo: z.object({
  title: z.string(), authors: z.array(z.string()).optional(), publisher: z.string().optional(),
  categories: z.array(z.string()).optional(), language: z.string().optional(),
  pageCount: z.number().optional(), publishedDate: z.string().optional(), description: z.string().optional(),
  industryIdentifiers: z.array(z.object({ identifier: z.string() })).optional(),
  imageLinks: z.object({ thumbnail: z.string().optional() }).optional(),
}) });
function safeCover(raw?: string): string {
  if (!raw) return "";
  try { const url = new URL(raw); return ["http:", "https:"].includes(url.protocol) ? raw.replace(/^http:/, "https:") : ""; } catch { return ""; }
}
function yearOf(raw?: string): string { return raw?.match(/\b(?:18|19|20)\d{2}\b/)?.[0] ?? ""; }

export function parseOpenLibrary(payload: unknown, isbn: string): IsbnDetails | null {
  const dict = z.record(z.string(), z.unknown()).safeParse(payload);
  if (!dict.success) return null;
  const parsed = openRecord.safeParse(dict.data[`ISBN:${isbn}`]);
  if (!parsed.success) return null;
  const b = parsed.data;
  return { isbn, title: b.title, author: b.authors?.map(a => a.name).join(", ") ?? "", publisher: b.publishers?.map(p => p.name).join(", ") ?? "", genre: b.subjects?.[0]?.name ?? "", language: "", pages: b.number_of_pages ? String(b.number_of_pages) : "", year: yearOf(b.publish_date), description: "", coverUrl: safeCover(b.cover?.large ?? b.cover?.medium), source: "Open Library" };
}
export function parseGoogleBooks(payload: unknown, isbn: string): IsbnDetails | null {
  const parsed = z.object({ items: z.array(z.unknown()).optional() }).safeParse(payload);
  if (!parsed.success) return null;
  for (const item of parsed.data.items ?? []) {
    const volume = googleVolume.safeParse(item);
    if (!volume.success) continue;
    const b = volume.data.volumeInfo;
    if (!b.industryIdentifiers?.some(id => { const match = normalizeIsbn(id.identifier); return match && isbn13(match) === isbn13(isbn); })) continue;
    return { isbn, title: b.title, author: b.authors?.join(", ") ?? "", publisher: b.publisher ?? "", genre: b.categories?.[0] ?? "", language: ({ ml: "Malayalam", en: "English", hi: "Hindi", ta: "Tamil" } as Record<string, string>)[b.language ?? ""] ?? b.language ?? "", pages: b.pageCount ? String(b.pageCount) : "", year: yearOf(b.publishedDate), description: (b.description ?? "").replace(/<[^>]*>/g, ""), coverUrl: safeCover(b.imageLinks?.thumbnail), source: "Google Books" };
  }
  return null;
}
const DC_API = "https://dcbookstore.com/dc-admin/api/v1";
const dcProduct = z.object({ data: z.object({
  title: z.string(), isbn: z.string().nullable().optional(), code: z.string().nullable().optional(),
  language: z.string().nullable().optional(), publishing_date: z.string().nullable().optional(),
  pages: z.union([z.number(), z.string()]).nullable().optional(), summary: z.string().nullable().optional(),
  malayalam_title: z.string().nullable().optional(), image: z.string().nullable().optional(),
  authors: z.array(z.object({ name: z.string() })).optional(),
  publisher: z.object({ name: z.string() }).nullable().optional(),
  categories: z.array(z.object({ name: z.string() })).optional(),
}) });
export function parseDcProduct(payload: unknown, isbn: string): IsbnDetails | null {
  const parsed = dcProduct.safeParse(payload);
  if (!parsed.success) return null;
  const b = parsed.data.data;
  const same = [b.isbn, b.code].some(id => { const m = id ? normalizeIsbn(id) : null; return m !== null && isbn13(m) === isbn13(isbn); });
  if (!same) return null;
  return { isbn, title: b.malayalam_title || b.title, author: b.authors?.map(a => a.name).join(", ") ?? "", publisher: b.publisher?.name ?? "DC Books", genre: b.categories?.[0]?.name ?? "", language: b.language ?? "", pages: b.pages ? String(b.pages) : "", year: yearOf(b.publishing_date ?? undefined), description: (b.summary ?? "").replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim(), coverUrl: safeCover(b.image ?? undefined), source: "DC Books" };
}
async function fetchDcBooks(isbn: string, init: RequestInit): Promise<IsbnDetails | null> {
  const search = await fetch(`${DC_API}/search?keyword=${isbn13(isbn)}&category=all&per_page=5&page=1`, init);
  if (!search.ok) throw new Error("unavailable");
  const list = z.object({ data: z.array(z.object({ sefurl: z.string() })).optional() }).safeParse(await search.json());
  for (const item of (list.success ? list.data.data ?? [] : []).slice(0, 3)) {
    if (!/^[a-z0-9._-]+$/i.test(item.sefurl)) continue;
    const res = await fetch(`${DC_API}/products/${encodeURIComponent(item.sefurl)}`, init);
    if (!res.ok) continue;
    const details = parseDcProduct(await res.json(), isbn);
    if (details) return details;
  }
  return null;
}
export type ExtraLookup = (isbn13: string) => Promise<IsbnDetails | null>;
/** Title results are candidates only: staff must verify author and edition. */
export async function searchDcTitle(title: string): Promise<IsbnDetails[]> {
  const init: RequestInit = { signal: AbortSignal.timeout(15000), credentials: "omit" };
  const response = await fetch(`${DC_API}/search?keyword=${encodeURIComponent(title.trim())}&category=all&per_page=5&page=1`, init);
  if (!response.ok) throw new Error("DC Books search is unavailable. Try an ISBN instead.");
  const list = z.object({ data: z.array(z.object({ sefurl: z.string() })).optional() }).parse(await response.json());
  const results: IsbnDetails[] = [];
  for (const item of (list.data ?? []).slice(0, 5)) {
    if (!/^[a-z0-9._-]+$/i.test(item.sefurl)) continue;
    const product = await fetch(`${DC_API}/products/${encodeURIComponent(item.sefurl)}`, init);
    if (!product.ok) continue;
    const payload = await product.json();
    const parsed = dcProduct.safeParse(payload);
    if (!parsed.success) continue;
    const isbn = normalizeIsbn(parsed.data.data.isbn ?? "") ?? normalizeIsbn(parsed.data.data.code ?? "");
    if (!isbn) continue;
    const details = parseDcProduct(payload, isbn);
    if (details) results.push(details);
  }
  return results;
}
export async function lookupIsbn(raw: string, signal?: AbortSignal, extra: { catalogue?: ExtraLookup; chintha?: ExtraLookup } = {}): Promise<{ details: IsbnDetails | null; message: string }> {
  const isbn = normalizeIsbn(raw);
  if (!isbn) throw new Error("Enter a valid ISBN-10 or ISBN-13 (usually starting 978 or 979).");
  let unavailable = false;
  const providers: { url?: string; parse?: (p: unknown, i: string) => IsbnDetails | null; dc?: true; fn?: ExtraLookup }[] = [
    { url: `https://openlibrary.org/api/books?bibkeys=ISBN:${isbn}&format=json&jscmd=data`, parse: parseOpenLibrary },
    { url: `https://www.googleapis.com/books/v1/volumes?q=isbn:${isbn}&maxResults=5`, parse: parseGoogleBooks },
  ];
  // Indian ISBNs (978-93 / 978-81) are best covered by the publisher catalogue; others try it last.
  if (/^97(8|9)(93|81)/.test(isbn13(isbn))) providers.unshift({ dc: true }); else providers.push({ dc: true });
  if (extra.chintha && /^97(8|9)(93|81)/.test(isbn13(isbn))) providers.splice(1, 0, { fn: extra.chintha });
  // Books staff already saved in Bookary win over every outside source.
  if (extra.catalogue) providers.unshift({ fn: extra.catalogue });
  for (const provider of providers) {
    if (signal?.aborted) throw new DOMException("Lookup cancelled", "AbortError");
    try {
      const init: RequestInit = { signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(8000)]) : AbortSignal.timeout(8000), credentials: "omit" };
      let details: IsbnDetails | null = null;
      if (provider.fn) details = await provider.fn(isbn13(isbn));
      else if (provider.dc) details = await fetchDcBooks(isbn, init);
      else if (provider.url && provider.parse) {
        const response = await fetch(provider.url, init);
        if (!response.ok) { unavailable = true; continue; }
        details = provider.parse(await response.json(), isbn);
      }
      if (details) return { details, message: "Check the edition and all details against your book before saving. Only empty fields will be filled." };
    } catch (error) {
      if (signal?.aborted) throw error;
      unavailable = true;
    }
  }
  return { details: null, message: unavailable ? "No details retrieved. A lookup service is unavailable or rate-limited. Try again later or enter the book manually; your ISBN is kept here." : "No matching edition found. Enter the details manually; your ISBN is kept here." };
}

/** Kerala publishers without a public catalogue; their books are found through Google Books' publisher field. */
export const OTHER_PUBLISHERS = ["Don Books", "Green Books", "Insight Publica", "Poorna Publications", "Kerala Bhasha Institute", "National Book Stall", "Current Books", "Olive Publications", "Mythri Books", "Kairali Books", "Saikatham Books", "H and C Books", "Kerala Book Store", "Lipi Publications", "Bala Sahitya Institute", "Logos Books", "Haritham Books", "Paridhi Publications", "Manorama Books", "Saindhava Books", "Sign Books", "Mankind Literature", "Kerala Sahitya Akademi", "Narayana Gurukula"];
const pubKey = (s: string) => s.toLowerCase().replace(/&/g, " and ").replace(/\b(publications?|publishers?|books?|pvt|ltd|the)\b/g, "").replace(/[^a-z\u0D00-\u0D7F]+/g, "");
/** Name from OTHER_PUBLISHERS that a listed publisher belongs to, if any. */
export function otherPublisherOf(publisher: string): string | null {
  const key = pubKey(publisher);
  if (!key) return null;
  return OTHER_PUBLISHERS.find(p => { const k = pubKey(p); return key.includes(k) || k.includes(key); }) ?? null;
}
/** Title-search results from Google Books, keeping only books from the listed Kerala publishers. */
export function parseGoogleTitleSearch(payload: unknown): IsbnDetails[] {
  const parsed = z.object({ items: z.array(z.unknown()).optional() }).safeParse(payload);
  if (!parsed.success) return [];
  const out: IsbnDetails[] = [];
  for (const item of parsed.data.items ?? []) {
    const volume = googleVolume.safeParse(item);
    if (!volume.success) continue;
    const b = volume.data.volumeInfo;
    const publisher = otherPublisherOf(b.publisher ?? "");
    if (!publisher) continue;
    const ids = (b.industryIdentifiers ?? []).map(id => normalizeIsbn(id.identifier)).filter((v): v is string => !!v);
    out.push({ isbn: ids[0] ? isbn13(ids[0]) : "", title: b.title, author: b.authors?.join(", ") ?? "", publisher: b.publisher ?? publisher, genre: b.categories?.[0] ?? "", language: ({ ml: "Malayalam", en: "English" } as Record<string, string>)[b.language ?? ""] ?? b.language ?? "", pages: b.pageCount ? String(b.pageCount) : "", year: yearOf(b.publishedDate), description: (b.description ?? "").replace(/<[^>]*>/g, ""), coverUrl: safeCover(b.imageLinks?.thumbnail), source: "Google Books" });
  }
  return out;
}

const STORE_NOISE = [
  /\b(buy|order|shop)\b[^.\n]*\b(online|book|books)\b[^.\n]*(\.|$)/gi,
  /\b(free (shipping|delivery)|cash on delivery|add to cart|in stock|out of stock|lowest price|best price|discount|offer price|mrp|rs\.?\s*\d+|₹\s*\d+)\b[^.\n]*(\.|$)/gi,
  /\b(isbn|sku|category|categories|tags?|share|weight|dimensions|binding|edition|pages?|language|publisher)\s*:[^\n]*/gi,
  /\b(read more|show more|description|reviews?\s*\(\d+\)|there are no reviews yet)\b\.?/gi,
];
/** Strips HTML, entities and online-store boilerplate so only the book's own synopsis remains. */
export function cleanDescription(raw: string | null | undefined, minimumLength = 20): string {
  let s = (raw ?? "").replace(/<br\s*\/?>(\s*)/gi, "\n").replace(/<[^>]*>/g, " ");
  const ent: Record<string, string> = { nbsp: " ", amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", hellip: "…", ndash: "–", mdash: "—", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", zwj: "\u200D", zwnj: "\u200C" };
  s = s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&([a-z]+);/gi, (m, n) => ent[n.toLowerCase()] ?? m);
  s = normalizeMalayalam(s);
  for (const re of STORE_NOISE) s = s.replace(re, " ");
  s = s.replace(/https?:\/\/\S+/g, " ").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").replace(/\n{2,}/g, "\n").trim();
  return s.length < minimumLength ? "" : s;
}
const CHILLU: Record<string, string> = { "ണ": "ൺ", "ന": "ൻ", "ര": "ർ", "ല": "ൽ", "ള": "ൾ", "ക": "ൿ" };
/** Turns legacy consonant + virama + ZWJ into atomic chillu letters and drops stray zero-width marks. */
export function normalizeMalayalam(s: string): string {
  return s.replace(/&(zwj|zwnj);/gi, m => (m.toLowerCase() === "&zwj;" ? "\u200D" : "\u200C"))
    .replace(/([ണനരലളക])\u0D4D\u200D/g, (_, c: string) => CHILLU[c] ?? c)
    .replace(/[\u200B\u200D\uFEFF]/g, "").replace(/\u200C(?![\u0D00-\u0D7F])/g, "");
}
/** Natural order for rack/shelf codes: A-2 before A-10, empty last. */
export function compareShelf(a: string | null | undefined, b: string | null | undefined): number {
  if (!a) return b ? 1 : 0; if (!b) return -1;
  return a.localeCompare(b, "en", { numeric: true, sensitivity: "base" });
}
