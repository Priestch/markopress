---
title: Configuration
order: 1
description: Every option of .markopress/config.ts — collections, theme, markdown, images, head, plugins, languages, dev proxy and SSG URLs — with types and defaults.
---

`.markopress/config.ts` is the only configuration file. It is a regular ES module with a default export:

```ts
import { defineCollection, defineMarkoPressConfig, glob } from "markopress";
import { z } from "zod";

export default defineMarkoPressConfig({
  collections: {
    docs: defineCollection({
      loader: glob({ pattern: "**/*.md", base: "./content" }),
      schema: z.object({ title: z.string() }),
    }),
  },
});
```

`defineMarkoPressConfig` only passes its argument through; it exists so your editor checks the shape. Every option is optional: declare nothing and every `.md` file under `content/` becomes a page (the `contentDir` default below), rendered with the built-in `docs` theme. Editing the file restarts the dev server's content pipeline with the new settings.

## Overview

| Option | What it configures | Default |
|---|---|---|
| `contentDir` | the zero-config Markdown directory | `./content` when `collections` is not declared |
| `collections` | where content comes from and its schema | — |
| `base` | deploy the site under a subpath | site root `/` |
| `lang` | `<html lang>` on single-language sites | not emitted |
| `i18n` | additional languages | single language |
| `theme` | which theme and its options | built-in `docs` theme |
| `markdown` | the Markdown pipeline | shiki highlighting on |
| `images` | the image pipeline | WebP, remote images off, Markdown images off |
| `head` | tags injected into every page's `<head>` | none |
| `plugins` | sitemap, RSS, search and third-party plugins | none |
| `dev` | the dev server (proxy) | none |
| `ssg` | extra URLs to render at build time | none |

The TypeScript definitions in `MarkoPressConfig` (exported from `markopress`) are the source of truth for the exact types.

## `contentDir`

`contentDir` is the zero-config path for Markdown. When `collections` is not declared, markopress synthesizes a collection named `content` — a plain glob over the directory (`**/*.md`), no schema, frontmatter unvalidated:

```ts
export default defineMarkoPressConfig({
  contentDir: "./posts", // omit = "./content"
});
```

The rules:

- No `collections`, no `contentDir` — the `content` collection is synthesized from `./content`.
- `collections` declared, `contentDir` omitted — nothing is synthesized; your declaration is the whole story (a config that already worked keeps working).
- Both declared — they coexist: Markdown pages from the directory plus your collections, so `contentDir` and a collection fed by a CMS can live in one site. The name `content` is reserved for the synthesized collection; declaring your own `collections.content` while `contentDir` is active is a build error.

The synthesized collection is ordinary: plugins and queries refer to it by name (`search({ collections: ["content"] })`), and its generated types use `Record<string, unknown>`. When you want frontmatter validation, take over the name yourself — declare `collections.content` with the same directory and add a schema. URLs, ids and module paths stay identical; frontmatter just starts passing through zod. That is the whole path from zero config to typed collections.

## `base`

```ts
base: "/docs/",
```

Deploys the whole site under a subpath — GitHub Pages project sites (`user.github.io/repo/`), intranet mounts, shared hosts. It is a build-time pathname, normalized to start and end with `/` (`"docs"` and `"/docs"` both mean `/docs/`); full URLs, queries and hashes are rejected at startup.

With `base` set, every internal URL the site emits is rewritten at build time: navigation and sidebar links, prev/next, language switcher, head entries and theme `css` files, image pipeline output, Markdown site-internal links, search results, and the sitemap/RSS/robots absolute URLs (`site` stays the bare origin). The build output stays mount-root-shaped — `dist/server/public/` maps directly onto the subpath — and the dev server and `markopress preview` serve under the same prefix, so every command behaves like the deployment. Changing `base` is a full rebuild (it travels with the config digest).

Boundaries: raw HTML inside Markdown is not rewritten (use Markdown link syntax — same as the heading/anchor rule), only `href`/`src` attributes of head entries are prefixed (absolute `content` values like `og:url` stay yours), and a CDN asset prefix is out of scope here — files linked from `head` never go through the bundler.

## `collections`

A collection pairs a loader with a zod schema. The schema validates frontmatter, and its inferred type is written into the generated collection types (`.markopress/content.d.ts`).

```ts
collections: {
  docs: defineCollection({
    loader: glob({ pattern: "**/*.md", base: "./content" }),
    schema: z.object({
      title: z.string(),
      description: z.string().optional(),
      date: z.coerce.date().optional(),
      order: z.number().optional(),
    }),
  }),
  // Data without pages: no routes, no sidebar entries, nothing in the feeds
  authors: defineCollection({
    loader: glob({ pattern: "**/*.md", base: "./data/authors" }),
    route: false,
    schema: z.object({ name: z.string(), avatar: z.string().optional() }),
  }),
}
```

- `loader` — `glob` for files, `strapi` for a Strapi instance, or your own. See [Content loaders](/guide/loaders).
- `schema` — optional; without it frontmatter is passed through unchecked.
- `route` — `{ prefix: "guide" }` serves the collection under a URL prefix, keeping files and URLs independent; `false` means the collection has no pages of its own.

Collection names are used in `theme.options.sidebar.collections`, in plugin options and in the `virtual:mp/collection/<name>` module.

## `lang`

```ts
lang: "en", // or "zh-CN", "pt-BR", …
```

Sets `<html lang>` on every page. Any [BCP 47](https://en.wikipedia.org/wiki/IETF_language_tag) tag works; markopress only passes it to the browser. Leave it out and the attribute is not emitted — browsers then guess, which hurts screen readers, hyphenation and translation prompts — so set it on any public site. On multi-language sites the option is ignored: each page's `lang` is its language code.

## `i18n`

```ts
i18n: {
  defaultLocale: "en",
  locales: ["en", { code: "zh", label: "简体中文" }],
}
```

Adds languages to the site. The default language keeps its URLs; each other language lives under `/<code>/` and reads `content/<code>/`. Details in [Multiple languages](/guide/i18n).

## `theme`

```ts
theme: {
  name: "docs", // or "blog", an npm package name, or "./local-theme"
  options: {
    site: "My Site",
    titleTemplate: "%s · My Site",
    sidebar: { collections: ["docs"], sortBy: "alpha" },
    style: "vitepress",
    css: "./public/overrides.css",
  },
}
```

Omit `theme` to get the `docs` theme with default options. All options are documented in [Themes](/guide/themes).

## `markdown`

```ts
// Any unified plugin works; pass options with the [plugin, options] tuple
import myRemarkPlugin from "some-remark-plugin";
import myOtherPlugin from "another-remark-plugin";
import myRehypePlugin from "some-rehype-plugin";

markdown: {
  remarkPlugins: [myRemarkPlugin, [myOtherPlugin, { strict: true }]],
  rehypePlugins: [myRehypePlugin],
  // Any pair of shiki's bundled themes
  shiki: { themes: { light: "github-light", dark: "github-dark" } },
}
```

- `remarkPlugins` / `rehypePlugins` — [unified](https://unifiedjs.com) plugin lists. They run after the built-in steps (GFM, containers) and before heading collection, so they see the fully parsed document.
- `shiki` — `{ light, dark }` picks the two highlighting themes from [shiki's bundled themes](https://shiki.style/themes). Set `shiki: false` to bring your own highlighter in `rehypePlugins`.

## `images`

```ts
images: {
  domains: ["cdn.example.com"],
  remotePatterns: [{ protocol: "https", hostname: "*.example.org" }],
  markdown: true, // or { quality: 75, layout: "responsive", … }
  formats: ["avif", "webp"],
}
```

- `domains` / `remotePatterns` — remote hosts markopress may download images from. Everything else is left as a plain URL.
- `markdown` — turn block-level `![]()` images into optimized images. `true` uses the defaults; an object sets site-wide defaults for width, quality, placeholder and more.
- `formats` — `["webp"]` (the default) emits `<img srcset>`; adding `"avif"` emits `<picture>`.

See [Images](/guide/images).

## `head`

```ts
head: [
  { tag: "meta", attrs: { name: "generator", content: "markopress" } },
  { tag: "link", attrs: { rel: "icon", href: "/favicon.svg" } },
  { tag: "script", attrs: { src: "https://example.com/analytics.js", defer: true } },
  { tag: "style", content: "/* site-wide tweak */" },
]
```

Each entry is rendered into every page's `<head>`, after the theme's own tags. `content` is written out as-is. Use it for analytics, fonts, verification meta and site-wide SEO tags. Page titles and descriptions come from frontmatter instead — see [SEO, head and feeds](/guide/seo).

## `plugins`

```ts
import { rss, search, sitemap } from "markopress";

plugins: [
  sitemap({ site: "https://example.com" }),
  rss({ site: "https://example.com", title: "My Site" }),
  search({ collections: ["docs"], lang: "en" }),
]
```

Three plugins ship with markopress and are added by listing them. Options are in [Plugins](/guide/plugins).

## `dev`

```ts
dev: {
  proxy: {
    "/api": { target: "https://cms.example.com", changeOrigin: true },
  },
}
```

Forwards dev-server requests under a path prefix to another server, so a page that fetches `/api/...` works locally without CORS. The shape matches Vite's `server.proxy`. It has no effect on the build.

## `ssg`

```ts
ssg: {
  urls: ({ collections }) => collections.releases.map((release) => `/releases/v${release.data.version}`),
}
```

Extra URLs to render at build time. The build follows internal links, which covers every normal page; a route with a parameter in it (`/releases/$version`) has no fixed link to follow, so list its URLs here. Pass an array, or a function that receives the route table and a snapshot of every collection.

## Environment variables

| Variable | Effect |
|---|---|
| `PORT` | Port for `markopress dev` (default `3000`) and `markopress preview` (default `3001`) |
| `MP_CONTENT_CONFIG` | Load a different config file, e.g. `.markopress/staging.config.ts`. Useful for fixtures or alternative builds |

## Keep secrets out of the file

The config is code and usually ends up in git. markopress refuses to start when it finds a literal string after `token`, `secret`, `password` or `apiKey` in the config file. Read such values from the environment instead:

```ts
import { defineCollection, strapi } from "markopress";

collections: {
  articles: defineCollection({
    loader: strapi({
      url: process.env.CMS_URL!,
      token: process.env.CMS_TOKEN,
      contentType: "articles",
    }),
    schema: z.object({ title: z.string() }),
  }),
}
```
