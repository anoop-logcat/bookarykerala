import { describe, test as it } from "node:test";
import { strict as assert } from "node:assert";
import { adPageForPath, adShowsOnPath, describePlacements } from "./ad-placements";

describe("sponsor ad page placement", () => {
  it("an ad with no pages chosen shows on every reader page", () => {
    assert.equal(adShowsOnPath([], "/home"), true);
    assert.equal(adShowsOnPath([], "/books/abc"), true);
    assert.equal(adShowsOnPath([], "/writers/mt"), true);
  });

  it("an ad with chosen pages shows only on those pages", () => {
    assert.equal(adShowsOnPath(["book"], "/books/abc"), true);
    assert.equal(adShowsOnPath(["book"], "/home"), false);
    assert.equal(adShowsOnPath(["home", "libraries"], "/libraries/safdar"), true);
  });

  it("never shows on sign-in, password reset or admin pages", () => {
    assert.equal(adShowsOnPath([], "/auth"), false);
    assert.equal(adShowsOnPath([], "/reset-password"), false);
    assert.equal(adShowsOnPath([], "/admin"), false);
    assert.equal(adShowsOnPath(["home"], "/admin/profile-access"), false);
  });

  it("maps paths to pages", () => {
    assert.equal(adPageForPath("/"), "home");
    assert.equal(adPageForPath("/u/123"), "reader");
    assert.equal(adPageForPath("/about/"), "info");
  });

  it("describes placements for admins", () => {
    assert.equal(describePlacements([]), "All reader pages");
    assert.equal(describePlacements(["book", "home"]), "Home, Book pages");
  });
});
