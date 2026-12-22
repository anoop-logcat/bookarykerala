import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { hasSubstantialDescription, isIndexableDescription, isAdEligiblePath, isPublicCataloguePath } from "./content-policy";

describe("public reading and ad eligibility", () => {
  test("catalogue and book reading remain accessible without signing in", () => {
    for (const path of ["/books/a-book", "/search", "/libraries", "/libraries/mayyil", "/genres", "/genres/novel", "/writers/a-writer", "/languages/malayalam"]) {
      assert.equal(isPublicCataloguePath(path), true);
    }
  });
  test("personal shelves and administration still require sign-in", () => {
    for (const path of ["/diary", "/loved", "/profile", "/tracking", "/admin", "/books/a-book/edit", "/search-private"]) {
      assert.equal(isPublicCataloguePath(path), false);
    }
  });
  test("only individual book pages can serve ads", () => {
    assert.equal(isAdEligiblePath("/books/a-book"), true);
    for (const path of ["/", "/home", "/auth", "/diary", "/loved", "/search", "/libraries/missing", "/genres/empty", "/books/"]) {
      assert.equal(isAdEligiblePath(path), false);
    }
  });
  test("empty and short descriptions cannot qualify for ads", () => {
    assert.equal(hasSubstantialDescription(null), false);
    assert.equal(hasSubstantialDescription(" ".repeat(400)), false);
    assert.equal(hasSubstantialDescription("a".repeat(299)), false);
    assert.equal(hasSubstantialDescription("a".repeat(300)), true);
  });
  test("only books with a real synopsis are offered to search engines", () => {
    assert.equal(isIndexableDescription(null), false);
    assert.equal(isIndexableDescription("Collection of favorite children's stories."), false);
    assert.equal(isIndexableDescription("25 കമ്മ്യുണിസ്റ്റ് സ്വാതന്ത്ര്യസമരസേനാനികൾ: രാഘവ൯ വേങ്ങാട് രചിച്ച ഓർമ്മകൾ. / A memoirs by Raghavan Vengad — 25 Communist Swathantrya Samara Senanikal."), false);
    assert.equal(isIndexableDescription("അമ്മിണി: ഉറൂബിന്റെ നോവൽ — സ്വന്തം വഴി തിരഞ്ഞെടുക്കുന്ന ധീരയായ ഒരു സ്ത്രീയുടെ കഥ. / Uroob's novel about Ammini, a spirited woman who chooses her own path against social expectations."), true);
  });
});
