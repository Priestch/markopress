---
"markopress": patch
---

Keep `search()` working on sites that have data-only collections (entries without a `body`). `ctx.render(entry)` now returns empty `segments`/`headings` for body-less entries — the behavior page rendering already had — instead of throwing `no renderer for contentType undefined`, which aborted the whole search index as soon as one routed collection contained such an entry. A failed full index rebuild also no longer leaves an empty index behind that later incremental rounds would serialize with only the edited pages in it; the next round rebuilds in full.
