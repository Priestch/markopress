---
title: SEO
order: 8
description: What markopress puts into the HTML for search engines — page titles, descriptions, language, sitemap, robots.txt and site-wide head entries — and what it leaves to a theme or to you.
---

A markopress site is static HTML: a page's content is in the file the server sends, so a crawler reads the whole page without running JavaScript. Around that content, the framework and the built-in plugins produce the tags and files search engines look for.

## Page titles

The `<title>` of a Markdown page is its frontmatter `title`, wrapped in the theme's `titleTemplate`:

```ts
theme: {
  name: "docs",
  options: { site: "My Project", titleTemplate: "%s · My Project" },
},
```

With `title: Installation` in the frontmatter, the built page carries `<title>Installation · My Project</title>`. Without a template, the title is the page title alone.

The title is written into the HTML after the build, so during development the browser tab shows the site name instead. That is a known limitation, not a configuration problem.

Pages in `pages/` that use the theme shell have no page title of their own and keep the site name. The 404 page takes its title from its frontmatter like any other page.

## Descriptions

A frontmatter `description` becomes a `<meta name="description">` tag:

```md
---
title: Installation
description: Install markopress in a new project, start the dev server and build the static site.
---
```

```html
<title>Installation · My Project</title>
<meta name="description" content="Install markopress in a new project, start the dev server and build the static site.">
```

The field has to be part of the collection's schema (`description: z.string().optional()`), and like the title it is only injected by a build. Write one for every page: search engines show it under the title, and the RSS feed uses it as an item's description.

## Language

`lang` in the config sets `<html lang>` for a single-language site. On a multi-language site every page gets the code of its language instead, and `lang` is ignored.

```ts
export default defineMarkoPressConfig({
  lang: "en",
  // …
});
```

Search engines use the attribute to recognize a page's language; screen readers use it to pick a voice.

## Sitemap and robots.txt

The sitemap plugin produces two files:

```ts
import { sitemap } from "markopress";

plugins: [sitemap({ site: "https://example.com" })],
```

- `/sitemap.xml` lists every page of the site in every language — Markdown pages and pages in `pages/` alike. Left out are the 404 page, entries without a URL (`route: false`), routes with a parameter, and plugin endpoints such as `/rss.xml`.
- `/robots.txt` allows everything and points at the sitemap:

```text
User-agent: *
Disallow:

Sitemap: https://example.com/sitemap.xml
```

`site` is the origin the site will be served from, without a trailing slash; the sitemap needs absolute URLs. To write your own rules, put a `robots.txt` in `public/` — the generated one steps aside.

## RSS

A feed is discovery for readers rather than for crawlers, but it belongs in the same checklist. [Plugins](/guide/plugins#rss) covers the `rss` plugin.

## Site-wide head entries

Verification tags, analytics scripts, fonts — anything that belongs in `<head>` on every page goes in `head`:

```ts
export default defineMarkoPressConfig({
  head: [
    { tag: "meta", attrs: { name: "google-site-verification", content: "…" } },
    { tag: "link", attrs: { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: true } },
    { tag: "script", attrs: { async: true, src: "https://example.com/analytics.js" } },
    { tag: "script", content: "window.dataLayer = window.dataLayer || [];" },
  ],
  // …
});
```

An entry has a `tag`, optional `attrs` and, for tags that are not void elements, optional inline `content`. An attribute set to `true` is rendered as a bare attribute. Scripts end up in the HTML as written — inline ones run before the page paints — which is what analytics and verification need. The entries are the same on every page.

## What is left to a theme or to you

- **Per-page head entries.** No frontmatter key adds tags to one page; `head` is site-wide.
- **Open Graph and Twitter card tags.** The built-in themes do not emit them, so link previews on social platforms depend on what the platform reads from the title and description, and have no image. An external theme can add site-wide tags; per-page previews are not supported in this version.
- **Canonical URLs.** Not emitted. Clean URLs give one address per page, but a host that also serves `page.html` creates a second one — configure the host to redirect.
- **`hreflang`** on multi-language sites. See [Multi-language sites](/guide/i18n#not-in-this-version).
- **Structured data.** Site-wide entries can go through `head`; there is no per-page mechanism.

For a documentation site, the title, description, language and sitemap are what search engines need to index pages correctly. Social-preview tags are the visible gap.
