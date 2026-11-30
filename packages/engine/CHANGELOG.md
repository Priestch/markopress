# markopress

## 0.4.0

### Minor Changes

- 7420397: Plugins get a `routesGenerated(ctx, routes)` hook, fired at the end of route generation with the finalized three-source route table (collection pages, custom `pages/` routes, plugin handler routes, each tagged with its origin; param routes stay as patterns like `/blog/$slug`). Collect-style consumers should read this table instead of re-deriving URLs from the store. The built-in sitemap now does exactly that: custom pages appear in `/sitemap.xml`, plugin handler routes (e.g. `/rss.xml`), un-enumerable param patterns and the `/404` chrome page are excluded, and the URL set can no longer drift from the routes the generator actually emits (downstream report E1). The rss feed also stops listing `/404`.

### Patch Changes

- f6fa598: Fix built-in tags that only worked from a source checkout. From the npm package, `<mp-search>` always reported the index as not ready (its options module was imported from `../src/`, which is not published), and `<mp-image>` inside Marko templates failed the build. Engine modules are now resolved per install form, so both work from npm as well as from the workspace.
- d2bcfa3: Bump `@markopack/rspack` and `@markopack/adapter-static` to 0.5.1. The adapter-static release files crawled pages under their decoded path: a `/中文` route used to be written as `%E4%B8%AD%E6%96%87.html`, which every static host answered with 404 at its own URL while the build stayed green; spaces and other encoded characters were affected the same way. Sites built with markopress now serve non-ASCII routes correctly.
- e1a1b6d: A plugin whose `contentSynced` hook throws now fails the build instead of being reduced to a log line — `docs/plugin-design.md` §4 always specified hard-fail on build, but the orchestrator caught every error. Previously a broken plugin could ship a build with its data absent (a fresh checkout: the panel/feed stayed empty) or silently reuse the previous run's `plugin-data` files. The terminal error now names the plugin and keeps the original error as `cause`; dev keeps the log-and-skip degradation, and the serial chain survives a rejected round so later content edits retry normally. Note this can turn builds that previously passed (with missing or stale plugin output) red.
- ea94fe6: Plugin data modules now carry an owner marker (`// markopress-plugin-data owner:<plugin name>`) on their first line, written automatically from the plugin whose hook called `setData` (no plugin code changes needed). At the end of route generation, data modules whose owner is no longer among the configured plugins — or that have no owner marker (files from older versions) — are deleted, so removing a plugin no longer leaves stale `plugin-data/` behind. Module and owner names are also validated against path traversal. Downstream report G1.
- 066f563: Keep `search()` working on sites that have data-only collections (entries without a `body`). `ctx.render(entry)` now returns empty `segments`/`headings` for body-less entries — the behavior page rendering already had — instead of throwing `no renderer for contentType undefined`, which aborted the whole search index as soon as one routed collection contained such an entry. A failed full index rebuild also no longer leaves an empty index behind that later incremental rounds would serialize with only the edited pages in it; the next round rebuilds in full.

## 0.3.0

### Minor Changes

- 7c6b441: Generate `/robots.txt` as a companion route of the sitemap plugin: an allow-all policy plus a `Sitemap:` pointer line single-sourced from the sitemap plugin's `site` option (no more copy-pasting the URL into a static file). Placing your own `public/robots.txt` takes over in dev and build — the generated route is simply not registered.
