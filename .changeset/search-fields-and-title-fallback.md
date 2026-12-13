---
"markopress": patch
---

search: data-only entries are searchable — title fallback and the `fields` option (feedback C1)

Entries without a body — data-only collections fed by a custom loader — used to contribute nothing to the search index: their pages rendered fine, but `documentCount` stayed 0 and no query ever matched (downstream feedback C1). Now each such entry gets one document from its title, so an entry named「动静」is findable at `/album/动静`, and the new `fields` option makes structured data searchable:

```ts
search({
  collections: ["albums"],
  fields: { albums: ["tracks.name", "year", "publisher"] },
});
```

Dot paths descend into `entry.data`, flattening arrays along the way (`tracks.name` yields one document per track; a string-array leaf like `tags: ["x","y"]` flattens the same way). Each value becomes its own document — not a concatenation — with the value as its heading, so a result reads "page title · value" and links to the entry's page: searching a track name lands on its album. Leaf values are limited to string / number / boolean; objects and undefined are skipped rather than guessed at. `fields` keys hit i18n expansion names by base name, matching `collections` semantics.

Body-less entries also skip the render pass entirely (`ctx.render` was already a no-op returning empty segments for them); entries with a body keep their section documents, and field documents coexist alongside.
