# Admin components

- Metadata active queues use `inMetadataQueue` from `src/lib/metadata-review.ts`; Used/Done stay separate from Exact/Review/Data found so completed work cannot clutter the review queue.
- Metadata tab: one entry per title via `groupCopies` (mirrors DB `title_key_of`); scans, saves, fills and Used/Done apply to every editable copy, each guarded by its own values, so libraries share metadata and reviews.
- Publisher extras (genre, categories, edition, format, binding, price) live on `FoundMetadata`; saved DC matches without them are upgraded in place via `needsDcExtras`/`withDcExtras`, so match status is never re-derived.
