import { describe, test } from "node:test";
import { strict as assert } from "node:assert";
import { resolveImageUrl, storageImagePath } from "./image-url";

const backend = "https://current.supabase.co";
describe("portable storage images", () => {
  test("legacy public URLs use the configured backend for every requested bucket", () => {
    for (const bucket of ["book_covers", "avatars", "library_assets"]) {
      assert.equal(resolveImageUrl(`https://legacy.supabase.co/storage/v1/object/public/${bucket}/a.png`, undefined, backend), `${backend}/storage/v1/object/public/${bucket}/a.png`);
    }
  });
  test("relative storage paths preserve nested keys and encode spaces", () => {
    assert.equal(resolveImageUrl("book_covers/folder/my book.png", undefined, backend), `${backend}/storage/v1/object/public/book_covers/folder/my%20book.png`);
    assert.equal(resolveImageUrl("folder/a.png", "library_assets", backend), `${backend}/storage/v1/object/public/library_assets/folder/a.png`);
    assert.equal(resolveImageUrl("/storage/v1/object/public/book_covers/a.png", undefined, backend), `${backend}/storage/v1/object/public/book_covers/a.png`);
    assert.equal(resolveImageUrl("storage/v1/object/public/book_covers/a.png", undefined, backend), `${backend}/storage/v1/object/public/book_covers/a.png`);
    assert.equal(resolveImageUrl("object/public/library_assets/a.png", undefined, backend), `${backend}/storage/v1/object/public/library_assets/a.png`);
    assert.equal(storageImagePath("/logo.png", "avatars"), null);
  });
  test("signed URLs from another project are never transplanted", () => {
    assert.equal(resolveImageUrl("https://legacy.supabase.co/storage/v1/object/sign/avatars/a.png?token=old", undefined, backend), null);
    const signed = `${backend}/storage/v1/object/sign/avatars/a.png?token=current`;
    assert.equal(resolveImageUrl(signed, undefined, backend), signed);
    assert.equal(storageImagePath("https://legacy.supabase.co/storage/v1/object/sign/avatars/user/my%20photo.png?token=old", "avatars"), "user/my photo.png");
  });
  test("local and external images remain intact while missing or temporary assets fall back", () => {
    assert.equal(resolveImageUrl("/logo.png", undefined, backend), "/logo.png");
    assert.equal(resolveImageUrl("https://example.com/cover.png", undefined, backend), "https://example.com/cover.png");
    assert.equal(resolveImageUrl("/__l5e/assets-v1/old/logo.png", undefined, backend), null);
    assert.equal(resolveImageUrl(null, undefined, backend), null);
    assert.equal(resolveImageUrl("javascript:alert(1)", "book_covers", backend), null);
    assert.equal(resolveImageUrl("book_covers/a.png", undefined, ""), null);
  });
});