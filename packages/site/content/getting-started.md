---
title: Getting Started
order: 1
description: Create a markopress project, write your first pages, and run the dev server, a production build and the preview.
---

This page builds a working site from an empty directory. It takes about two minutes.

## Requirements

- **Node.js 22.18 or newer.** The engine and your config run on Node's built-in TypeScript support, so there is nothing to compile first.
- **pnpm**, npm or any other package manager. The commands below use pnpm.

## 1. Create the project

```sh
mkdir my-site && cd my-site
pnpm init
pnpm add markopress
mkdir -p content .markopress
```

There is no scaffolding CLI. A markopress project is a `package.json`, one config file and your content.

## 2. Set up package.json

The config file is an ES module, so the project has to be ESM. Add `"type": "module"` and the three commands:

```json
{
  "type": "module",
  "scripts": {
    "dev": "markopress dev",
    "build": "markopress build",
    "preview": "markopress preview"
  }
}
```

Inside a monorepo, put these in the package that holds the site.

## 3. Add the site config

Create `.markopress/config.ts`. It is the only file markopress reads for configuration:

```ts
import { defineMarkoPressConfig } from "markopress";

export default defineMarkoPressConfig({});
```

That is a complete config. With no `collections` declared, every `.md` file under `content/` becomes a page of an implicit collection named `content`; the site name and the theme (the built-in `docs`) have defaults too. To keep Markdown somewhere else, point at it:

```ts
import { defineMarkoPressConfig } from "markopress";

export default defineMarkoPressConfig({ contentDir: "./posts" });
```

Everything else — theme, images, plugins, languages — has a sensible default and can be added later. The full list is in [Configuration](/guide/configuration).

When you outgrow the default — frontmatter validation, content from a CMS or structured data — declare [collections](/guide/configuration#collections) yourself; `pnpm add zod` comes with that step. Declaring a collection named `content` over the same directory takes over from the implicit one without changing a single URL, so the path from zero config to typed frontmatter loses nothing.

## 4. Write pages

Create `content/index.md`. It is the home page:

```md
---
title: Hello markopress
---

Welcome to your new site.
```

Add more files as you like. The file path **is** the URL:

| File | URL |
|---|---|
| `content/index.md` | `/` |
| `content/about.md` | `/about` |
| `content/guide/index.md` | `/guide` |
| `content/guide/install.md` | `/guide/install` |
| `content/404.md` | the not-found page |

Folders become groups in the sidebar and `index.md` files become landing pages. The rules are in [Markdown](/guide/markdown).

## 5. Run the dev server

```sh
pnpm dev
```

Open http://localhost:3000 — set `PORT` to use a different port. You get the built-in `docs` theme: a top bar, a sidebar generated from your files, a table of contents and a dark-mode toggle.

While the server runs:

- Saving a Markdown file reloads the page with the new content. Only that one entry is processed again.
- Adding or removing files adds or removes routes. No restart needed.
- Editing `.markopress/config.ts` rebuilds the whole site.

## 6. Build and preview

```sh
pnpm build
pnpm preview
```

`markopress build` renders every page to static HTML and writes a self-contained directory to `dist/server/public/`: the pages, their assets, optimized images, and whatever plugins produce such as `sitemap.xml` and `rss.xml`. `markopress preview` serves that directory at http://localhost:3001.

`dist/` and the generated parts of `.markopress/` are build output. Ignore them, but keep the files that are yours:

```gitignore
dist/
.markopress/*
!.markopress/config.ts
!.markopress/components/
```

## Project structure

```
my-site/
├─ content/               Markdown pages (one collection)
├─ pages/                 optional: .marko pages for what isn't Markdown
├─ public/                optional: static files served as-is
├─ .markopress/
│  ├─ config.ts           the site config (yours)
│  ├─ components/         optional: Marko components usable in Markdown (yours)
│  └─ …                   generated on dev/build: routes, content store, types
└─ dist/server/public/    build output
```

## Next steps

- [Configuration](/guide/configuration) — every option, with its default
- [Markdown](/guide/markdown), [Components](/guide/components), [Images](/guide/images) — writing content
- [Themes](/guide/themes) and [Custom pages](/guide/custom-pages) — how it looks
- [Deploying](/guide/deploying) — where `dist/server/public/` goes
