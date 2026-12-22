import { describe, expect, it } from "vitest";
import { classifyMatch, sameTitle } from "./metadata-match";
import { extraDetails, needsDcExtras, parseDcRecord, withDcExtras } from "./metadata-match";

const book = (title: string, title_ml: string, author: string) => ({ title, title_ml, author, author_ml: null });

describe("publisher metadata matching", () => {
  it("verifies an exact title by the same writer", () => {
    expect(classifyMatch(book("Aadujeevitham", "ആടുജീവിതം", "Benyamin"), { title: "Aadujeevitham", titleMl: "", author: "Benyamin" })).toBe("verified");
  });
  it("accepts reversed initials as the same writer", () => {
    expect(classifyMatch(book("Agnichirakukal", "", "A.P.J. Abdul Kalam"), { title: "Agnichirakukal", titleMl: "", author: "A. P. J. Abdul Kalam" })).toBe("verified");
  });
  it("sends a spelling variant of the writer to review", () => {
    expect(classifyMatch(book("Oru Desathinte Katha", "", "S. K. Pottekkatt"), { title: "Oru Desathinte Katha", titleMl: "", author: "Pottekkat S K" })).toBe("review");
  });
  it("sends a known pen name to review", () => {
    expect(classifyMatch(book("Neermathalam Pootha Kalam", "", "Kamala Das"), { title: "Neermathalam Pootha Kalam", titleMl: "", author: "Madhavikkutty" })).toBe("review");
  });
  it("flags the same title by another writer as a conflict", () => {
    expect(classifyMatch(book("Edathavalam", "ഇടത്താവളം", "Santhosh Vattappara"), { title: "Edathavalam", titleMl: "", author: "Perumpadavom Sreedharan" })).toBe("conflict");
  });
  it("never matches a longer title containing ours", () => {
    expect(classifyMatch(book("Ammini", "അമ്മിണി", "Uroob"), { title: "Amminippilla Vettukes", titleMl: "", author: "G. R. Indugopan" })).toBeNull();
  });
  it("treats legacy chillu letters as the modern ones", () => {
    expect(sameTitle("കുഞ്ഞിപ്പാക്ക൯", "കുഞ്ഞിപ്പാക്കൻ")).toBe(true);
  });
});

describe("stores that list no writer", () => {
  it("treats a same-title match with no writer as needing review", () => {
    expect(classifyMatch({ title: "Poru", title_ml: "പോര്", author: "Someone", author_ml: null }, { title: "", titleMl: "പോര്", author: "" })).toBe("review");
  });
});

describe("publisher extra details", () => {
  const payload = { data: { title: "Aadujeevitham", isbn: "9788184231175", language: "Malayalam", publishing_date: "28-03-2024", pages: 200, summary: "x", authors: [{ name: "Benyamin" }], publisher: { name: "Green Books" }, categories: [{ name: "Novel" }, { name: "Fiction" }], edition: "Movie Edition", format: "Paper Back", binding: "Normal", actual_price: 300 } };
  it("reads genre, edition, format, binding and list price from DC Books", () => {
    const found = parseDcRecord(payload, "aadujeevitham");
    expect(found).toMatchObject({ genre: "Novel", categories: ["Novel", "Fiction"], edition: "Movie Edition", format: "Paper Back", binding: "Normal", price: 300 });
    expect(extraDetails(found!)).toEqual([["Edition", "Movie Edition"], ["Format", "Paper Back"], ["Binding", "Normal"], ["List price", "₹300"], ["Categories", "Novel, Fiction"]]);
  });
  it("adds extras to an older saved match without changing what was matched", () => {
    const fresh = parseDcRecord(payload, "aadujeevitham")!;
    const { genre: _g, categories: _c, edition: _e, format: _f, binding: _b, price: _p, ...old } = fresh;
    const saved = { ...old, title: "Saved title", isbn: "9780000000002" };
    expect(needsDcExtras(saved)).toBe(true);
    const merged = withDcExtras(saved, fresh);
    expect(merged).toMatchObject({ title: "Saved title", isbn: "9780000000002", genre: "Novel", edition: "Movie Edition" });
    expect(needsDcExtras(merged)).toBe(false);
  });
  it("marks a record without a category as read, so it is not fetched again", () => {
    const bare = parseDcRecord({ data: { title: "T" } }, "t")!;
    expect(bare.genre).toBe("");
    expect(needsDcExtras(bare)).toBe(false);
    expect(extraDetails(bare)).toEqual([]);
  });
});
