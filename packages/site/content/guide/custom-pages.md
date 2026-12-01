---
title: Custom pages
order: 5
description: .marko pages in the pages directory for everything that is not Markdown — standalone pages that own the whole document, pages wrapped in the theme shell, and reading collection data inside a page.
---

Not every page is Markdown. A landing page with its own layout, an interactive demo, a view driven by an API — write those as Marko files in `pages/`.

## Files become routes

Each `.marko` file under `pages/` is a route. The path is the URL:

| File | URL |
|---|---|
| `pages/showcase.marko` | `/showcase` |
| `pages/pricing/team.marko` | `/pricing/team` |
| `pages/guide/index.marko` | `/guide` |
| `pages/404.marko` | the not-found page |

- Pages use plain Marko: state, event handlers, imports, `<await>` — everything Marko 6 supports.
- Adding, removing or renaming a page while the dev server runs adds or removes the route without a restart. Editing one reloads it.
- Only fixed paths are allowed. A name starting with `[` is rejected, because the build could not know which URLs to render for it. Names may not start with `+` or `_` or contain a dot; nest with folders instead.
- Files that are not `.marko` are ignored, so helpers can live next to their page.
- A page's URL may not collide with a Markdown page's. If `pages/about.marko` and `content/about.md` both exist, the site refuses to start and names both files.

## A page owns the whole document

By default a page is rendered exactly as written. markopress wraps it in nothing: no theme, no sidebar, no `<html>`. That is deliberate — the page is in charge of its own markup — so a standalone page contains its document structure:

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>Pricing</title>
</head>
<body>
  <h1>Pricing</h1>
  <let/billedAnnually=false>
  <button onClick() { billedAnnually = !billedAnnually }>${billedAnnually ? "Yearly" : "Monthly"}</button>
</body>
</html>
```

Components from `.markopress/components/` and markopress's own tags such as `<mp-image>` work in pages too. For an image, use a `src` under `public/` — there is no Markdown file for a relative path to refer to.

## Using the theme shell

To render a page inside the `docs` theme — top bar, sidebar, dark mode — render the theme's layout yourself. The data it needs is in the generated `.markopress/site.json`:

```html
import site from "../.markopress/site.json";
import Layout from "markopress/themes/docs/tags/mp-layout.marko";

<Layout site=site.site nav=site.nav head=site.head tree=site.tree style=site.style lang=site.lang>
  <article>
    <h1>Showcase</h1>
    <p>Anything Marko can render.</p>
  </article>
</Layout>
```

`site.json` is regenerated whenever content or config changes, and importing it keeps the page in the normal module graph, so edits apply live. The layout provides the document, the top bar and the sidebar; what goes between `<Layout>` and `</Layout>` is the page body. The layout already places that body inside a `<main>` element, so wrap it in a `<div>` or `<article>` rather than a second `<main>`. The theme's Markdown typography (`.mp-doc`) belongs to its page component and is not applied here, so bring your own `<style>`; the theme's color variables (`--mp-fg`, `--mp-border`, `--mp-accent`, …) are available and follow dark mode.

[Showcase](/showcase) on this site is built this way. It also keeps the site's search box: the box is the search plugin's UI, which generated pages pass into the layout's `search` slot, so a page that renders the layout itself passes it explicitly — as a child of `<Layout>`, before the body:

```html
<Layout …>
  <@search>
    <mp-search/>
  </@search>
  <article>…</article>
</Layout>
```

## Reading content in a page

To show content data in a page, import the collection's generated module:

```html
import { entries } from "virtual:mp/collection/docs";
```

`entries` is an array of `{ id, slug, data, headings }` for every entry — `data` is the validated frontmatter, `headings` the page's headings. It is metadata only, so it is safe to use in components that run in the browser as well. The `404` entry is in the list; skip it if you list pages.

For rendered HTML, a second module includes each entry's `segments`. Import it with `server import` so the HTML never reaches a browser bundle:

```html
server import { entries } from "virtual:mp/collection-content/docs";
```

:::warn
`getCollection` and `getEntry` from `markopress/content` do not work in pages. They read the content store of the process that loads your config — plugins and loaders — and a page runs elsewhere; the call fails with `No content store set`. Use the virtual modules above.
:::

## On multi-language sites

`pages/` has no language prefix for the default language and one folder per other language, like `content/`:

| File | URL |
|---|---|
| `pages/showcase.marko` | `/showcase` |
| `pages/zh/showcase.marko` | `/zh/showcase` |

Each file is rendered for its own URL, so a page that uses the theme shell passes the data of its language: `site.tree` and `site.locales.en.lang` for the default, `site.locales.zh.tree` and `site.locales.zh.lang` for the Chinese one, with `home="/zh"` so the site name links to the Chinese landing page. The language switch comes from the generated `.markopress/i18n.js`: `switchTargets(pathname)` returns the current URL's counterpart in each language. [Showcase](/showcase) and [its Chinese page](/zh/showcase) are built this way.

## What pages don't get

Custom pages are outside the content layer, so they are not in the sidebar, the search index or the RSS feed. The sitemap does list them. Link to them from a Markdown page. A page that uses the theme shell gets the site name as its `<title>`; page titles from frontmatter apply to Markdown pages only.

The build renders every URL it can reach by following links. Content that lives at URLs which are not linked anywhere needs those URLs listed in [`ssg.urls`](/guide/configuration#ssg).
