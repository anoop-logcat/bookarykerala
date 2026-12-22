import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

/** Admin-only preview toggle: render AdSense slots even for staff accounts. */
const PREVIEW_KEY = "bookary.ads.preview";
const EVT = "bookary:ads-preview";

export function readAdPreview(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PREVIEW_KEY) === "1";
  } catch {
    return false;
  }
}

export function useAdPreview() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    setOn(readAdPreview());
  }, []);
  useEffect(() => {
    const sync = () => setOn(readAdPreview());
    window.addEventListener(EVT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(EVT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  const set = (v: boolean) => {
    try {
      window.localStorage.setItem(PREVIEW_KEY, v ? "1" : "0");
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent(EVT));
    setOn(v);
  };
  return [on, set] as const;
}

// ---------- Event tracking ----------

function sessionId(): string {
  if (typeof window === "undefined") return "ssr";
  try {
    let sid = sessionStorage.getItem("ad_sid");
    if (!sid) {
      sid = `s_${Date.now().toString(36)}_${(Math.floor(Math.random() * 0xffffffff)).toString(36)}`;
      sessionStorage.setItem("ad_sid", sid);
    }
    return sid;
  } catch {
    return "anon";
  }
}

const seen = new Set<string>();

export async function trackSlotEvent(
  slotKey: string,
  slotId: string,
  type: "impression" | "click",
) {
  if (typeof window === "undefined") return;
  try {
    if (type === "impression") {
      const key = `${slotKey}:${window.location.pathname}`;
      if (seen.has(key)) return;
      seen.add(key);
    }
    const { data: u } = await supabase.auth.getUser();
    await supabase.from("adsense_events" as any).insert({
      slot_key: slotKey,
      slot_id: slotId,
      event_type: type,
      device: window.matchMedia("(min-width: 768px)").matches ? "desktop" : "mobile",
      path: window.location.pathname,
      user_id: u.user?.id ?? null,
      session_id: sessionId(),
    });
  } catch {
    /* analytics must never break ads */
  }
}

export type SlotStat = {
  slot_key: string;
  impressions: number;
  clicks: number;
  desktop: number;
  mobile: number;
};

export function useAdsenseStats(days = 30) {
  return useQuery({
    queryKey: ["adsense", "stats", days],
    queryFn: async (): Promise<SlotStat[]> => {
      const { data, error } = await supabase.rpc("adsense_stats" as any, { _days: days });
      if (error) throw error;
      return (data ?? []) as unknown as SlotStat[];
    },
    staleTime: 60_000,
  });
}

/** Rough earnings model (India traffic, display/in-feed units). */
export const REVENUE_MODEL = {
  /** Revenue per 1,000 impressions, in INR. */
  rpmLow: 20,
  rpmHigh: 60,
  /** Typical click-through rate. */
  ctr: 0.01,
  /** Cost per click, in INR. */
  cpcLow: 2,
  cpcHigh: 8,
};

export function estimateEarnings(impressions: number, clicks: number) {
  const low = (impressions / 1000) * REVENUE_MODEL.rpmLow + clicks * REVENUE_MODEL.cpcLow * 0;
  const high = (impressions / 1000) * REVENUE_MODEL.rpmHigh + clicks * REVENUE_MODEL.cpcHigh * 0;
  const clickLow = clicks * REVENUE_MODEL.cpcLow;
  const clickHigh = clicks * REVENUE_MODEL.cpcHigh;
  return {
    viewLow: low,
    viewHigh: high,
    clickLow,
    clickHigh,
    totalLow: Math.max(low, clickLow),
    totalHigh: Math.max(high, clickHigh),
  };
}
