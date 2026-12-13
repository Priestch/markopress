---
title: Introduction
order: 0
description: markopress is a Markdown-driven content framework built on Marko 6 — Markdown files become pages, collections are typed, and dev, build and preview are one command each.
---

:::hero
**Marko 6 · docs & content sites**

# Markdown files in, a static site out

Typed collections, components in prose and zero-JS pages — dev, build and preview are one command each. This website is itself a markopress site.

[Get started](/getting-started) [View on GitHub](https://github.com/Priestch/markopress)
:::

:::features
- **Markdown as the content model**
  GitHub-flavored Markdown, light/dark syntax highlighting, `:::tip` containers, heading anchors, a table of contents. remark and rehype plugins plug in when you need more.
- **Typed collections**
  Every entry is validated against a zod schema. A typo in frontmatter fails the build and names the file.
- **Components in prose**
  Write a Marko component and use it directly inside Markdown. It is server-rendered and resumed in the browser, with no hydration boilerplate.
- **An image pipeline**
  Responsive AVIF/WebP variants, placeholders and `srcset` from one tag, for local images and for remote images you authorize.
- **The afternoon parts included**
  RSS, sitemap and `robots.txt`, local full-text search that works for Chinese as well as Latin text, dark mode, a 404 page.
- **Multi-language, one build**
  Every locale with its own URLs, sidebar and search entries. Two themes ship in the package, or bring your own.
:::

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
