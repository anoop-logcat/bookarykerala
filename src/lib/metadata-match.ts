import { z } from "zod";
import { normalizeIsbn, isbn13 } from "./isbn";

/** Publisher record found for a catalogue book. */
export type FoundMetadata = {
  source: "DC Books" | "Chintha Publishers" | "Mathrubhumi Books" | "Google Books";
  url: string;
  title: string;
  titleMl: string;
  author: string;
  isbn: string;
  publisher: string;
  pages: number | null;
  year: number | null;
  coverUrl: string;
  description: string;
  language: string;
  /** Publisher's own category; present (even when empty) once the extra details below were read. */
  genre?: string;
  categories?: string[];
  edition?: string;
  format?: string;
  binding?: string;
  /** Publisher's list price in rupees. Reference only: Bookary keeps its own rent price. */
  price?: number | null;
};

export type MatchStatus = "verified" | "review" | "conflict";

export type CatalogueBook = {
  title: string | null;
  title_ml: string | null;
  author: string | null;
  author_ml: string | null;
};

// Legacy chillu letters used in older catalogue entries → modern Unicode.
const CHILLU: Record<string, string> = { "൯": "ൻ", "൪": "ർ", "൮": "ൽ", "൭": "ൾ", "ൺ": "ൺ" };

export function tokens(raw: string | null | undefined): string[] {
  const text = (raw ?? "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[൯൪൮൭]/g, (c) => CHILLU[c] ?? c)
    .replace(/[\u200c\u200d]/g, "");
  return (text.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).filter((t) => t.length > 1);
}

function editDistanceAtMostOne(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** Same title words, ignoring order and spacing; a longer title never matches a shorter one. */
export function sameTitle(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = tokens(a), y = tokens(b);
  if (!x.length || !y.length) return false;
  if (x.join("") === y.join("")) return true;
  return x.length === y.length && [...x].sort().join(" ") === [...y].sort().join(" ");
}

// Known pen names that refer to the same writer.
const ALIASES: string[][] = [
  ["kamala das", "madhavikkutty", "madhavikutty", "kamala surayya"],
  ["vaikom muhammad basheer", "basheer"],
  ["o v vijayan", "vijayan o v"],
];

/** "exact": every significant name word matches; "close": spelling variant or pen name; "none": different writer. */
export function authorMatch(ours: string[], theirs: string): "exact" | "close" | "none" {
  const theirTokens = tokens(theirs).filter((t) => t.length > 2);
  if (!theirTokens.length) return "none";
  for (const name of ours) {
    const own = tokens(name).filter((t) => t.length > 2);
    if (!own.length) continue;
    const exact = own.filter((t) => theirTokens.includes(t)).length;
    if (exact === own.length || exact === theirTokens.length) return "exact";
  }
  for (const name of ours) {
    const own = tokens(name).filter((t) => t.length > 2);
    const fuzzy = own.filter((t) => theirTokens.some((u) => t.length >= 4 && editDistanceAtMostOne(t, u))).length;
    if (own.length && fuzzy >= Math.min(own.length, theirTokens.length)) return "close";
    const key = tokens(name).join(" ");
    const theirKey = tokens(theirs).join(" ");
    if (ALIASES.some((group) => group.includes(key) && group.includes(theirKey))) return "close";
  }
  return "none";
}

/** Exact title + same writer is verified; a spelling variant, pen name or missing writer needs review; another writer is a conflict. */
export function classifyMatch(book: CatalogueBook, found: Pick<FoundMetadata, "title" | "titleMl" | "author">): MatchStatus | null {
  const titleOk = sameTitle(book.title, found.title) || sameTitle(book.title_ml, found.titleMl) || sameTitle(book.title_ml, found.title);
  if (!titleOk) return null;
  // Some stores list no writer: the title matches, but staff must check the writer.
  if (!found.author.trim()) return "review";
  const who = authorMatch([book.author ?? "", book.author_ml ?? ""], found.author);
  return who === "exact" ? "verified" : who === "close" ? "review" : "conflict";
}

const DC_API = "https://dcbookstore.com/dc-admin/api/v1";
const dcProduct = z.object({ data: z.object({
  title: z.string(), sefurl: z.string().optional(),
  isbn: z.string().nullable().optional(), code: z.string().nullable().optional(),
  language: z.string().nullable().optional(), publishing_date: z.string().nullable().optional(),
  pages: z.union([z.number(), z.string()]).nullable().optional(), summary: z.string().nullable().optional(),
  malayalam_title: z.string().nullable().optional(), image: z.string().nullable().optional(),
  authors: z.array(z.object({ name: z.string() })).optional(),
  publisher: z.object({ name: z.string() }).nullable().optional(),
  categories: z.array(z.object({ name: z.string() })).nullable().optional(),
  edition: z.string().nullable().optional(), format: z.string().nullable().optional(), binding: z.string().nullable().optional(),
  actual_price: z.union([z.number(), z.string()]).nullable().optional(),
}) });

function httpsUrl(raw: string | null | undefined): string {
  const value = (raw ?? "").trim();
  try { return new URL(value).protocol === "https:" ? value : ""; } catch { return ""; }
}

export function parseDcRecord(payload: unknown, slug: string): FoundMetadata | null {
  const parsed = dcProduct.safeParse(payload);
  if (!parsed.success) return null;
  const b = parsed.data.data;
  const rawIsbn = [b.isbn, b.code].map((v) => (v ? normalizeIsbn(v) : null)).find(Boolean);
  const pages = Number(b.pages);
  const year = Number((b.publishing_date ?? "").match(/\b(?:18|19|20)\d{2}\b/)?.[0]);
  const categories = (b.categories ?? []).map((c) => c.name.trim()).filter(Boolean);
  const price = Number(b.actual_price);
  return {
    source: "DC Books",
    url: `https://dcbookstore.com/books/${slug}`,
    title: b.title.trim(),
    titleMl: (b.malayalam_title ?? "").trim(),
    author: (b.authors ?? []).map((a) => a.name.trim()).join(", "),
    isbn: rawIsbn ? isbn13(rawIsbn) : "",
    publisher: (b.publisher?.name ?? "").trim(),
    pages: Number.isFinite(pages) && pages > 0 ? pages : null,
    year: Number.isFinite(year) && year > 0 ? year : null,
    coverUrl: httpsUrl(b.image),
    description: (b.summary ?? "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim(),
    language: (b.language ?? "").trim(),
    genre: categories[0] ?? "",
    categories,
    edition: (b.edition ?? "").trim(),
    format: (b.format ?? "").trim(),
    binding: (b.binding ?? "").trim(),
    price: Number.isFinite(price) && price > 0 ? price : null,
  };
}

/** Saved DC Books matches from before genre, edition, format, binding and price were read. */
export function needsDcExtras(found: FoundMetadata): boolean {
  return found.source === "DC Books" && found.genre === undefined;
}
/** Adds the publisher's extra details to a saved match without touching the values its match status was based on. */
export function withDcExtras(saved: FoundMetadata, fresh: FoundMetadata): FoundMetadata {
  return { ...saved, genre: fresh.genre ?? "", categories: fresh.categories ?? [], edition: fresh.edition ?? "", format: fresh.format ?? "", binding: fresh.binding ?? "", price: fresh.price ?? null };
}
/** Reads one DC Books record again from the address stored with a match. */
export async function fetchDcRecord(url: string, signal?: AbortSignal): Promise<FoundMetadata | null> {
  const slug = url.split("/books/")[1] ?? "";
  if (!/^[a-z0-9._-]+$/i.test(slug)) return null;
  const res = await fetch(`${DC_API}/products/${encodeURIComponent(slug)}`, signal ? { signal } : {});
  return res.ok ? parseDcRecord(await res.json(), slug) : null;
}
/** Publisher details Bookary has no field for, shown beside a match for reference. */
export function extraDetails(found: FoundMetadata): [string, string][] {
  const out: [string, string][] = [["Edition", found.edition ?? ""], ["Format", found.format ?? ""], ["Binding", found.binding ?? ""], ["List price", found.price ? `₹${found.price}` : ""], ["Categories", (found.categories ?? []).length > 1 ? (found.categories ?? []).join(", ") : ""]];
  return out.filter(([, v]) => v);
}

export type BookMatch = { status: MatchStatus; found: FoundMetadata } | null;

/** Search DC Books by title and return the best candidate that passes the title rule. */
export async function findDcMatch(book: CatalogueBook, signal?: AbortSignal): Promise<BookMatch> {
  const rank: Record<MatchStatus, number> = { verified: 3, review: 2, conflict: 1 };
  let best: BookMatch = null;
  const seen = new Set<string>();
  for (const term of [book.title_ml, book.title]) {
    if (!term || term.trim().length < 3) continue;
    const res = await fetch(`${DC_API}/search?keyword=${encodeURIComponent(term.trim())}&category=all&per_page=5&page=1`, signal ? { signal } : {});
    if (!res.ok) continue;
    const list = z.object({ data: z.array(z.object({ sefurl: z.string() })).optional() }).safeParse(await res.json());
    for (const item of (list.success ? list.data.data ?? [] : []).slice(0, 4)) {
      if (seen.has(item.sefurl) || !/^[a-z0-9._-]+$/i.test(item.sefurl)) continue;
      seen.add(item.sefurl);
      const detail = await fetch(`${DC_API}/products/${encodeURIComponent(item.sefurl)}`, signal ? { signal } : {});
      if (!detail.ok) continue;
      const found = parseDcRecord(await detail.json(), item.sefurl);
      if (!found) continue;
      const status = classifyMatch(book, found);
      if (status && (!best || rank[status] > rank[best.status])) best = { status, found };
      if (best?.status === "verified") return best;
    }
  }
  return best;
}
