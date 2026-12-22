import { supabase } from "@/integrations/supabase/client";

const SESSION_KEY = "bookary-visitor-session";
const LAST_PING_KEY = "bookary-visitor-last-ping"; // { path, at }

function getSessionId(): string {
  try {
    let sid = sessionStorage.getItem(SESSION_KEY);
    if (!sid) {
      sid = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      sessionStorage.setItem(SESSION_KEY, sid);
    }
    return sid;
  } catch {
    return "anon";
  }
}

/**
 * Fire-and-forget visitor ping. Deduped:
 * - Same path within 5 minutes = skip.
 * - Path change or 5 min elapsed = new ping.
 * Anonymous (signed-out) visitors are recorded with user_id=null.
 */
export async function pingVisitor(path: string) {
  if (typeof window === "undefined") return;
  try {
    const now = Date.now();
    const raw = sessionStorage.getItem(LAST_PING_KEY);
    if (raw) {
      const last = JSON.parse(raw) as { path: string; at: number };
      if (last && last.path === path && now - last.at < 5 * 60 * 1000) return;
    }
    sessionStorage.setItem(LAST_PING_KEY, JSON.stringify({ path, at: now }));

    const { data: userRes } = await supabase.auth.getUser().catch(() => ({ data: { user: null } as any }));
    const uid = userRes?.user?.id ?? null;

    await supabase.from("visitor_pings").insert({
      session_id: getSessionId(),
      user_id: uid,
      path: path.slice(0, 512),
      referrer: (document.referrer ?? "").slice(0, 512) || null,
      user_agent: (navigator.userAgent ?? "").slice(0, 512),
    } as any);
  } catch {
    // Silent — analytics must never break the app.
  }
}
