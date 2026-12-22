import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { safeJsonLd } from "./json-ld";
import { isValidLibrarySlug } from "./library-slug";

describe("structured-data security", () => {
  test("attacker-controlled data cannot close its HTML script element", () => {
    for (const name of [
      '</script><script>window.__jsonLdXss=1</script>',
      '</ScRiPt><img src=x onerror="window.__jsonLdXss=1">',
      '<!--<script> & > \u2028\u2029',
    ]) {
      const data = { name, url: `https://bookary.in/libraries/${name}` };
      const serialized = safeJsonLd(data);
      assert.equal(/[<>&\u2028\u2029]/.test(serialized), false);
      assert.deepEqual(JSON.parse(serialized), data);
    }
  });

  test("Malayalam and normal structured-data values survive serialization", () => {
    const data = { name: "സഫ്ദർ ഹാശ്മി", count: 17, active: true, image: null };
    assert.deepEqual(JSON.parse(safeJsonLd(data)), data);
  });

  test("library slugs reject script injection and encoded delimiters", () => {
    for (const slug of ["", "</script>", "%3Cscript%3E", "a/b", "a?b", "a#b", 'a"b', "a b", "a\n"]) {
      assert.equal(isValidLibrarySlug(slug), false, slug);
    }
  });

  test("existing ASCII library slugs remain valid", () => {
    for (const slug of ["safdar-hashmi-mayyil", "cherukad", "Library_123"]) {
      assert.equal(isValidLibrarySlug(slug), true, slug);
    }
  });
  test("saved book fields cannot break out of the book page script", () => {
    const evil = '</script><script>window.__bookXss=1</script>';
    const data = {
      "@context": "https://schema.org",
      "@type": "Book",
      name: evil,
      alternateName: `${evil} മലയാളം`,
      author: { "@type": "Person", name: evil },
      genre: evil,
      publisher: { "@type": "Organization", name: evil },
      description: `Borrow ${evil} by ${evil}`,
    };
    const serialized = safeJsonLd(data);
    assert.equal(/<\/script/i.test(serialized), false);
    assert.equal(/[<>]/.test(serialized), false);
    assert.deepEqual(JSON.parse(serialized), data);
  });
});
