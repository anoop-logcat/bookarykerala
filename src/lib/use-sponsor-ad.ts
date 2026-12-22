import { useCallback, useEffect, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { useActiveSponsorAds, type Advertisement, type BannerPosition } from "@/lib/ads";
import { useLibrary } from "@/lib/library";
import { adShowsOnPath } from "@/lib/ad-placements";

export type SponsorSlot = "popup" | BannerPosition;

const STORAGE_KEY = "bookary_ads_closed";
let closed: Set<string> | null = null;
const listeners = new Set<() => void>();

function closedSet(): Set<string> {
  if (closed) return closed;
  closed = new Set();
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (raw) for (const k of JSON.parse(raw) as string[]) closed.add(k);
  } catch {
    /* storage blocked */
  }
  return closed;
}

/** Remember for this browser session that an ad was closed in a slot. */
export function closeSponsorAd(slot: SponsorSlot, adId: string) {
  const set = closedSet();
  set.add(`${slot}:${adId}`);
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify([...set]));
  } catch {
    /* storage blocked */
  }
  listeners.forEach((l) => l());
}

function hasImage(ad: Advertisement, slot: SponsorSlot) {
  return slot === "popup" ? !!ad.popup_image_url : !!ad.banner_image_url && (ad.banner_position ?? "top") === slot;
}

/**
 * The sponsor ad for this slot on the current page, or null. The list is
 * cached across pages and closed ads stay closed for the session, so moving
 * between pages neither reloads nor re-opens an ad.
 */
export function useSponsorAd(slot: SponsorSlot): { ad: Advertisement | null; close: () => void } {
  const { selectedId } = useLibrary();
  const { data: ads } = useActiveSponsorAds(selectedId);
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const [hydrated, setHydrated] = useState(false);
  const [, bump] = useState(0);

  useEffect(() => {
    setHydrated(true);
    const l = () => bump((n) => n + 1);
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  }, []);

  const ad =
    hydrated && ads
      ? (ads.find(
          (a) => hasImage(a, slot) && adShowsOnPath(a.placements, pathname) && !closedSet().has(`${slot}:${a.id}`),
        ) ?? null)
      : null;

  const adId = ad?.id;
  const close = useCallback(() => {
    if (adId) closeSponsorAd(slot, adId);
  }, [slot, adId]);

  return { ad, close };
}
