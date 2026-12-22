// Lightweight foreground/PWA notification helpers.
// Requests browser Notification permission and fires system notifications
// when new items land in the user's inbox (via the existing realtime channel).
// Works on installed PWA (Android/desktop) so alerts land on the home screen
// notification tray while the app is running or backgrounded.

import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { isTrustedPushEndpoint } from "@/lib/push-endpoint";

// Public half of the app's push key pair (safe to ship; the private half is a server secret).
// A self-hosted copy sets VITE_VAPID_PUBLIC_KEY to match its own VAPID_PRIVATE_JWK.
const VAPID_PUBLIC_KEY = (import.meta.env.VITE_VAPID_PUBLIC_KEY as string | undefined) || "BMATkGPCOnfKQgaTwiyTetoJg9qwtZHFZl_8bGir3md6ZVb-LCT9t4XcDbHT36D8YkO-eMpVnpv7GVBaJCHuU4Y";

function keyBytes(b64: string): Uint8Array {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/**
 * Registers this device for background push (works while the app is closed),
 * and saves it for the signed-in user. Needs the app's background helper,
 * which only runs on the published site — silently does nothing elsewhere.
 */
export async function syncPushSubscription(): Promise<boolean> {
  try {
    if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) return false;
    if (getNotifyStatus() !== "granted" || !isNotifyEnabled()) return false;
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return false;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) as BufferSource });
    }
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return false;
    const userId = auth.user.id;
    const save = async (s: PushSubscription) => {
      const json = s.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) return false;
      if (!isTrustedPushEndpoint(json.endpoint)) return false;
      const { error } = await supabase.from("push_subscriptions").upsert({
        user_id: userId,
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
        user_agent: navigator.userAgent.slice(0, 200),
        last_used_at: new Date().toISOString(),
      }, { onConflict: "endpoint" });
      return !error;
    };
    if (await save(sub)) return true;
    // This phone is still linked to another account (signed in here earlier).
    // Its saved entry can't be taken over, so start a fresh link for this account;
    // the old one stops working and is cleaned up on the next send.
    await sub.unsubscribe().catch(() => undefined);
    const fresh = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) as BufferSource });
    return await save(fresh);
  } catch {
    return false;
  }
}

/** Stops background push on this device. */
export async function removePushSubscription() {
  try {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub) return;
    await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint);
    await sub.unsubscribe();
  } catch { /* ignore */ }
}

const PREF_KEY = "bookary-notify-enabled";

export type NotifyStatus = "unsupported" | "granted" | "denied" | "default";

export function getNotifyStatus(): NotifyStatus {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  return Notification.permission as NotifyStatus;
}

export function isNotifyEnabled(): boolean {
  if (getNotifyStatus() !== "granted") return false;
  // On by default: only an explicit "turn off" (stored as "0") disables alerts.
  try { return localStorage.getItem(PREF_KEY) !== "0"; } catch { return true; }
}

export async function requestNotifyPermission(): Promise<NotifyStatus> {
  if (typeof window === "undefined" || !("Notification" in window)) return "unsupported";
  try {
    const res = await Notification.requestPermission();
    if (res === "granted") {
      try { localStorage.setItem(PREF_KEY, "1"); } catch { /* ignore */ }
    }
    return res as NotifyStatus;
  } catch {
    return Notification.permission as NotifyStatus;
  }
}

export function setNotifyEnabled(on: boolean) {
  try {
    if (on) localStorage.setItem(PREF_KEY, "1");
    else localStorage.setItem(PREF_KEY, "0");
  } catch { /* ignore */ }
}

export async function showLocalNotification(title: string, body?: string, url?: string, opts?: { tag?: string; urgent?: boolean }) {
  if (!isNotifyEnabled()) return;
  const tag = opts?.tag ?? "bookary-inbox";
  try {
    // Prefer the service worker (shows even when tab is backgrounded on Android PWA).
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && "showNotification" in reg) {
        await reg.showNotification(title, {
          body,
          icon: "/pwa-192.png",
          badge: "/pwa-192.png",
          data: { url: url ?? "/" },
          tag,
          // Staff alerts buzz and stay on screen until the librarian opens or clears them.
          ...(opts?.urgent ? { renotify: true, requireInteraction: true, vibrate: [300, 120, 300, 120, 300] } : {}),
        } as NotificationOptions);
        return;
      }
    }
    // Fallback for browsers without an active SW.
    new Notification(title, { body, icon: "/pwa-192.png", tag, ...(opts?.urgent ? { requireInteraction: true } : {}) });
  } catch { /* ignore */ }
}

let audioCtx: AudioContext | null = null;
let lastSoundAt = 0;

/**
 * Short three-note chime for staff alerts while Bookary is open.
 * Browsers only allow sound after the person has tapped or typed on the page,
 * so this stays silent until then. Several alerts arriving together ring once.
 */
export function playAlertSound(force = false): boolean {
  if (typeof window === "undefined") return false;
  try { if (!force && localStorage.getItem(PREF_KEY) === "0") return false; } catch { /* ignore */ }
  const now = Date.now();
  if (!force && now - lastSoundAt < 4000) return false;
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return false;
    audioCtx ??= new Ctx();
    const ctx = audioCtx;
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    lastSoundAt = now;
    const start = ctx.currentTime + 0.02;
    [880, 1175, 1568].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const t = start + i * 0.18;
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.32);
    });
    return true;
  } catch {
    return false;
  }
}

export function useNotifyStatus() {
  const [status, setStatus] = useState<NotifyStatus>(() => getNotifyStatus());
  const [enabled, setEnabled] = useState<boolean>(() => isNotifyEnabled());
  useEffect(() => {
    const sync = () => { setStatus(getNotifyStatus()); setEnabled(isNotifyEnabled()); };
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, []);
  return {
    status,
    enabled,
    request: async () => {
      const s = await requestNotifyPermission();
      setStatus(s);
      setEnabled(s === "granted");
      if (s === "granted") void syncPushSubscription();
      return s;
    },
    disable: () => { setNotifyEnabled(false); setEnabled(false); void removePushSubscription(); },
  };
}

/**
 * Default-on: for a signed-in user who hasn't been asked yet, ask the browser
 * for notification permission on their first tap (browsers require a tap),
 * then link this device. Skips users who turned alerts off.
 */
export function autoEnableNotifications(): () => void {
  if (typeof window === "undefined") return () => undefined;
  try { if (localStorage.getItem(PREF_KEY) === "0") return () => undefined; } catch { /* ignore */ }
  const status = getNotifyStatus();
  if (status === "granted") { void syncPushSubscription(); return () => undefined; }
  if (status !== "default") return () => undefined;
  const onTap = () => {
    cleanup();
    void requestNotifyPermission().then((s) => { if (s === "granted") void syncPushSubscription(); });
  };
  const cleanup = () => {
    window.removeEventListener("pointerup", onTap);
    window.removeEventListener("keydown", onTap);
  };
  window.addEventListener("pointerup", onTap, { once: true });
  window.addEventListener("keydown", onTap, { once: true });
  return cleanup;
}
