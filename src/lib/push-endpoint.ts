/** Only browser-vendor push services may receive device notification payloads. */
export function isTrustedPushEndpoint(endpoint: string): boolean {
  try {
    const url = new URL(endpoint);
    if (url.protocol !== "https:" || url.username || url.password || url.port || url.hash) return false;
    if (url.pathname === "/") return false;
    const host = url.hostname;
    return host === "fcm.googleapis.com"
      || host === "web.push.apple.com"
      || host === "updates.push.services.mozilla.com"
      || /^[a-z0-9-]+\.notify\.windows\.com$/.test(host);
  } catch {
    return false;
  }
}

/** Redirects must never bypass the trusted destination check. */
export async function sendTrustedPush(
  endpoint: string,
  init: RequestInit,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (!isTrustedPushEndpoint(endpoint)) throw new Error("Untrusted push destination");
  return fetcher(endpoint, { ...init, redirect: "error" });
}