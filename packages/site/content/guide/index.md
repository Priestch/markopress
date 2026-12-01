---
title: Guide
order: 2
description: Step-by-step guides for configuring and authoring a markopress site.
---

The guides cover one topic each. They are written against the current version of markopress; every code block on these pages is used by this site itself, so if the docs and the behavior ever disagree, please [open an issue](https://github.com/Priestch/markopress/issues).

## Set up and configure

- [Configuration](/guide/configuration) — every option of `.markopress/config.ts`, with defaults
- [Themes](/guide/themes) — the built-in `docs` and `blog` themes, style presets, CSS overrides, external themes
- [Content loaders](/guide/loaders) — `glob`, the Strapi loader, and writing your own
- [Plugins](/guide/plugins) — sitemap, RSS, search, and the plugin contract
- [Deploying](/guide/deploying) — build output, hosts, and what to check before going live

## Write content

- [Markdown](/guide/markdown) — frontmatter, routes, containers, code blocks, plugins
- [Components](/guide/components) — Marko components inside Markdown
- [Images](/guide/images) — `<mp-image>`, Markdown images, remote images
- [Custom pages](/guide/custom-pages) — `.marko` pages for anything that isn't Markdown

## Reach a wider audience

- [Multiple languages](/guide/i18n) — one build, several languages, each with its own URLs
- [SEO, head and feeds](/guide/seo) — titles, descriptions, `<head>` entries, sitemap, RSS
