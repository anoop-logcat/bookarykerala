import { normalizeMalayalam } from "./isbn";
import type { IsbnDetails } from "./isbn";

const HOST = "https://www.mbibooks.com";
const decode = (s: string) => normalizeMalayalam(s).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/&#8211;/g, "-").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

/** Product page links on a Mathrubhumi Books search page (own host only). */
export function mathrubhumiProducts(html: string, max = 3): string[] {
  const out = [...html.matchAll(/href="(https:\/\/www\.mbibooks\.com\/product\/[a-z0-9-]+\/)"/gi)].map(m => m[1]);
  return [...new Set(out)].slice(0, max);
}

/** Reads title, synopsis and cover from a Mathrubhumi product page. The store publishes no ISBN or author. */
export function parseMathrubhumiPage(html: string): IsbnDetails | null {
  const title = decode(html.match(/<h1[^>]*class="[^"]*product_title[^"]*"[^>]*>([\s\S]*?)<\/h1>/)?.[1] ?? "");
  if (!title) return null;
  const cover = html.match(/class="[^"]*wp-post-image[^"]*"[^>]+src="([^"]+)"/)?.[1] ?? "";
  const description = decode(html.match(/property="og:description" content="([^"]*)"/)?.[1] ?? "");
  return { isbn: "", title, author: "", publisher: "Mathrubhumi Books", genre: "", language: /[\u0D00-\u0D7F]/.test(title) ? "Malayalam" : "", pages: "", year: "", description, coverUrl: cover.startsWith(HOST) ? cover : "", source: "Mathrubhumi Books" };
}
