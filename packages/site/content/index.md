---
title: Introduction
order: 0
description: markopress is a Markdown-driven content framework built on Marko 6 — Markdown files become pages, collections are typed, and dev, build and preview are one command each.
---

markopress turns a folder of Markdown into a static site. Each `.md` file becomes a route; the sidebar, prev/next links, table of contents, search index, RSS feed and sitemap are all derived from the same files. Pages are rendered to HTML at build time with [Marko 6](https://markojs.com), so readers get real markup and only the components that are actually interactive ship browser code.

## What you get

- **Markdown as the content model** — GitHub-flavored Markdown, syntax highlighting with a light/dark pair, `:::tip` containers, heading anchors and a table of contents. remark and rehype plugins plug in when you need more.
- **Typed collections** — every entry is validated against a zod schema. A typo in frontmatter fails the build and names the file.
- **Components in prose** — write a Marko component and use it directly inside Markdown. It is server-rendered and resumed in the browser, with no hydration boilerplate.
- **An image pipeline** — `<mp-image>` builds responsive AVIF/WebP variants, placeholders and `srcset` for local images and for remote images you authorize.
- **The parts that usually take an afternoon** — RSS, sitemap and `robots.txt`, local full-text search that works for Chinese as well as Latin text, dark mode, `<head>` entries, `<html lang>`, a 404 page.
- **Multi-language sites** — one build produces every language, each with its own URLs, sidebar and search entries.
- **Two themes, or your own** — a `docs` theme and a `blog` theme ship in the package; an external theme is just a package that provides two tags.

## A site in three steps

```sh
mkdir my-site && cd my-site && pnpm init && pnpm add markopress zod
mkdir -p content .markopress
```

Create `.markopress/config.ts`:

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

Add `"type": "module"` and a `dev` script to `package.json`, drop a `content/index.md` next to the config, then:

```sh
pnpm dev      # http://localhost:3000, reloads on every edit
pnpm build    # static site in dist/server/public/
```

[Getting Started](/getting-started) walks through the whole setup, including the build and what goes into `.gitignore`.

## Explore the docs

- [Getting Started](/getting-started) — install, first page, dev, build
- [Configuration](/guide/configuration) — every option of `.markopress/config.ts`
- [Markdown](/guide/markdown) · [Components](/guide/components) · [Images](/guide/images) — authoring
- [Custom pages](/guide/custom-pages) · [Themes](/guide/themes) · [Multiple languages](/guide/i18n) — presentation
- [SEO, head and feeds](/guide/seo) · [Plugins](/guide/plugins) · [Content loaders](/guide/loaders) · [Deploying](/guide/deploying)

## About the project

markopress is [MIT licensed](https://github.com/Priestch/markopress/blob/main/LICENSE) and developed in the open at [github.com/Priestch/markopress](https://github.com/Priestch/markopress). This website is built with markopress; its content is the `packages/site/content` directory of the repository.
