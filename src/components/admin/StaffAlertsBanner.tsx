import { useEffect, useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { toast } from "sonner";
import { playAlertSound, showLocalNotification, useNotifyStatus } from "@/lib/push-notify";

/**
 * Tells library staff whether this phone or computer will alert them about new
 * rental requests, returns and suggestions, and lets them switch it on or test it.
 */
export function StaffAlertsBanner() {
  const { status, enabled, request } = useNotifyStatus();
  // Permission is only known in the browser, so render after mount.
  const [ready, setReady] = useState(false);
  const [embedded, setEmbedded] = useState(false);
  useEffect(() => {
    setReady(true);
    try { setEmbedded(window.self !== window.top); } catch { setEmbedded(true); }
  }, []);
  if (!ready) return null;

  const test = () => {
    playAlertSound(true);
    toast("Test alert", { description: "This is how a new request or suggestion will appear." });
    void showLocalNotification("Bookary test alert", "This is how a new request or suggestion will appear.", "/admin", { tag: "bookary-test", urgent: true });
  };

  const turnOn = async () => {
    const result = await request();
    if (result === "granted") { playAlertSound(true); toast.success("Alerts are on for this device."); }
    else if (embedded) toast("Open Bookary in its own tab to turn on alerts.");
    else if (result === "denied") toast.error("Alerts are blocked. Allow notifications for Bookary in your browser or phone settings.");
  };

  if (enabled) {
    return (
      <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface/40 px-3 py-2 text-xs text-muted-foreground">
        <span className="inline-flex min-w-0 items-center gap-2">
          <BellRing className="h-4 w-4 shrink-0 text-emerald-400" />
          Alerts are on for this device: new rental requests, returns and suggestions.
        </span>
        <button type="button" onClick={test} className="cursor-pointer rounded-lg border border-border px-2.5 py-1.5 font-medium text-foreground hover:bg-surface-elevated">
          Send test alert
        </button>
      </div>
    );
  }

  const help =
    status === "unsupported"
      ? "This browser cannot show alerts. On iPhone or iPad, tap Share, choose Add to Home Screen, then open Bookary from the new icon and turn alerts on there."
      : status === "denied"
        ? "Alerts are blocked on this device. Allow notifications for Bookary in your browser or phone settings, then reload this page."
        : "Get a sound and a notification on this device for every new rental request, return and suggestion, even when Bookary is closed.";

  return (
    <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-3 text-sm">
      <span className="inline-flex min-w-0 flex-1 items-start gap-2">
        <Bell className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        <span className="min-w-0">
          <span className="block font-semibold">Alerts are off on this device</span>
          <span className="block text-xs text-muted-foreground">{help}</span>
        </span>
      </span>
      <span className="flex shrink-0 flex-wrap gap-2">
        {status === "default" || status === "granted" ? (
          <button type="button" onClick={() => void turnOn()} className="cursor-pointer rounded-lg bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground hover:opacity-90">
            Turn on alerts
          </button>
        ) : null}
        <button type="button" onClick={test} className="cursor-pointer rounded-lg border border-border px-3 py-2 text-xs font-medium hover:bg-surface-elevated">
          Test sound
        </button>
      </span>
    </div>
  );
}
