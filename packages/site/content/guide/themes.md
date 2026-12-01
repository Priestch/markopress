---
title: Themes
order: 6
description: The built-in docs and blog themes — options, sidebar, styles, dark mode and CSS variables — and what an external theme has to provide.
---

A theme is the shell around your pages: navigation, typography, the frame every page shares. markopress ships two themes, `docs` and `blog`, and accepts external ones.

```ts
// .markopress/config.ts
theme: {
  name: "docs",
  options: {
    site: "My Project",
    titleTemplate: "%s · My Project",
    sidebar: { collections: ["docs"] },
    style: "starlight",
  },
},
```

Leave `theme` out and you get the `docs` theme with its defaults.

## The docs theme

The default theme, and the one this site uses. Every Markdown page gets:

- a top bar with the site name, the search box (if the search plugin is installed), the language switch on multi-language sites and a theme toggle;
- a sidebar built from `sidebar.collections` — one group per folder, the current page highlighted;
- the page body, a table of contents for its second- and third-level headings, and links to the previous and next page;
- a footer reading `<site> · built with markopress`.

Below 960px wide the sidebar becomes a drawer opened from a menu button.

### Options

| Option | Default | Meaning |
|---|---|---|
| `site` | `"markopress"` | Site name: top bar, footer, and the base of the page title |
| `titleTemplate` | `"%s"` | Page `<title>` template; `%s` is replaced with the page's frontmatter `title` |
| `sidebar.collections` | all collections | The collections that make up the sidebar |
| `sidebar.sortBy` | `"alpha"` | `"date"` orders pages by date, newest first, and makes previous/next follow time instead of title order |
| `style` | `"default"` | Visual preset: `default`, `vitepress`, `starlight`, `nextra` or `docusaurus` |
| `css` | — | Style sheets of your own: a path or array of paths to files under `public/` |

The page title is written into the HTML after the build, so during development the browser tab shows the site name. See [SEO](/guide/seo) for what ends up in `<head>`.

### Dark mode

The toggle in the top bar cycles through three states — light, dark and follow the system. The choice is stored in `localStorage` under `markopress-theme` and applied before the first paint by an inline script, so a page never flashes the wrong theme.

The state is exposed as attributes on `<html>`: `data-theme` is the resolved theme (`light` or `dark`), `data-theme-choice` the user's choice (`light`, `dark` or `system`). Your own CSS can react to them:

```css
html[data-theme="dark"] .my-callout {
  background: #1d1f2b;
}
```

### Customizing with CSS

The theme is driven by CSS variables. To change colors, radii or widths, override them in a style sheet of your own and list it in `theme.options.css`:

```css
/* public/custom.css */
html:root[data-style] {
  --mp-accent: #b91c1c;
  --mp-radius: 12px;
}
html:root[data-style][data-theme="dark"] {
  --mp-accent: #f87171;
}
```

```ts
theme: {
  name: "docs",
  options: { css: "public/custom.css" },
}
```

| Variable | Used for |
|---|---|
| `--mp-bg`, `--mp-bg-soft` | Page background; hover and secondary surfaces |
| `--mp-fg`, `--mp-fg-muted` | Text; secondary text |
| `--mp-border` | Borders and dividers |
| `--mp-accent` | Links, the active sidebar item, focus |
| `--mp-radius` | Corner radius of buttons and the active sidebar item |
| `--mp-content-w`, `--mp-sidebar-w`, `--mp-toc-w` | Widths of the content column, the sidebar and the table of contents |
| `--mp-font-mono` | Monospace text |

The selectors above carry their specificity on purpose. The theme's own style sheet is linked after yours, so a rule that ties with one of the theme's loses — and the theme declares its variables under `:root`, and again with one attribute per style preset and one for dark mode. `html:root[data-style]` outranks the preset rules in light mode; the second block outranks them in dark mode. For your own components, write plain selectors; the specificity is only needed when overriding something the theme already styles. The same applies to theme classes such as `.mp-topbar` — to restyle one, raise the specificity, for example `html .mp-topbar`.

## The blog theme

A theme without a sidebar: a top bar with the site name and whatever links `options.nav` holds, then the content. It is selected the same way:

```ts
theme: {
  name: "blog",
  options: {
    site: "My Blog",
    nav: [{ href: "/", label: "Posts" }, { href: "/about", label: "About" }],
    sidebar: { sortBy: "date" },
  },
},
```

Pages choose their layout through frontmatter `layout`, which therefore has to be part of the collection's schema:

```ts
schema: z.object({
  title: z.string(),
  date: z.coerce.date().optional(),
  description: z.string().optional(),
  layout: z.enum(["home", "list", "post", "page"]).optional(),
}),
```

| `layout` | Renders |
|---|---|
| `home` | A hero from the page's `title` and `description`, then the eight most recent posts with their dates |
| `list` | The page title, then all posts with dates |
| `post` | The default: title, date and description above the body, with links to the previous and next post |
| `page` | A plain page: title and body |

The post order that `home`, `list` and the previous/next links use comes from the sidebar sort. With the default `"alpha"` it is title order, and "previous" and "next" mean nothing — so set `sidebar.sortBy: "date"` for a blog.

:::warn
The blog theme's interface strings are Chinese (`最近文章`, `较早` / `较新`), and it has no language switch. For an English blog, use the `docs` theme or an external theme until this changes.
:::

## External themes

A theme is a package with two Marko tags, `mp-layout` and `mp-page`. Point `theme.name` at it as an npm package name or a local path:

```ts
theme: { name: "markopress-theme-acme", options: { … } }
theme: { name: "./themes/acme", options: { … } }
```

The package provides:

| File | Role |
|---|---|
| `package.json` | Name and dependencies — `@marko/runtime-tags` must be a dependency, at the version markopress uses |
| `marko.json` | Optional; declares `"tags-dir"` when the tags are not in `tags/` |
| `tags/mp-layout.marko` | The shell: `<html>`, `<head>`, top bar, sidebar, footer |
| `tags/mp-page.marko` | One page: body, table of contents, previous/next |

The package must not declare an `exports` field; markopress reads `<name>/package.json` to check that both tags exist. An npm theme has to be installed in the site like any dependency.

`mp-layout` receives `site`, `tree` (the sidebar), `style`, `nav`, `head` (the site's head entries), `content` (the page body) and, when installed, `search` (the search box). It also receives `lang` — the page's language code on multi-language sites, the configured `lang` on single-language sites that set one — and, on multi-language sites, `home` and `languages`. `mp-page` receives `page` (`{ data, segments, headings }` — the data is the frontmatter), `nav` (`{ prev, next }`) and `flat` (every page in reading order). Two obligations come with the inputs: the layout renders `head` inside `<head>`, and the page emits the content styles — with markopress as a dependency both are one tag, `<mp-head-entries entries=input.head/>` and `<mp-content-styles/>`. The CSS variables above are the contract for colors, so a site's overrides work with any theme that honors them. [Custom pages](/guide/custom-pages#your-own-shell) shows the smallest layout there is — one that renders `content` and `search` and nothing else.
