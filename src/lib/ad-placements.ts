/**
 * Where sponsor (uploaded) ads may appear. Admins pick pages per ad; an empty
 * list means "every reader page". Sign-in, password reset, admin and API paths
 * never show sponsor ads.
 */
export type AdPageKey =
  | "home"
  | "search"
  | "book"
  | "libraries"
  | "writers"
  | "genres"
  | "languages"
  | "reader"
  | "info";

export type AdPageInfo = { key: AdPageKey; label: string; paths: string };

export const AD_PAGES: readonly AdPageInfo[] = [
  { key: "home", label: "Home", paths: "/, /home" },
  { key: "search", label: "Search & catalogue", paths: "/search" },
  { key: "book", label: "Book pages", paths: "/books/…" },
  { key: "libraries", label: "Libraries", paths: "/libraries, /libraries/…" },
  { key: "writers", label: "Writers", paths: "/writers, /writers/…" },
  { key: "genres", label: "Genres", paths: "/genres, /genres/…" },
  { key: "languages", label: "Languages", paths: "/languages, /languages/…" },
  { key: "reader", label: "Reader pages", paths: "/diary, /loved, /profile, /tracking, /u/…" },
  { key: "info", label: "Info pages", paths: "/about, /contact, /privacy, /terms" },
] as const;

const KEYS = new Set<string>(AD_PAGES.map((p) => p.key));

export function adPageForPath(pathname: string): AdPageKey | null {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/" || p === "/home") return "home";
  if (p === "/search") return "search";
  if (/^\/books\/[^/]+$/.test(p)) return "book";
  if (/^\/libraries(\/[^/]+)?$/.test(p)) return "libraries";
  if (/^\/writers(\/[^/]+)?$/.test(p)) return "writers";
  if (/^\/genres(\/[^/]+)?$/.test(p)) return "genres";
  if (/^\/languages(\/[^/]+)?$/.test(p)) return "languages";
  if (/^\/(diary|loved|profile|tracking)$/.test(p) || /^\/u\/[^/]+$/.test(p)) return "reader";
  if (/^\/(about|contact|privacy|terms)$/.test(p)) return "info";
  return null;
}

/** Keeps only known page keys; an empty result means every reader page. */
export function normalizePlacements(placements: readonly string[] | null | undefined): AdPageKey[] {
  return (placements ?? []).filter((k): k is AdPageKey => KEYS.has(k));
}

export function adShowsOnPath(placements: readonly string[] | null | undefined, pathname: string): boolean {
  const page = adPageForPath(pathname);
  if (!page) return false;
  const chosen = normalizePlacements(placements);
  return chosen.length === 0 || chosen.includes(page);
}

export function describePlacements(placements: readonly string[] | null | undefined): string {
  const chosen = normalizePlacements(placements);
  if (chosen.length === 0 || chosen.length === AD_PAGES.length) return "All reader pages";
  return AD_PAGES.filter((p) => chosen.includes(p.key)).map((p) => p.label).join(", ");
}
