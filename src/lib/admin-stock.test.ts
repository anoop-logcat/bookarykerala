import { describe, expect, it } from "vitest";
import { adminStock, openLoansByBook } from "./admin-stock";

describe("admin stock status", () => {
  const loans = openLoansByBook([
    { book_id: "a", tracking_status: "approved", member_name: "Anu" },
    { book_id: "a", tracking_status: "delivered", member_name: "Biju", due_at: "2026-12-30" },
    { book_id: "b", tracking_status: "approved", member_name: "Chitra" },
    { book_id: "c", tracking_status: "delivered", returned_at: "2026-12-01" },
    { book_id: "d", tracking_status: "requested" },
  ]);

  it("shows a handed-over loan as rented out, with the reader and due date", () => {
    expect(adminStock({ availability: "out_of_stock" }, loans.get("a"))).toEqual({ kind: "rented", label: "Rented out", detail: "with Biju · due 2026-12-30" });
  });

  it("shows an approved request as reserved, not rented", () => {
    expect(adminStock({ availability: "available" }, loans.get("b")).kind).toBe("reserved");
  });

  it("ignores returned loans and plain requests", () => {
    expect(loans.has("c")).toBe(false);
    expect(loans.has("d")).toBe(false);
    expect(adminStock({ availability: "available" }, loans.get("c")).kind).toBe("available");
  });

  it("separates out of stock from rented when there is no open loan", () => {
    expect(adminStock({ availability: "out_of_stock" }, undefined)).toEqual({ kind: "out", label: "Out of stock", detail: "no open loan" });
    expect(adminStock({ availability: "rented" }, undefined).kind).toBe("rented");
    expect(adminStock({}, undefined).kind).toBe("available");
  });
});
