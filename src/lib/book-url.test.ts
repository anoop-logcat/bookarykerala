import { describe, expect, it } from "vitest";
import { bookParam, parseBookParam, prefixRange } from "./book-url";

const id = "0826bd8d-d766-4f0e-9b53-38c1bcc0d692";

describe("book links", () => {
  it("builds a link from the title, the library and a short id", () => {
    expect(bookParam({ id, title: "Poru", library_id: "lib" }, [{ id: "lib", slug: "cherukad-naduvil" }])).toBe("poru-cherukad-naduvil-0826bd8d");
    expect(bookParam({ id, title: "Khasakkinte Itihasam!" }, "safdar-hashmi-mayyil")).toBe("khasakkinte-itihasam-safdar-hashmi-mayyil-0826bd8d");
  });

  it("still gives a usable link without a Latin title or a library", () => {
    expect(bookParam({ id, title: "പോര്" })).toBe("0826bd8d");
  });

  it("reads new links and old full-id links", () => {
    expect(parseBookParam("poru-cherukad-naduvil-0826bd8d")).toEqual({ prefix: "0826bd8d" });
    expect(parseBookParam("0826bd8d")).toEqual({ prefix: "0826bd8d" });
    expect(parseBookParam(id.toUpperCase())).toEqual({ id });
  });

  it("rejects values that cannot name a book", () => {
    expect(parseBookParam("poru")).toBeNull();
    expect(parseBookParam("abc")).toBeNull();
    expect(parseBookParam("")).toBeNull();
  });

  it("covers every id that starts with the short id", () => {
    expect(prefixRange("0826bd8d")).toEqual(["0826bd8d-0000-0000-0000-000000000000", "0826bd8d-ffff-ffff-ffff-ffffffffffff"]);
  });
});
