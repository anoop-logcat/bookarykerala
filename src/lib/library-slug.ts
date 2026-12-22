/** Library URLs contain only ASCII letters, digits, hyphens, and underscores. */
export function isValidLibrarySlug(slug: string): boolean {
  return /^[a-zA-Z0-9_-]+$/.test(slug);
}