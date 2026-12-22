import { chinthaProducts, parseChinthaPage } from "./isbn-chintha";
import { mathrubhumiProducts, parseMathrubhumiPage } from "./isbn-mathrubhumi";
import { classifyMatch, type BookMatch, type CatalogueBook, type FoundMetadata, type MatchStatus } from "./metadata-match";
import type { IsbnDetails } from "./isbn";

export type StoreSource = "chintha" | "mathrubhumi";

/** Title search on a publisher store; returns parsed product pages with their links. */
export async function searchStoreTitles(title: string, source: StoreSource, timeoutMs = 12000): Promise<{ details: IsbnDetails; url: string }[]> {
  const init = (): RequestInit => ({ headers: { "User-Agent": "Mozilla/5.0 (Bookary title lookup)" }, signal: AbortSignal.timeout(timeoutMs), redirect: "follow" });
  const q = encodeURIComponent(title);
  const chintha = source === "chintha";
  const search = await fetch(chintha ? `https://www.chinthapublishers.com/ml/catalogsearch/result/?q=${q}` : `https://www.mbibooks.com/?s=${q}&post_type=product`, init());
  if (!search.ok) return [];
  const html = await search.text();
  const urls = chintha ? chinthaProducts(html) : mathrubhumiProducts(html);
  const pages = await Promise.all(urls.map(async (u) => { try { const r = await fetch(u, init()); return r.ok ? await r.text() : ""; } catch { return ""; } }));
  const out: { details: IsbnDetails; url: string }[] = [];
  pages.forEach((p, i) => {
    const details = p ? (chintha ? parseChinthaPage(p) : parseMathrubhumiPage(p)) : null;
    const url = urls[i];
    if (details && url) out.push({ details, url });
  });
  return out;
}

export function storeFound(d: IsbnDetails, url: string): FoundMetadata {
  const ml = /[\u0D00-\u0D7F]/.test(d.title);
  const pages = Number(d.pages), year = Number(d.year);
  return {
    source: d.source === "Chintha Publishers" ? "Chintha Publishers" : "Mathrubhumi Books",
    url, title: ml ? "" : d.title, titleMl: ml ? d.title : "", author: d.author, isbn: d.isbn, publisher: d.publisher,
    pages: Number.isFinite(pages) && pages > 0 ? pages : null, year: Number.isFinite(year) && year > 0 ? year : null,
    coverUrl: d.coverUrl, description: d.description, language: d.language,
    ...(d.genre ? { genre: d.genre } : {}),
  };
}

/** Chintha first, then Mathrubhumi; only exact title matches count, and a store that lists no writer is always "review". */
export async function findStoreMatch(book: CatalogueBook, timeoutMs = 12000): Promise<BookMatch> {
  const rank: Record<MatchStatus, number> = { verified: 3, review: 2, conflict: 1 };
  let best: BookMatch = null;
  for (const source of ["chintha", "mathrubhumi"] as const) {
    for (const term of [book.title_ml, book.title]) {
      if (!term || term.trim().length < 3) continue;
      let hits: { details: IsbnDetails; url: string }[] = [];
      try { hits = await searchStoreTitles(term.trim(), source, timeoutMs); } catch { continue; }
      for (const h of hits) {
        const found = storeFound(h.details, h.url);
        const status = classifyMatch(book, found);
        if (status && (!best || rank[status] > rank[best.status])) best = { status, found };
      }
      if (best) return best;
    }
  }
  return best;
}
