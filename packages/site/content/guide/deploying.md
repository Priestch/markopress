---
title: Deploying
order: 11
description: What markopress build produces, how to preview it, what the build summary tells you, and what a static host has to do with clean URLs — including a recipe for GitHub Pages.
---

`markopress build` produces a static site: a directory of files that any static host can serve. Nothing of markopress runs in production.

## The build output

The site is written to `dist/server/public`; the rest of `dist/` holds the build's working files. A build starts by clearing `dist/`.

```text
dist/server/public/
├─ index.html               /
├─ getting-started.html     /getting-started
├─ guide/
│  ├─ markdown.html         /guide/markdown
│  └─ …
├─ 404.html
├─ robots.txt  sitemap.xml  rss.xml
├─ static/                  style sheets and browser scripts, with hashed file names
└─ _markopress/image/       optimized images, one folder per source image
```

Every page is one HTML file with its content already inside. Internal links use clean URLs — `/guide/markdown`, not `/guide/markdown.html` — so the host has to map a clean URL to its file. The files under `static/` and `_markopress/` are named after their content and can be cached for a long time. Whatever the site keeps in `public/` is copied to the root of the output as well.

By default the site is served from the root of its domain. To deploy under a sub-path such as `https://example.com/docs/`, set `base` in the config — every internal URL is then rewritten to live under `/docs/`, and the output maps directly onto the mount:

```ts
export default defineMarkoPressConfig({
  base: "/docs/", // e.g. a GitHub Pages project site: <name>.github.io/<repo>/
  // …
});
```

Dev, build and preview all follow the prefix, so local commands behave like the deployment. See [`base` in the configuration reference](/guide/configuration) for what gets rewritten and where the boundaries are.

## Previewing

```sh
npx markopress preview
```

serves the build at `http://localhost:3001`, resolving clean URLs and falling back to the 404 page the way a host does. `PORT` selects another port.

## What the build tells you

A build ends with a summary:

```text
Crawled 21, success 21, failed 0, redirect 0, not found 0
```

`not found` counts links to pages that do not exist — a typo, or a link to a page that was removed. The summary lists them. The build still succeeds, since a broken link is no reason to hold back a site, but the list is worth clearing before deploying. `failed` counts pages that could not be rendered; a non-zero value means the site itself is broken.

Two settings cannot be checked for you, so look at them before going live:

- `sitemap({ site })` and `rss({ site })` need the final origin, such as `https://example.com`: the sitemap and the feed contain absolute URLs.
- `lang`, or `i18n` on a multi-language site, decides the language of every page.

## Hosting

**A host that resolves clean URLs** serves the output as it is. Netlify, Vercel, Cloudflare Pages and the like map `/guide/markdown` to `guide/markdown.html` by themselves, and use `404.html` for missing pages.

**A host that does not** needs a rule. With Nginx:

```nginx
location / {
  try_files $uri $uri.html $uri/ =404;
  error_page 404 /404.html;
}
```

**GitHub Pages** needs two adjustments, because it resolves no clean URLs and ignores directories whose name starts with an underscore. A step after the build makes a directory with an `index.html` for every page, and an empty `.nojekyll` file at the root turns off the ignoring:

```sh
npx markopress build
cd dist/server/public
find . -name "*.html" ! -name "index.html" | while read -r file; do
  dir="${file%.html}"
  mkdir -p "$dir" && cp "$file" "$dir/index.html"
done
touch .nojekyll
```

The result is served from the repository's `main` branch or a `gh-pages` branch. At the root of a domain this works for a user site (`<name>.github.io`) or with a custom domain. For a project site under `/<repository>/`, set `base: "/<repository>/"` in the config — the output then maps onto the repository subpath, and the sitemap/RSS/robots absolute URLs follow it.

## Cache headers

Where the host lets you set them: HTML should be revalidated on every request, and the hashed assets kept for as long as possible.

```text
/*.html                 Cache-Control: public, max-age=0, must-revalidate
/static/*               Cache-Control: public, max-age=31536000, immutable
/_markopress/*          Cache-Control: public, max-age=31536000, immutable
```
