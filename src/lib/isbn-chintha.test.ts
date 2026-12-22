import { describe, expect, it } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { chinthaFirstProduct, parseChinthaProduct } from "./isbn-chintha";
import { lookupIsbn } from "./isbn";

const page = `<span class="base" data-ui-id="page-title-wrapper" itemprop="name">കുട്ടികളുടെ മാര്‍ക്‌സ്‌</span><div class="value" itemprop="description">മാര്‍ക്‌സിനെ</div><div class="value" itemprop="sku">9789383155712</div><label class="type">പേജ് :        </label>
        <span class="value">64</span><label class="type">പ്രസിദ്ധീകരിച്ച വർഷം:        </label><span class="value">2023</span>`;

describe("Chintha lookup", () => {
  it("parses the matching edition", () => {
    const d = parseChinthaProduct(page, "9789383155712");
    expect(d?.title).toBe("കുട്ടികളുടെ മാർക്\u200cസ്");
    expect(d?.pages).toBe("64");
    expect(d?.year).toBe("2023");
  });
  it("rejects a different ISBN", () => { expect(parseChinthaProduct(page, "9789383155729")).toBeNull(); });
  it("only follows links on Chintha's own site", () => {
    expect(chinthaFirstProduct('<a class="product-item-link"\n href="https://evil.com/ml/x.html">')).toBeNull();
    expect(chinthaFirstProduct('<a class="product-item-link"\n href="https://www.chinthapublishers.com/ml/x.html">')).toBe("https://www.chinthapublishers.com/ml/x.html");
  });
  it("uses Bookary's own catalogue before any outside source", async () => {
    const d = await lookupIsbn("9789383155712", undefined, { catalogue: async (i) => ({ isbn: i, title: "Saved", author: "", publisher: "", genre: "", language: "", pages: "", year: "", description: "", coverUrl: "", source: "Bookary catalogue" }) });
    expect(d.details?.source).toBe("Bookary catalogue");
  });
  if (existsSync("/tmp/p.html")) it("parses a live page", () => { expect(parseChinthaProduct(readFileSync("/tmp/p.html", "utf8"), "9789383155712")?.coverUrl).toMatch(/^https:\/\/www\.chinthapublishers\.com\/media/); });
});
