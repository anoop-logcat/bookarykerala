// Alerts that need a librarian's or admin's attention (new requests, returns, suggestions).
// Shared by the bell, the in-app alarm and the device push sender so they always agree.

export const STAFF_ALERT_KINDS = ["rental_created", "rental_request", "rental_cancelled", "rental_returned", "return_requested", "suggestion_new"] as const;

const KINDS = new Set<string>(STAFF_ALERT_KINDS);

export function isStaffAlert(kind: string | null | undefined, linkUrl?: string | null): boolean {
  return (!!kind && KINDS.has(kind)) || linkUrl === "/admin";
}

/** Which Admin section an alert belongs to. */
export function staffAlertTab(kind: string | null | undefined): "suggestions" | "rentals" {
  return kind === "suggestion_new" ? "suggestions" : "rentals";
}

/** Remembers the Admin section to open and tells an already-open Admin page to switch to it. */
export function openStaffAlertTab(kind: string | null | undefined): void {
  if (typeof window === "undefined") return;
  const tab = staffAlertTab(kind);
  try { window.sessionStorage.setItem("admin:tab", tab); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent("admin:setTab", { detail: tab }));
}
