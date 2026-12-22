/** What staff see for one copy: on the shelf, held for a reader, lent out, or out of stock. */
export type AdminStockKind = "available" | "reserved" | "rented" | "out";
export type AdminStock = { kind: AdminStockKind; label: string; detail: string | null };
export type OpenLoan = { status: "approved" | "delivered"; member: string | null; dueAt: string | null };

type RentalRow = {
  book_id: string;
  returned_at?: string | null;
  tracking_status?: string | null;
  member_name?: string | null;
  due_at?: string | null;
};

/** Open loans by copy. A handed-over loan wins over a request that is only approved. */
export function openLoansByBook(rentals: RentalRow[]): Map<string, OpenLoan> {
  const loans = new Map<string, OpenLoan>();
  for (const r of rentals) {
    if (r.returned_at) continue;
    if (r.tracking_status !== "delivered" && r.tracking_status !== "approved") continue;
    if (loans.get(r.book_id)?.status === "delivered") continue;
    loans.set(r.book_id, { status: r.tracking_status, member: r.member_name ?? null, dueAt: r.due_at ?? null });
  }
  return loans;
}

/** A real open loan decides first; the saved stock label is used only when there is none. */
export function adminStock(book: { availability?: string | null }, loan: OpenLoan | undefined, formatDate: (d: string) => string = (d) => d): AdminStock {
  if (loan?.status === "delivered") {
    const parts = [loan.member ? `with ${loan.member}` : null, loan.dueAt ? `due ${formatDate(loan.dueAt)}` : null].filter(Boolean);
    return { kind: "rented", label: "Rented out", detail: parts.join(" · ") || null };
  }
  if (loan?.status === "approved") {
    return { kind: "reserved", label: "Reserved", detail: loan.member ? `for ${loan.member} · not handed over yet` : "not handed over yet" };
  }
  const label = (book.availability ?? "available").toLowerCase();
  if (label === "available") return { kind: "available", label: "Available", detail: null };
  if (label === "rented" || label === "delivered") return { kind: "rented", label: "Rented out", detail: null };
  return { kind: "out", label: "Out of stock", detail: "no open loan" };
}
