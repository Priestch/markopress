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

To render a page inside the theme's layout — for `docs`, the top bar, sidebar and dark mode; the search box and the language switch when the site has them — declare it in the page file:

```html
export const mpPage = {
  layout: true,
  title: "Showcase",
};

<article>
  <h1>Showcase</h1>
  <p>Anything Marko can render.</p>
</article>
```

`title` is optional: after the build it becomes the page's `<title>` through the theme's `titleTemplate`, the same pipeline as collection entries. In `pnpm dev` the title stays the site name — like Markdown pages, check titles on the built output.

The page is then wrapped like a Markdown page: the site's navigation and sidebar are passed to the layout, the page becomes the layout's body, and the plugin slots are wired — a page that says nothing about search gets the search box, because the search plugin declares that slot. [Showcase](/showcase) on this site is built this way.

The layout places the body inside a `<main>` element, so wrap the content in a `<div>` or `<article>` rather than a second `<main>`. The theme's Markdown typography (`.mp-doc`) belongs to its page component and is not applied here, so bring your own `<style>`; the theme's color variables (`--mp-fg`, `--mp-border`, `--mp-accent`, …) are available and follow dark mode.

The declaration is read from the file's source when routes are generated; the page's code is not run. The rules follow:

- The object stays flat with literal values — `true`, `false` or quoted strings. Keys outside the allowlist (`layout`, `title`), unknown values, nesting, variables or `let` stop the build with the file named.
- Exports whose name starts with `mp` are reserved for the engine.

Changing the declaration while the dev server runs takes effect like any edit to the page; no restart.

## Your own shell

`layout` also accepts the path of a layout of your own, relative to the page file:

```html
export const mpPage = { layout: "../.markopress/components/shell.marko" };
```

The file must exist, end in `.marko` and live outside `pages/` — anything in `pages/` becomes a route, so `.markopress/components/` is the natural place. It receives the page as its body content and the plugin slots as tag parameters: a shell that renders `input.search` gets the search box, one that does not is left alone.

```html
<!-- .markopress/components/shell.marko -->
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <title>My site</title>
</head>
<body>
  <nav>…</nav>
  <main>
    <${input.content}/>
  </main>
</body>
</html>
```

A custom shell is passed no site data. It sets its own `<title>` and `<html lang>`, and imports whatever else it needs — the generated `.markopress/site.json` holds the site name, the navigation and the sidebar trees.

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

With `mpPage = { layout: true }` the shell follows the URL: the wrapper picks the navigation, sidebar and `lang` of the language being rendered, so the Chinese page gets the Chinese sidebar, its site name links to `/zh`, and the switch pairs the two files. [Showcase](/showcase) and [its Chinese page](/zh/showcase) are built this way; the two differ only in their text, their links and the collection they read (`docs` and `docs@zh`).

A custom shell gets none of this and derives the language from the URL itself when it needs to. The helpers are in the generated `.markopress/i18n.js`: `localeOf(pathname)` and `switchTargets(pathname)`, which returns the current URL's counterpart in each language. The per-language data — site name, sidebar tree, `lang`, root path — is in `site.json` under `locales`.

## What pages don't get

Custom pages are outside the content layer, so they are not in the sidebar, the search index or the RSS feed. The sitemap does list them. Link to them from a Markdown page. A page that uses the theme shell gets the site name as its `<title>`; page titles from frontmatter apply to Markdown pages only.

The build renders every URL it can reach by following links. Content that lives at URLs which are not linked anywhere needs those URLs listed in [`ssg.urls`](/guide/configuration#ssg).
