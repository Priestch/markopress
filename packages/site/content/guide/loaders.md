---
title: Content loaders
order: 10
description: Where a collection's entries come from — the built-in glob loader for local files and the strapi loader for a Strapi instance, how entry ids become URLs, and how to write a loader for any other source.
---

A collection is a loader and a schema. The loader decides where the entries come from and what each one's `id` is; the schema validates their data. Two loaders ship with markopress.

## `glob`

Reads files from a directory. Every collection in this documentation uses it:

```ts
import { defineCollection, glob } from "markopress";

docs: defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./content" }),
  schema: z.object({ title: z.string() }),
}),
```

| Option | Default | Meaning |
|---|---|---|
| `pattern` | — | **Required.** One or more globs relative to `base`; `!` in front of a pattern excludes files |
| `base` | `"."` | Directory the patterns are resolved against. Relative paths are resolved from the project root |
| `root` | `base` | Directory that an entry's `filePath` is stored relative to |
| `generateId` | see below | Computes an entry's `id` |

A pattern may not start with `../` or `/` — set `base` to the parent directory instead. The directory is watched during development: editing a file, adding one or deleting one is applied without a restart.

Markdown is the only file type with a built-in parser. A matched file with another extension is skipped with a warning; reading JSON or YAML data files needs an `entryTypes` entry for the extension, which a plugin can provide ([Hooks](/guide/plugins#hooks)).

### Entry ids

The `id` of a Markdown file is derived from its path under `base`: the extension is dropped and every path segment is slugified — lowercased, whitespace and special characters folded into `-`, letters and digits of any script kept. `content/guide/Getting Started.md` has the id `guide/getting-started`. The last segment `index` stands for the folder itself: `guide/index.md` has the id `guide/index` and the URL `/guide`.

The URL of a page is its id, with a slash in front. Two things follow from that:

- A dot in a file name is kept in the id, and the URL turns each dot into a slash: `api/v1.0.md` is served at `/api/v1/0`. Use `v1-0.md` instead.
- A frontmatter `slug` replaces the whole id. `content/guide/markdown.md` with `slug: writing` has the id `writing` and the URL `/writing` — the file's location no longer matters.

`generateId` gives full control. It receives the file's path relative to `base`, the base as a URL, the parsed frontmatter as `data` and its `slug`:

```ts
loader: glob({
  pattern: "**/*.md",
  base: "./content/releases",
  generateId: ({ data }) => String(data.version),
}),
```

Ids must be unique within a collection. When two files produce the same id, the later one replaces the earlier and a warning names both files.

### The store

The result of a sync is kept in `.markopress/store/<collection>.json`. On the next sync, an entry whose file has not changed is not parsed again, so a rebuild costs one directory scan plus the files that changed. The store is discarded and rebuilt when the collection's schema or loader changes.

## `strapi`

Reads entries from a Strapi instance through its REST API. Versions 4 and 5 are both supported. The Markdown body comes from one field of each entry, frontmatter included:

```ts
import { strapi } from "markopress";

changelog: defineCollection({
  loader: strapi({
    url: process.env.STRAPI_URL ?? "",
    token: process.env.STRAPI_TOKEN,
    contentType: "changelog",
    fields: ["version", "type"],
  }),
  schema: z.object({
    title: z.string(),
    publishAt: z.coerce.date().optional(),
    version: z.string().optional(),
    frontmatter: z.record(z.string(), z.unknown()).optional(),
  }),
}),
```

| Option | Default | Meaning |
|---|---|---|
| `url` | — | **Required.** Base URL of the instance |
| `token` | — | **Required.** Bearer token, read from an environment variable. A literal token in the config is rejected |
| `contentType` | — | **Required.** Content type uid; the REST endpoint is derived from it |
| `endpoint` | derived | Explicit endpoint for a type whose plural is irregular, e.g. `/api/my-news` |
| `populate` | `"*"` | The `populate` query parameter |
| `pageSize` | `100` | Page size of the REST requests |
| `contentPath` | `"content"` | Path to the Markdown text inside an entry |
| `mediaPath` | `"medias"` | Path to the media array inside an entry |
| `fields` | — | Further top-level fields of the entry copied into its data |

The paths are written for the flattened shape, so the same path works for both Strapi versions. A field nested in a component is reached with a dot, as in `contentPath: "content.content"`.

An entry's data holds `title`, `publishAt` and `medias` from the entry, the fields listed in `fields`, and the frontmatter of the Markdown text under `frontmatter` — kept apart from the REST fields so the two can never collide. The id is the Strapi `documentId` (the numeric id on version 4); the slug is the frontmatter `slug`, else the entry's `version`, else the id. Requests are retried on network errors and server errors; a client error such as an expired token stops the build with a message.

Nothing watches a Strapi instance. Changes made there appear on the next build, or after the dev server is restarted. With `STRAPI_OFFLINE=1` in the environment nothing is requested and the store is used as it is, with a warning that it may be out of date.

## Writing a loader

For any other source — a product API, a database, another CMS — write a loader: an object with a `name` and a `load` function that writes entries into the collection's store. This one reads announcements from a JSON API:

```ts
// .markopress/loaders/announcements.ts
import { defineLoader, type Loader } from "markopress";

interface Announcement {
  slug: string;
  title: string;
  date: string;
  markdown: string;
}

export function announcements(baseUrl: string): Loader {
  return defineLoader({
    name: "announcements",
    async load(ctx) {
      const res = await fetch(`${baseUrl}/announcements`);
      if (!res.ok) throw new Error(`announcements: ${res.status} ${res.url}`);
      const rows = (await res.json()) as Array<Announcement>;
      const seen = new Set<string>();
      for (const row of rows) {
        seen.add(row.slug);
        const digest = ctx.generateDigest(row);
        if (ctx.store.get(row.slug)?.digest === digest) continue;

        const md = ctx.entryTypes.get(".md");
        if (!md) throw new Error("announcements: the .md entry type is missing");
        const info = await md.getEntryInfo({
          contents: row.markdown,
          fileUrl: new URL(`file:///announcements/${row.slug}.md`),
        });

        const data = await ctx.parseData({
          id: row.slug,
          data: { ...info.data, title: row.title, date: row.date },
        });
        ctx.store.set({ id: row.slug, slug: row.slug, data, body: info.body, contentType: "text/markdown", digest });
      }
      for (const id of ctx.store.keys()) {
        if (!seen.has(id)) ctx.store.delete(id);
      }
    },
  });
}
```

```ts
// .markopress/config.ts
import { announcements } from "./loaders/announcements.ts";

announcements: defineCollection({
  loader: announcements(process.env.API_URL ?? ""),
  schema: z.object({ title: z.string(), date: z.coerce.date().optional(), order: z.number().optional() }),
}),
```

Three things in that function are what make a loader behave like the built-in ones:

- **Data goes through `ctx.parseData`.** It runs the collection's schema and reports an error with the entry's id when the data does not match. Unvalidated data never reaches the store.
- **The digest is stored.** `ctx.generateDigest(row)` fingerprints a row. An entry whose digest is unchanged is skipped, so a rebuild costs one request.
- **What disappeared is deleted.** Every id seen in a run is collected, and the rest of the store is removed at the end, so a deleted row disappears from the site.

A Markdown body is handed to the `.md` entry type, which returns the frontmatter as `data` and the text without it as `body`; the entry stores the latter with `contentType: "text/markdown"`, and the page is rendered exactly as a file's would be.

`load` runs on every sync, in full. There is no watching for remote sources: data that changes on the server shows up on the next build or after the dev server restarts. A loader that reads files of its own can support live updates by implementing `watchDirs` and `handleFileChange` — the built-in `glob` loader is the reference.

A loader runs in the content layer and must not import a bundler or Marko — only Node's built-ins and its own dependencies. `defineLoader` and the contract types come from `"markopress"`. A loader can live in the site, as above, or be published as a package.
