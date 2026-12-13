---
"markopress": minor
---

Add `config.base` for subpath deployments (GitHub Pages project sites, intranet mounts).

Setting `base: "/docs/"` bakes the prefix into every internal URL the site emits — navigation/sidebar/prev-next links, language switcher, head entries and theme `css` files, image pipeline output, Markdown site-internal links, search results, and the sitemap/RSS/robots absolute URLs — while the build output keeps its mount-root shape (`dist/server/public/` maps directly onto the subpath). Dev and `markopress preview` serve under the same prefix. Sites without `base` are byte-for-byte unchanged.

Notes for plugin authors: `PluginCtx` gains a normalized `base` field, and `ctx.urlOf` now returns prefixed URLs — filter chrome pages by entry id (`entry.id === "404"`) rather than comparing the URL string.
