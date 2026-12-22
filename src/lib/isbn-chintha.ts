import { normalizeMalayalam } from "./isbn";
import type { IsbnDetails } from "./isbn";

const HOST = "https://www.chinthapublishers.com";
const decode = (s: string) => normalizeMalayalam(s).replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&#0?39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

/** First product page link on a Chintha search page, restricted to their own host. */
export function chinthaFirstProduct(html: string): string | null {
  const m = html.match(/class="product-item-link"\s+href="(https:\/\/www\.chinthapublishers\.com\/ml\/[a-z0-9-]+\.html)"/i);
  return m?.[1] ?? null;
}

function attr(html: string, label: string): string {
  const re = new RegExp(`${label}\\s*:?\\s*</label>\\s*<span class="value">([^<]*)</span>`);
  return decode(html.match(re)?.[1] ?? "");
}

/** Parses a Chintha product page; returns null unless its ISBN is exactly this edition. */
export function parseChinthaProduct(html: string, isbn13: string): IsbnDetails | null {
  const sku = html.match(/itemprop="sku">\s*([0-9Xx-]+)\s*</)?.[1]?.replace(/-/g, "");
  if (sku !== isbn13) return null;
  return parseChinthaPage(html);
}

/** All product page links on a Chintha search page (own host only), first few results. */
export function chinthaProducts(html: string, max = 3): string[] {
  const out = [...html.matchAll(/class="product-item-link"\s+href="(https:\/\/www\.chinthapublishers\.com\/ml\/[a-z0-9-]+\.html)"/gi)].map(m => m[1]);
  return [...new Set(out)].slice(0, max);
}

/** Parses any Chintha product page; ISBN comes from the page itself and may be empty. */
export function parseChinthaPage(html: string): IsbnDetails | null {
  const sku = html.match(/itemprop="sku">\s*([0-9Xx-]+)\s*</)?.[1]?.replace(/-/g, "") ?? "";
  const isbn13 = /^97[89]\d{10}$/.test(sku) ? sku : "";
  const title = decode(html.match(/itemprop="name">([^<]+)</)?.[1] ?? "");
  if (!title) return null;
  const cover = html.match(/"full":"(https:\\\/\\\/www\.chinthapublishers\.com\\\/media\\\/catalog\\\/product[^"]+)"/)?.[1]?.replace(/\\\//g, "/") ?? "";
  const year = attr(html, "പ്രസിദ്ധീകരിച്ച വർഷം").match(/\b(?:18|19|20)\d{2}\b/)?.[0] ?? "";
  const pages = attr(html, "പേജ് ").match(/\d+/)?.[0] ?? "";
  const genre = attr(html, "വിഭാഗം");
  const description = decode(html.match(/<div class="value" itemprop="description">([\s\S]*?)<\/div>/)?.[1] ?? "");
  const lang = decode(html.match(/ഭാഷ:[\s\S]{0,200}?(Malayalam|English|Tamil|Hindi)/)?.[1] ?? "");
  return { isbn: isbn13, title, author: "", publisher: "Chintha Publishers", genre: genre === "-" ? "" : genre, language: lang || "Malayalam", pages, year, description, coverUrl: cover.startsWith(HOST) ? cover : "", source: "Chintha Publishers" };
}
