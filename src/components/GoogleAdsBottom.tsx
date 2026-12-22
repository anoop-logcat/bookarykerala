import { useEffect, useRef, useState } from "react";
import { useIsStaff } from "@/lib/admin";
import { useRouterState } from "@tanstack/react-router";

export { isAdEligiblePath } from "@/lib/content-policy";
import { isAdEligiblePath } from "@/lib/content-policy";

/**
 * Google AdSense anchor unit pinned to the bottom of the viewport.
 *
 * The publisher account (ca-pub-9114941752959106) is the default client and can
 * be overridden with VITE_ADSENSE_CLIENT. VITE_ADSENSE_SLOT selects a specific
 * ad unit; without it only the Auto ads script loads and no fixed unit renders.
 *
 * Ads are hidden for staff (admins/librarians) — only signed-out visitors and
 * reader accounts see them.
 */
export const ADSENSE_CLIENT =
  (import.meta.env.VITE_ADSENSE_CLIENT as string | undefined) || "ca-pub-9114941752959106";
/** Responsive display unit used for the bottom anchor when no override is set. */
const DEFAULT_SLOT = "7716159286";
const SLOT = (import.meta.env.VITE_ADSENSE_SLOT as string | undefined) || DEFAULT_SLOT;

export function GoogleAdsBottom() {
  const pushed = useRef(false);
  const insRef = useRef<HTMLModElement | null>(null);
  const isStaff = useIsStaff();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);

  const visible = hydrated && !!ADSENSE_CLIENT && !!SLOT && !isStaff && isAdEligiblePath(pathname);

  // The unit is requested only once the <ins> is actually in the DOM, otherwise
  // AdSense has nothing to fill and the slot silently stays empty.
  useEffect(() => {
    if (!visible || pushed.current) return;
    if (!insRef.current) return;

    pushed.current = true;

    const id = "adsbygoogle-js";
    if (!document.getElementById(id)) {
      const s = document.createElement("script");
      s.id = id;
      s.async = true;
      s.crossOrigin = "anonymous";
      s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;
      document.head.appendChild(s);
    }
    try {
      ((window as any).adsbygoogle = (window as any).adsbygoogle || []).push({});
    } catch {
      /* blocked by an ad blocker — ignore */
    }
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      className="pointer-events-auto fixed inset-x-0 bottom-0 z-[80] border-t border-border bg-background/95 backdrop-blur"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      aria-label="Advertisement"
    >
      <ins
        ref={insRef}
        className="adsbygoogle block"
        style={{ display: "block", minHeight: 50 }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={SLOT}
        data-ad-format="horizontal"
        data-full-width-responsive="true"
      />
    </div>
  );
}
