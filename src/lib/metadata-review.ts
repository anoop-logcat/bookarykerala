import type { IsbnDetails } from './isbn';

export const REVIEW_FIELDS = [
  ['title', 'Title', 'title'], ['author', 'Author', 'author'], ['isbn', 'ISBN', 'isbn'],
  ['publisher', 'Publisher', 'publisher'], ['pages', 'Pages', 'pages'],
  ['published_year', 'Publication year', 'year'], ['language', 'Language', 'language'],
  ['genre', 'Genre', 'genre'], ['description', 'Description', 'description'],
  ['cover_url', 'Cover', 'coverUrl'],
] as const;
export type ReviewField = typeof REVIEW_FIELDS[number][0];
export function metadataPatch(details: IsbnDetails, selected: ReviewField[]) {
  const patch: Partial<Record<Exclude<ReviewField, 'pages' | 'published_year'>, string>> & { pages?: number; published_year?: number } = {};
  for (const [column, , key] of REVIEW_FIELDS) {
    const value = details[key].trim();
    if (!selected.includes(column) || !value) continue;
    if (column === 'pages' || column === 'published_year') {
      if (!/^\d+$/.test(value) || Number(value) <= 0) throw new Error('Pages and year must be positive whole numbers.');
      patch[column] = Number(value);
    } else patch[column] = value;
  }
  return patch;
}

/** Where a book sits in Enrich: waiting, publisher data found, not found anywhere, data used, or marked done. */
export type EnrichArea = 'waiting' | 'found' | 'missing' | 'used' | 'done';
type FoundLike = { isbn: string; coverUrl: string; description: string };
type BookLike = { isbn?: string | number | null; cover_url?: string | number | null; description?: string | number | null };

/** True when the book already carries the publisher's ISBN, cover or description (data was used earlier). */
export function publisherDataApplied(book: BookLike, found: FoundLike): boolean {
  const same = (a: unknown, b: string) => !!b.trim() && String(a ?? '').replace(/[\s-]/g, '').toLowerCase() === b.replace(/[\s-]/g, '').toLowerCase();
  return same(book.isbn, found.isbn) || same(book.cover_url, found.coverUrl) || same(book.description, found.description);
}

export function enrichArea(book: BookLike, match: { found: FoundLike } | null | 'error' | undefined, flags: { used?: boolean; done?: boolean; complete: boolean }): EnrichArea {
  const found = match && match !== 'error' ? match.found : null;
  if (flags.done) return 'done';
  if (flags.used || (found && publisherDataApplied(book, found))) return 'used';
  if (found) return 'found';
  if (match === null) return 'missing';
  return 'waiting';
}

/** Work queues deliberately exclude Used/Done from the active matching views. */
export type MetadataQueue = 'all' | 'found' | 'exact' | 'review' | 'missing' | 'used' | 'done';
export function inMetadataQueue(queue: MetadataQueue, area: EnrichArea, status?: string): boolean {
  if (queue === 'all') return true;
  if (queue === 'exact') return area === 'found' && status === 'verified';
  if (queue === 'review') return area === 'found' && (status === 'review' || status === 'conflict');
  return area === queue;
}

/** Same rule as the database's title_key_of: copies of one title share their metadata across libraries. */
export function titleGroupKey(r: { id: string; title?: string | null; author?: string | null }): string {
  const norm = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
  const t = norm(r.title); const a = norm(r.author);
  return t && a ? `${t}|${a}` : `id:${r.id}`;
}
/** Groups copies by title and writer, keeping the input order inside and across groups. */
export function groupCopies<T extends { id: string; title?: string | null; author?: string | null }>(rows: T[]): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const r of rows) { const k = titleGroupKey(r); const g = out.get(k); if (g) g.push(r); else out.set(k, [r]); }
  return out;
}
