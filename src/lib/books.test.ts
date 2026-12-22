import { describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
vi.mock("@/lib/library", () => ({ getSelectedLibraryId: () => null }));
vi.mock("@/lib/offline-snapshot", () => ({ readSnapshot: vi.fn(), writeSnapshot: vi.fn() }));

import { synopsisFor } from "./books";

const book = {
  title: "Nethronmeelanam",
  title_ml: null,
  author: "K. R. Meera",
  genre: "Novel",
  genre_ml: null,
};

describe("reader book synopsis", () => {
  it("cleans saved publisher entities and legacy Malayalam spellings", () => {
    expect(synopsisFor({ ...book, description: "<p>നമ്മുടെ നാട്ടില്&zwj; എങ്ങുമുള്ള കഥ.&nbsp;ബഷീര്&zwj;</p>" }))
      .toBe("നമ്മുടെ നാട്ടിൽ എങ്ങുമുള്ള കഥ. ബഷീർ");
  });

  it("preserves short existing descriptions instead of replacing them", () => {
    expect(synopsisFor({ ...book, description: "A short&nbsp;story." })).toBe("A short story.");
  });

  it("keeps the existing fallback when there is no description", () => {
    expect(synopsisFor({ ...book, description: null })).toBe("Nethronmeelanam is a novel work by K. R. Meera.");
  });
});
describe("catalogue stock order", () => {
  const base = { title: "T", title_ml: null, author: "A", author_ml: null, original_author: null, genre: "Novel", genre_ml: null, rent_price: 0, cover_color: "amber", description: null, pages: null, published_year: null, publisher: null, language: null };
  const make = (id: string, rating: number, cover: string | null, labels: string[]) => ({
    ...base, id, rating, cover_url: cover, shelf_code: null,
    copies_available: labels.filter((l) => l === "available").length,
    copy_racks: labels.map((availability, i) => ({ id: `${id}-${i}`, shelf_code: null, availability })),
  });

  it("puts shelf books with covers first, then shelf books, lent-out books, and out-of-stock books last", async () => {
    const { sortBooks, stockRank } = await import("./books");
    const out = make("out", 5, "c.jpg", ["out_of_stock"]);
    const rented = make("rented", 4.9, "c.jpg", ["rented", "out_of_stock"]);
    const plainTop = make("plain-top", 4.8, null, ["available"]);
    const coverLow = make("cover-low", 3.1, "c.jpg", ["out_of_stock", "available"]);
    const coverHigh = make("cover-high", 4.2, "c.jpg", ["available"]);
    expect([coverHigh, plainTop, rented, out].map(stockRank)).toEqual([0, 1, 2, 3]);
    expect(sortBooks([out, rented, plainTop, coverLow, coverHigh], "rating").map((b) => b.id)).toEqual(["cover-high", "cover-low", "plain-top", "rented", "out"]);
  });
});
