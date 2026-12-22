import { useEffect } from "react";

/**
 * Copies each table header's text onto its column cells as `data-label`, so
 * `table.mobile-stack` rows can show "Label: value" when stacked on phones.
 * Watches for re-renders (pagination, filters) with one batched observer.
 */
export function useStackedTableLabels() {
  useEffect(() => {
    if (typeof window === "undefined") return;
    let frame = 0;
    const label = () => {
      frame = 0;
      document.querySelectorAll<HTMLTableElement>("table.mobile-stack").forEach((table) => {
        const heads = Array.from(table.querySelectorAll<HTMLTableCellElement>(":scope > thead > tr:first-child > th"))
          .map((th) => (th.textContent ?? "").trim());
        table.querySelectorAll<HTMLTableRowElement>(":scope > tbody > tr").forEach((tr) => {
          let col = 0;
          for (const td of Array.from(tr.cells)) {
            const text = heads[col];
            if (text && td.getAttribute("data-label") !== text) td.setAttribute("data-label", text);
            col += td.colSpan || 1;
          }
        });
      });
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(label); };
    schedule();
    const observer = new MutationObserver(schedule);
    observer.observe(document.body, { childList: true, subtree: true });
    return () => { observer.disconnect(); if (frame) cancelAnimationFrame(frame); };
  }, []);
}
