/**
 * Readable book links: `/books/<title>-<library>-<first 8 characters of the id>`.
 * The short id keeps every link unique without a database lookup table, and the
 * older links that used the full id keep working.
 */
const FULL_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHORT_ID = /(?:^|-)([0-9a-f]{8})$/i;

export type BookRef = { id: string } | { prefix: string };

export function slugPart(value: string | null | undefined, max = 60): string {
  return (value ?? "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/, "");
}

/** The `$id` value for a book link; falls back to the raw id when it is not a standard id. */
export function bookParam(
  book: { id: string; title?: string | null; library_id?: string | null },
  library?: string | null | ReadonlyArray<{ id: string; slug?: string | null }>,
): string {
  if (!FULL_ID.test(book.id)) return book.id;
  const librarySlug = typeof library === "string" || library == null
    ? library
    : library.find((l) => l.id === book.library_id)?.slug;
  return [slugPart(book.title), slugPart(librarySlug, 40), book.id.slice(0, 8).toLowerCase()].filter(Boolean).join("-");
}

/** Reads a link value back into a full id or an id prefix; null when it cannot name a book. */
export function parseBookParam(param: string | null | undefined): BookRef | null {
  const value = (param ?? "").trim();
  if (!value) return null;
  if (FULL_ID.test(value)) return { id: value.toLowerCase() };
  const short = value.match(SHORT_ID)?.[1];
  return short ? { prefix: short.toLowerCase() } : null;
}

/** Inclusive id range covered by a short id, for a range filter on the id column. */
export function prefixRange(prefix: string): [string, string] {
  return [`${prefix}-0000-0000-0000-000000000000`, `${prefix}-ffff-ffff-ffff-ffffffffffff`];
}
