/**
 * Hardware / browser "back" should close an open overlay (dialog, sheet,
 * drawer, popover, alert) instead of navigating away from the page.
 *
 * Works for every overlay in the app — Radix primitives and hand-rolled ones —
 * by watching the DOM for open overlay nodes rather than wiring each component:
 *  - first overlay opens  → push a throwaway history entry
 *  - back pressed         → consume that entry and send Escape so the overlay closes
 *  - overlay closed by UI → quietly drop the entry again
 */

const OVERLAY_SELECTOR =
  '[data-state="open"][role="dialog"], [data-state="open"][role="alertdialog"], [data-radix-popper-content-wrapper] [data-state="open"], [data-vaul-drawer][data-state="open"]';

function overlaysOpen(): boolean {
  return document.querySelector(OVERLAY_SELECTOR) !== null;
}

export function installOverlayBackHandler(): () => void {
  if (typeof window === "undefined") return () => {};

  let pushed = false;
  let ignoreNextPop = false;

  const sendEscape = () => {
    const ev = new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true });
    (document.activeElement ?? document.body).dispatchEvent(ev);
    document.dispatchEvent(ev);
  };

  const sync = () => {
    const open = overlaysOpen();
    if (open && !pushed) {
      pushed = true;
      window.history.pushState({ __overlay: true }, "");
    } else if (!open && pushed) {
      // Overlay closed via UI — remove the throwaway entry we added.
      pushed = false;
      ignoreNextPop = true;
      window.history.back();
    }
  };

  const onPopState = () => {
    if (ignoreNextPop) {
      ignoreNextPop = false;
      return;
    }
    if (pushed && overlaysOpen()) {
      pushed = false;
      sendEscape();
      // If something refuses to close, don't strand the user on this page.
      window.setTimeout(() => {
        if (overlaysOpen()) sync();
      }, 250);
      return;
    }
    pushed = false;
  };

  const observer = new MutationObserver(() => sync());
  observer.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state"] });
  window.addEventListener("popstate", onPopState);

  return () => {
    observer.disconnect();
    window.removeEventListener("popstate", onPopState);
  };
}
