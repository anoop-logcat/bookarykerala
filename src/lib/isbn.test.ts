import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeIsbn, isbn13, parseOpenLibrary, parseGoogleBooks, lookupIsbn, parseDcProduct } from "./isbn";

afterEach(() => vi.unstubAllGlobals());
describe("ISBN rules", () => {
  it("accepts printed ISBNs and all three supplied codes", () => {
    expect(normalizeIsbn("ISBN 978-0-753-55519-4")).toBe("9780753555194");
    expect(normalizeIsbn("9789353904074")).toBe("9789353904074");
    expect(normalizeIsbn("9789364872737")).toBe("9789364872737");
    expect(normalizeIsbn("0-8044-2957-X")).toBe("080442957X");
  });
  it("rejects invalid checksums and non-book barcodes", () => {
    expect(normalizeIsbn("9780753555195")).toBeNull();
    expect(normalizeIsbn("1234567890123")).toBeNull();
    expect(normalizeIsbn("0804429570")).toBeNull();
  });
  it("reads ISBN-bearing QR text without accepting unrelated links", () => {
    expect(normalizeIsbn("https://example.org/books/9780753555194")).toBe("9780753555194");
    expect(normalizeIsbn("https://evil.test/login")).toBeNull();
    expect(normalizeIsbn("ISBN-13: 978-93-5390-407-4")).toBe("9789353904074");
  });
  it("matches ISBN-10 and its ISBN-13 edition", () => expect(isbn13("0753555190")).toBe("9780753555194"));
  it("leaves absent fields blank instead of inventing metadata", () => {
    const b = parseOpenLibrary({ "ISBN:9780753555194": { title: "Zero to One" } }, "9780753555194");
    expect(b?.title).toBe("Zero to One");
    expect(b?.author).toBe(""); expect(b?.language).toBe(""); expect(b?.description).toBe("");
    expect(parseOpenLibrary({ "ISBN:9789353904074": { title: "Other book" } }, "9780753555194")).toBeNull();
  });
  it("rejects Google search results for a different edition", () => {
    const result = { items: [ { volumeInfo: { title: "Wrong", industryIdentifiers: [{ identifier: "9789353904074" }] } }, { volumeInfo: { title: "Correct", industryIdentifiers: [{ identifier: "0753555190" }], imageLinks: { thumbnail: "javascript:alert(1)" } } } ] };
    expect(parseGoogleBooks(result, "9780753555194")?.title).toBe("Correct");
    expect(parseGoogleBooks(result, "9780753555194")?.coverUrl).toBe("");
  });
  it("returns primary lookup data without unnecessary backup calls", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ "ISBN:9780753555194": { title: "Zero to One" } })));
    vi.stubGlobal("fetch", fetcher);
    expect((await lookupIsbn("9780753555194")).details?.title).toBe("Zero to One");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("tries the backup when the primary has no record", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(new Response("{}")).mockResolvedValueOnce(new Response(JSON.stringify({ items: [{ volumeInfo: { title: "Backup", industryIdentifiers: [{ identifier: "9780753555194" }] } }] })));
    vi.stubGlobal("fetch", fetcher);
    expect((await lookupIsbn("9780753555194")).details?.source).toBe("Google Books");
  });
  it("explains unavailable services and never creates made-up results", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 429 })));
    const result = await lookupIsbn("9789364872737");
    expect(result.details).toBeNull(); expect(result.message).toContain("rate-limited");
  });
  it("does not make any network request for an invalid code", async () => {
    const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    await expect(lookupIsbn("9780753555195")).rejects.toThrow("valid ISBN");
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("uses DC Books first for Indian ISBNs and checks the exact edition", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ sefurl: "kolam-kara-kolam" }] })))
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { title: "Kolam Kara Kolam", isbn: "9789364872737", pages: 144, authors: [{ name: "Punya C.r." }], publisher: { name: "DC Books" } } })));
    vi.stubGlobal("fetch", fetcher);
    const result = await lookupIsbn("978-93-6487-273-7");
    expect(result.details?.source).toBe("DC Books");
    expect(result.details?.pages).toBe("144");
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("dcbookstore.com");
  });
  it("rejects a DC Books record for a different ISBN", () => {
    expect(parseDcProduct({ data: { title: "Other", isbn: "9789353904074" } }, "9789364872737")).toBeNull();
  });
});

import { cleanDescription, compareShelf } from "./isbn";
describe("cleanDescription", () => {
  it("removes store boilerplate and entities but keeps the synopsis", () => {
    const out = cleanDescription("<p>ഒരു ഗ്രാമത്തിന്റെ കഥ പറയുന്ന നോവൽ&nbsp;ആണിത്.</p> Buy this Malayalam book online at lowest price. Free shipping on orders.");
    expect(out).toBe("ഒരു ഗ്രാമത്തിന്റെ കഥ പറയുന്ന നോവൽ ആണിത്.");
  });
});
describe("compareShelf", () => {
  it("sorts rack numbers naturally with empty racks last", () => {
    expect(["A-10", "", "A-2", "B-1"].sort(compareShelf)).toEqual(["A-2", "A-10", "B-1", ""]);
  });
});

describe("Malayalam description cleanup", () => {
  it("turns &zwj; chillu spellings into proper letters", () => {
    const out = cleanDescription("നമ്മുടെ നാട്ടില്&zwj; എങ്ങുമുള്ള ആഴ്ചച്ചന്തയാണ് കണ്ണിന്&zwj;മുമ്പില്&zwj; കാണുന്നത്. ബഷീര്&zwj; അവരില്&zwj; ഒരാളായി.");
    expect(out).not.toContain("&zwj;");
    expect(out).toContain("നാട്ടിൽ");
    expect(out).toContain("കണ്ണിൻമുമ്പിൽ");
    expect(out).toContain("ബഷീർ");
  });
});
