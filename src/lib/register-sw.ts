// Guarded service-worker registration. Registers ONLY in the published production
// site — never in dev, Lovable preview, or inside an iframe. Includes a `?sw=off`
// kill-switch that unregisters any matching /sw.js registration.

const SW_URL = "/sw.js";

function isPreviewHost(hostname: string): boolean {
  if (hostname.startsWith("id-preview--") || hostname.startsWith("preview--")) return true;
  if (hostname === "lovableproject.com" || hostname.endsWith(".lovableproject.com")) return true;
  if (hostname === "lovableproject-dev.com" || hostname.endsWith(".lovableproject-dev.com")) return true;
  if (hostname === "beta.lovable.dev" || hostname.endsWith(".beta.lovable.dev")) return true;
  return false;
}

async function unregisterMatching(): Promise<void> {
  if (!("serviceWorker" in navigator)) return;
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(
      regs
        .filter((r) => {
          const url = r.active?.scriptURL || r.waiting?.scriptURL || r.installing?.scriptURL || "";
          return url.endsWith(SW_URL);
        })
        .map((r) => r.unregister()),
    );
  } catch {
    /* ignore */
  }
}

export function registerServiceWorker(): void {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;

  const inIframe = window.self !== window.top;
  const url = new URL(window.location.href);
  const killSwitch = url.searchParams.get("sw") === "off";
  const hostname = window.location.hostname;

  if (inIframe || killSwitch || isPreviewHost(hostname)) {
    void unregisterMatching();
    return;
  }

  window.addEventListener("load", () => {
    navigator.serviceWorker
      // updateViaCache: "none" stops the browser reusing a cached sw.js, so a new
      // deploy's worker (and its fresh asset hashes) is picked up immediately.
      .register(SW_URL, { scope: "/", updateViaCache: "none" })
      .then((reg) => {
        // Check for a newer worker right away and whenever the tab regains focus.
        const check = () => { void reg.update().catch(() => undefined); };
        check();
        document.addEventListener("visibilitychange", () => {
          if (document.visibilityState === "visible") check();
        });
      })
      .catch(() => {
        /* ignore registration errors */
      });

    // When a new worker takes control (e.g. after a deploy), reload once so the
    // page never keeps running against a stale cached shell — the failure mode
    // that broke sign-in after publishes.
    let reloaded = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (reloaded) return;
      reloaded = true;
      // Staff in Admin may be midway through a review: let them choose when to reload.
      if (window.location.pathname.startsWith("/admin")) {
        void import("sonner").then(({ toast }) => toast("A new version of Bookary is ready.", {
          description: "Reload when you reach a good stopping point.",
          duration: Infinity,
          action: { label: "Reload", onClick: () => window.location.reload() },
        }));
        return;
      }
      window.location.reload();
    });
  });
}

