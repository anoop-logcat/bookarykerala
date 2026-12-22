import { useEffect, useRef, useState } from "react";
import { useIsStaff } from "@/lib/admin";
import { ADSENSE_CLIENT } from "./GoogleAdsBottom";
import { useAdPreview, trackSlotEvent } from "@/lib/adsense-analytics";
import { useRouterState } from "@tanstack/react-router";
import { isAdEligiblePath } from "@/lib/content-policy";

/**
 * Reusable Google AdSense unit.
 *
 * Ads are hidden for staff (admins/librarians) — only signed-out visitors and
 * reader accounts see them, unless the admin preview toggle is on. The AdSense
 * loader script is injected on demand.
 */
export type AdSlotProps = {
  /** Must be explicitly confirmed by a loaded public content page. */
  contentReady?: boolean;
  slot: string;
  /** Stable name used for per-slot analytics. */
  slotKey?: string;
  /** "fluid" for in-feed/in-article units, "auto" for responsive display units. */
  format?: "fluid" | "auto";
  /** Required for in-feed units (data-ad-layout-key from AdSense). */
  layoutKey?: string;
  /** "in-article" for in-article units. */
  layout?: string;
  className?: string;
};

function ensureScript() {
  const id = "adsbygoogle-js";
  if (document.getElementById(id)) return;
  const s = document.createElement("script");
  s.id = id;
  s.async = true;
  s.crossOrigin = "anonymous";
  s.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`;
  document.head.appendChild(s);
}

/**
 * Each page gets a fresh AdSense unit: a filled <ins> cannot be refilled, so
 * the unit remounts whenever the page address changes.
 */
export function AdSlot(props: AdSlotProps) {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  return <AdSlotUnit key={pathname} {...props} />;
}

function AdSlotUnit({ slot, slotKey, format = "auto", layoutKey, layout, className, contentReady = false }: AdSlotProps) {
  const pushed = useRef(false);
  const adRef = useRef<HTMLModElement | null>(null);
  const [fillState, setFillState] = useState<"pending" | "filled" | "unfilled">("pending");
  const isStaff = useIsStaff();
  const preview = useAdPreview()[0];
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [hydrated, setHydrated] = useState(false);
  const key = slotKey ?? slot;

  useEffect(() => {
    setHydrated(true);
  }, []);

  const hidden = (isStaff && !preview) || !contentReady || !isAdEligiblePath(pathname);

  useEffect(() => {
    // `hydrated` is in the deps because the <ins> only exists after hydration —
    // pushing before then leaves AdSense with no element to fill.
    if (!hydrated || !ADSENSE_CLIENT || !slot || hidden || pushed.current) return;
    const element = adRef.current;
    if (!element) return;

    const readFillState = () => {
      const status = element.getAttribute("data-ad-status");
      if (status === "filled" || status === "unfilled") setFillState(status);
    };
    const observer = new MutationObserver(readFillState);
    observer.observe(element, { attributes: true, attributeFilter: ["data-ad-status"] });
    readFillState();

    pushed.current = true;
    ensureScript();
    try {
      ((window as any).adsbygoogle = (window as any).adsbygoogle || []).push({});
    } catch {
      /* blocked by an ad blocker — ignore */
    }
    return () => observer.disconnect();
  }, [hidden, slot, hydrated]);

  // Record an impression once the unit is actually filled and visible.
  useEffect(() => {
    if (fillState !== "filled") return;
    const el = adRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          trackSlotEvent(key, slot, "impression");
          io.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [fillState, key, slot]);

  if (!hydrated || !ADSENSE_CLIENT || !slot || hidden || fillState === "unfilled") return null;

  return (
    <div
      className={fillState === "filled" ? className : "h-0 overflow-hidden border-0 p-0 m-0"}
      aria-label="Advertisement"
      aria-hidden={fillState !== "filled"}
      onPointerDown={() => trackSlotEvent(key, slot, "click")}
    >
      <ins
        ref={adRef}
        className="adsbygoogle block"
        style={{ display: "block" }}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={slot}
        data-ad-format={format}
        {...(layoutKey ? { "data-ad-layout-key": layoutKey } : {})}
        {...(layout ? { "data-ad-layout": layout } : {})}
        {...(format === "auto" ? { "data-full-width-responsive": "true" } : {})}
      />
    </div>
  );
}

/** Slot IDs configured in AdSense for this publisher. */
export const AD_SLOTS = {
  catalogueInFeed: { slot: "2871026713", layoutKey: "-ej+6j-32-9t+t8", key: "catalogue_in_feed" },
  profileInFeed: { slot: "7907730972", layoutKey: "-6t+ed+2i-1n-4w", key: "profile_in_feed" },
  bookInArticle: { slot: "1342322625", key: "book_in_article" },
  homeDisplay: { slot: "7716159286", key: "home_display" },
} as const;
