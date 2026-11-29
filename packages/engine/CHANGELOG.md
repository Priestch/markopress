# markopress

## 0.3.0

### Minor Changes

- 7c6b441: Generate `/robots.txt` as a companion route of the sitemap plugin: an allow-all policy plus a `Sitemap:` pointer line single-sourced from the sitemap plugin's `site` option (no more copy-pasting the URL into a static file). Placing your own `public/robots.txt` takes over in dev and build — the generated route is simply not registered.
