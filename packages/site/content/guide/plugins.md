---
title: Plugins
order: 9
description: The built-in sitemap, rss and search plugins with their options, and how to write a plugin of your own — routes, data modules, and hooks that read or transform content.
---

Plugins extend markopress where the config leaves room: extra endpoints, data derived from the content, changes to page bodies. Three ship with the package.

```ts
import { rss, search, sitemap } from "markopress";

plugins: [
  sitemap({ site: "https://example.com" }),
  rss({ site: "https://example.com", title: "My Project" }),
  search({ lang: "en" }),
],
```

`plugins` is optional; a site without any works.

## Built-in plugins

### `sitemap`

`sitemap({ site })` serves `/sitemap.xml` and `/robots.txt`. Both are described under [SEO](/guide/seo#sitemap-and-robotstxt).

### `rss`

`rss(options)` serves `/rss.xml` from the entries of the site's collections.

| Option | Default | Meaning |
|---|---|---|
| `site` | — | **Required.** Absolute origin for item links, e.g. `https://example.com` |
| `title` | `site` | Feed title |
| `description` | empty | Feed description |
| `collections` | all collections | Which collections to include. On a multi-language site the default is the default language only |
| `limit` | none | Maximum number of items |
| `dateField` | `"date"` | The frontmatter field used as the publication date |

Items are sorted by date, newest first; entries without a date come last. An item's description is its frontmatter `description` — the body is never excerpted. Entries without a URL (`route: false`) and the 404 page are left out.

### `search`

`search(options)` puts a search box in the docs theme's top bar and builds a full-text index over the site:

| Option | Default | Meaning |
|---|---|---|
| `collections` | all collections | The collections to index |
| `titleField` | `"title"` | The frontmatter field used as a page's title |
| `fields` | — | Data fields to index: collection name → dot paths into `entry.data` |
| `lang` | `"zh"` | Language of the interface strings: `en` or `zh` |
| `labels` | — | Replacements for individual interface strings, on top of `lang` |

The index is built whenever content syncs and ships with the site. A query runs entirely in the browser; there is no search service behind it. Pages are indexed section by section, so a result names the heading it was found under. Matching is fuzzy and prefix-based, and Chinese text is indexed character by character, so a query needs no spaces. On a multi-language site the one index covers every language.

Entries without a body — data-only collections fed by a custom loader — are searchable too: each gets one document from its title, and `fields` makes structured data searchable. Dot paths descend into `entry.data`, flattening arrays along the way; each value becomes its own document whose heading carries the value, so a result reads "page title · value" and links to the entry's page:

```ts
search({
  collections: ["albums"],
  fields: { albums: ["tracks.name", "year", "publisher"] },
});
```

Searching a track name lands on its album's page — the shape that made this feature worth building.

`labels` replaces single strings:

```ts
search({
  lang: "en",
  labels: { button: "Find", placeholder: "Type to find…" },
}),
```

| Key | The string |
|---|---|
| `button` | Text of the button that opens the search |
| `dialog` | Accessible name of the button and the dialog |
| `placeholder` | Input placeholder |
| `loading` | Shown while the index loads |
| `unavailable` | Shown when no index exists yet — the first moments of a dev server |
| `empty` | Shown for a query without results; `{query}` is replaced with the query |

## Writing a plugin

A plugin is an object with a `name` and the hooks it needs. It can be written in the config file, in a module next to it, or published as an npm package. The plugin below adds one endpoint that reports when the site was built:

```ts
// .markopress/plugins/built-at.ts
import type { MarkoPressPlugin } from "markopress";

export function builtAt(): MarkoPressPlugin {
  return {
    name: "built-at",
    staticData: { "built-at": { at: new Date().toISOString() } },
    routes: () => [
      {
        path: "/built-at.txt",
        handlerModule: new URL("./built-at-handler.ts", import.meta.url).pathname,
        verbs: ["GET"],
      },
    ],
  };
}
```

```ts
// .markopress/plugins/built-at-handler.ts
import data from "virtual:mp/plugin/built-at";

export function GET(): Response {
  const { at } = data as { at: string };
  return new Response(`built at ${at}\n`, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
```

```ts
// .markopress/config.ts
import { builtAt } from "./plugins/built-at.ts";

plugins: [builtAt()],
```

`staticData` writes small data modules when the site starts. Each key becomes the module `virtual:mp/plugin/<key>`, its value the default export, and the file exists before anything compiles — so handlers and Marko tags can import it without timing concerns.

`routes` declares endpoints. Each one names a handler module — anything the bundler can resolve: a file in the site, given as an absolute path as above, or a package export — and the HTTP verbs it handles. The module exports one function per verb; a function receives the request and returns a `Response`, as in marko-run. During a build every endpoint is requested once and its response becomes a static file. That is how `sitemap.xml` and `rss.xml` are produced, and why a route cannot take parameters.

### Hooks

| Hook | Runs | For |
|---|---|---|
| `routes(ctx)` | Once at startup | Endpoints: `{ path, handlerModule, verbs }` |
| `staticData` | Once at startup | Data modules that exist before compilation |
| `contentSynced(ctx, changed?)` | After every content sync, in the background | Data derived from the content as a whole — aggregates, indexes, feeds. Results are written with `ctx.setData(name, value)` |
| `routesGenerated(ctx, routes)` | After the route table is finalized: once per build, and in development whenever routes are regenerated | Data derived from the site's full list of routes — the `sitemap` plugin builds its URL set here |
| `transformBody(body, entry, ctx)` | When an entry is rendered | Changing an entry's Markdown before it is parsed |
| `pageData(entry, ctx)` | When an entry is rendered | Extra fields, merged into the entry's `data` |
| `slots` | Once at startup | Names of the `mp-*` tags the plugin offers to themes, such as `["mp-search"]`. Markdown pages, the 404 page and custom pages that declare `mpPage` render them |
| `entryTypes` | Once at startup | Teaching the content layer about file types other than Markdown |

The hooks receive the same context:

| `ctx` | Content |
|---|---|
| `store` | The content store: `values(collection)` lists a collection, `get(collection, id)` fetches one entry |
| `config` | The content config, with every collection |
| `render(entry)` | Renders an entry to HTML through the site's Markdown pipeline |
| `urlOf(collection, id)` | The page URL of an entry, or `null` when it has none |
| `setData(name, value)` | Writes the data module `virtual:mp/plugin/<name>` |
| `i18n` | The language settings, on multi-language sites |

The remaining hooks, on the same plugin:

```ts
async contentSynced(ctx) {
  const pages = ctx.store.values("docs");
  await ctx.setData("stats", { pages: pages.length });
},
transformBody: async (body, entry) =>
  entry.id === "changelog" ? `${body}\n\n_Generated ${new Date().toISOString()}._\n` : body,
pageData: async (entry) => ({ source: entry.filePath }),
```

- `setData` is the counterpart of `staticData` for data that depends on content. It writes during the sync, which in development runs in the background — so import such a module dynamically (`await import("virtual:mp/plugin/stats")`) or in a handler, never statically from a tag that renders on first load.
- `transformBody` and `pageData` run once per entry and content change; their results are cached until the entry changes. `transformBody` receives the Markdown after frontmatter is stripped, and its output is what the page renders. `ctx.render` does **not** apply it — the search index, for instance, sees the original Markdown.
- `routesGenerated` receives the final route table as its second argument, one `{ path, origin, collection? }` per route. `origin` is `"collection"` for Markdown pages, `"user"` for pages in `pages/` and `"plugin"` for endpoints; a route with a parameter arrives as its pattern, such as `/blog/$slug`. Results are written with `ctx.setData`, as with `contentSynced`.
- `pageData` fields are merged over the frontmatter, so a key of the same name replaces it. Pages and components read them through the collection's data module — `virtual:mp/collection/docs` exports each entry's `data` with these fields included.

`getCollection` and `getEntry` from `markopress/content` work inside every hook of this table: hooks run in the process that loads the config. They fail in pages, which run elsewhere — pages use the `virtual:` modules instead ([Custom pages](/guide/custom-pages#reading-content-in-a-page)).
