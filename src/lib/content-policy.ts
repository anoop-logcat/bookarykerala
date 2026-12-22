// Only public catalogue reading paths bypass sign-in; personal shelves stay private.
export function isPublicCataloguePath(pathname: string): boolean {
  return /^\/(books\/[^/]+|libraries(?:\/[^/]+)?|genres(?:\/[^/]+)?|writers(?:\/[^/]+)?|languages(?:\/[^/]+)?|search)\/?$/.test(pathname);
}

// Conservative ad serving: reviewed long-form book content, never utility pages.
export function isAdEligiblePath(pathname: string): boolean {
  return /^\/books\/[^/]+\/?$/.test(pathname);
}

export function hasSubstantialDescription(description: string | null | undefined): boolean {
  return (description ?? "").replace(/\s+/g, " ").trim().length >= 300;
}
// Catalogue entries without a synopsis carry a one-line filler ("… രചിച്ച നോവൽ. / A novel by …"); only pages with a real synopsis are offered to search engines.
const AUTO_DESCRIPTION = /രചിച്ച [^.]*\. \/ An? /;
export function isIndexableDescription(description: string | null | undefined): boolean {
  const text = (description ?? "").replace(/\s+/g, " ").trim();
  return text.length >= 120 && !AUTO_DESCRIPTION.test(text);
}
