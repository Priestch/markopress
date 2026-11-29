---
"markopress": minor
---

Plugins get a `routesGenerated(ctx, routes)` hook, fired at the end of route generation with the finalized three-source route table (collection pages, custom `pages/` routes, plugin handler routes, each tagged with its origin; param routes stay as patterns like `/blog/$slug`). Collect-style consumers should read this table instead of re-deriving URLs from the store. The built-in sitemap now does exactly that: custom pages appear in `/sitemap.xml`, plugin handler routes (e.g. `/rss.xml`), un-enumerable param patterns and the `/404` chrome page are excluded, and the URL set can no longer drift from the routes the generator actually emits (downstream report E1). The rss feed also stops listing `/404`.
