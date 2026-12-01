---
title: Markdown
order: 2
description: How Markdown files become pages — frontmatter, routes and sidebar order, containers, code highlighting, links and images, and plugging in remark or rehype plugins.
---

Every `.md` file in a `glob` collection is a page. Where the file sits decides its URL and its place in the sidebar; the frontmatter refines both.

## From file to page

| File | URL | In the sidebar |
|---|---|---|
| `content/index.md` | `/` | the home link |
| `content/about.md` | `/about` | a top-level page |
| `content/guide/index.md` | `/guide` | the `Guide` group, and the group becomes clickable |
| `content/guide/markdown.md` | `/guide/markdown` | a page inside `Guide` |
| `content/404.md` | — | rendered as the not-found page |

- **Paths are slugified segment by segment.** Letters and digits of any script are kept, everything else becomes `-`, and names are lower-cased: `Getting Started.md` becomes `/getting-started`, and `指南.md` becomes `/指南`.
- **`index.md` is the landing page of its folder.** `guide/index.md` serves `/guide`. Its title and `order` become the group's.
- **Order** is decided per folder. Pages that have an `order` — from frontmatter, or from a numeric file prefix such as `01-` — come first, in ascending order; the rest follow in alphabetical order, with numbers compared naturally (`page-2` before `page-10`). A numeric prefix sorts the file but stays in its URL, so prefer `order` when you care about clean URLs. The home page is always first.
- **`404.md` in the root** of the content directory becomes the site's not-found page. It is not listed in the sidebar, the feeds or the sitemap.

## Frontmatter

Frontmatter is YAML between `---` lines at the top of the file. Which fields exist is up to your collection's schema; these are the ones markopress and the built-in themes read:

```yaml
---
title: Getting Started
description: Create a project, write pages, run the dev server and build.
date: 2026-11-30
order: 1
slug: start-here
---
```

| Field | Used for |
|---|---|
| `title` | The page's `<h1>`, the sidebar label, the `<title>` tag and search results. Without it, the file name is turned into a title |
| `description` | The `<meta name="description">` tag in the build output, the entry in the RSS feed, and the teaser on blog listings |
| `date` | The RSS publication date, and the sort key when the theme sorts by date |
| `order` | Position in the sidebar; lower numbers come first |
| `slug` | Replaces the path-derived id. The URL *and* the sidebar position follow the slug instead of the file path, so `slug: guide/intro` moves a page into the `guide` group wherever the file lives |

Entries are validated against the schema when the site starts and whenever a file changes. A missing `title` or a date that cannot be parsed stops the dev server's sync with an error that names the file; a build fails. Fields that the schema does not declare are dropped.

The theme renders `title` as the page heading, so start the body at `##`.

## Containers

Callouts are written with `:::name` blocks:

```md
:::tip
Code blocks are highlighted with shiki. Light and dark colors are both embedded.
:::

:::warn
The dev server shows the site name in the tab. Real page titles are written at build time.
:::
```

`tip`, `info`, `warn` and `danger` have styles in both themes. Any other name works too and renders as a neutral box with the classes `mp-container mp-<name>`, which you can style with `theme.options.css`.

## Code blocks

Fenced code with a language is highlighted by [shiki](https://shiki.style):

```ts
import { defineMarkoPressConfig } from "markopress";

export default defineMarkoPressConfig({
  lang: "en",
});
```

- Colors for the light and dark theme are both in the HTML; they switch together with the theme toggle.
- Languages are loaded when first used, so adding a new language costs nothing on startup.
- A language shiki does not know is rendered as plain text. It never fails the build.
- Code blocks are plain highlighted `<pre><code>` — line numbers, file-name titles and inline diffs are not built in.

To choose other color themes or switch shiki off, see the [`markdown` option](/guide/configuration#markdown).

## Headings and the table of contents

Every Markdown heading gets an id in GitHub's style: lower-case, spaces become `-`, punctuation is dropped, and a repeated heading gets `-1`, `-2` and so on. Link to a section with `#the-id`.

The docs theme collects `##` and `###` headings into the *On this page* column on the right. `#` is the page title and is left out, and deeper levels are not listed.

## Links

Links are emitted as written; markopress does not rewrite them. Link to the page's URL, not its file:

```md
[Images](/guide/images)        ✓
[Images](./images.md)          ✗ there is no route for the file path
```

This also holds on multi-language sites: a Chinese page links to `/zh/guide/images`, an English one to `/guide/images`.

## Images

An image on a line of its own is optimized when [`images.markdown`](/guide/images#markdown-images) is on: it gets responsive variants, a placeholder and the right `srcset`. Without that option, Markdown images are ordinary `<img>` tags, and a relative path is resolved against the page's URL — which breaks for files that sit next to the Markdown file. `<mp-image>` always goes through the pipeline. All of it is in [Images](/guide/images).

## Raw HTML

HTML in Markdown is passed through unchanged. It is not sanitized — your content is trusted like your code — and Markdown plugins do not see it. A heading written as raw `<h2>` gets no id and does not show up in the table of contents.

## Extending the pipeline

markopress parses with [remark](https://github.com/remarkjs/remark), converts with [rehype](https://github.com/rehypejs/rehype) and supports GitHub-flavored Markdown out of the box: tables, task lists, strikethrough and autolinks. For anything else — footnotes, math, custom directives — add unified plugins to the config:

```ts
markdown: {
  remarkPlugins: [myRemarkPlugin],
  rehypePlugins: [myRehypePlugin],
}
```

User plugins run after the built-in steps, so they see the parsed document with GFM and containers already applied.
