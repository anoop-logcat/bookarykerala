const STORAGE_BUCKETS = new Set([
  "book_covers", "book-covers", "avatars", "library_assets", "library-assets",
  "library-posts", "book-covers-private", "app-assets",
]);

/** Extract an object key without treating private/signed images as public. */
export function storageImagePath(value: string | null | undefined, bucket: string): string | null {
  const input = value?.trim();
  if (!input) return null;
  const match = input.match(/\/storage\/v1\/(?:object|render\/image)\/(?:public|sign|authenticated)\/([^/]+)\/([^?#]+)/);
  if (match) {
    if (match[1] !== bucket) return null;
    try { return decodeURIComponent(match[2]); } catch { return null; }
  }
  if (/^(?:https?:|data:|blob:|\/\/)/i.test(input)) return null;
  const path = input.replace(/^\/+/, "").split(/[?#]/)[0];
  if (input.startsWith("/") && !path.startsWith(`${bucket}/`)) return null;
  if (STORAGE_BUCKETS.has(path.split("/")[0]) && !path.startsWith(`${bucket}/`)) return null;
  return path.startsWith(`${bucket}/`) ? path.slice(bucket.length + 1) : path;
}

/** Resolve public storage objects against the deployment's configured backend. */
export function resolveImageUrl(
  value: string | null | undefined,
  bucket?: string,
  backendUrl = import.meta.env?.VITE_SUPABASE_URL,
): string | null {
  const input = value?.trim();
  if (!input) return null;
  if (/^(?:storage\/v1\/|object\/public\/)/.test(input)) {
    return resolveImageUrl(input.startsWith("storage/") ? `/${input}` : `/storage/v1/${input}`, bucket, backendUrl);
  }
  if (/^(?:data:image\/|blob:)/i.test(input)) return input;
  // These endpoints only exist on the original preview host.
  if (input.includes("/__l5e/assets-v1/") || /gpt-engineer-file-uploads|gptengineer\.run/i.test(input)) return null;
  const match = input.match(/\/storage\/v1\/(object|render\/image)\/(public|sign|authenticated)\/([^/]+)\/([^?#]+)/);
  if (match) {
    let source: URL | null = null;
    try { source = new URL(input); } catch { /* relative storage endpoint */ }
    // Do not redirect unrelated third-party storage services.
    if (source && !/\.supabase\.(co|in)$/i.test(source.hostname) && source.origin !== backendUrl?.replace(/\/$/, "")) return input;
    const base = backendUrl?.replace(/\/+$/, "");
    if (!base) return null;
    // Signatures are project-specific: keep current signatures, never transplant old tokens.
    if (match[2] !== "public") return source?.origin === base ? input : null;
    return `${base}${input.slice(input.indexOf("/storage/v1/"))}`;
  }
  if (/^https?:\/\//i.test(input)) return input;
  if (input.startsWith("//")) return `https:${input}`;
  if (/^[a-z][a-z\d+.-]*:/i.test(input)) return null;
  const path = input.replace(/^\/+/, "");
  const first = path.split("/")[0];
  const knownBucket = STORAGE_BUCKETS.has(first) ? first : bucket;
  if (knownBucket && (!input.startsWith("/") || STORAGE_BUCKETS.has(first))) {
    const base = backendUrl?.replace(/\/+$/, "");
    if (!base) return null;
    const key = first === knownBucket ? path.slice(first.length + 1) : path;
    if (!key) return null;
    const encodedKey = key.split("/").map((part) => {
      try { return encodeURIComponent(decodeURIComponent(part)); } catch { return encodeURIComponent(part); }
    }).join("/");
    return `${base}/storage/v1/object/public/${knownBucket}/${encodedKey}`;
  }
  return input.startsWith("/") ? input : null;
}