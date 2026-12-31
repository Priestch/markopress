# markopress

## 0.8.2

### Patch Changes

- 0b7f3df: Require markopack >= 0.7.2: assets written during the SSG crawl reach the static output on cold builds

  adapter-static copies the project's `public/` into the static output **before** the crawl, so assets generated while pages render during the crawl — data-driven `<mp-image>` writing sharp variants to `public/_markopress/image/` as structured-data pages render — landed only in the source directory. Cold builds shipped HTML referencing files the output did not contain, the second build was complete only because the first crawl had left the files on disk, and the build stayed green throughout (the crawl writes only HTML; nothing verifies referenced assets). markopack 0.7.2 (Priestch/markopack#28) adds a no-clobber second copy of `public/` after the crawl, leaving the existing precedence — crawled HTML over client assets over source `public/` — untouched. The engine's markopack ranges move from ^0.7.1 to ^0.7.2 so every install resolves the fix; verified end to end on a scratch site (cold-build missing referenced assets 50 → 0, re-verified against the published 0.7.2). Markdown-content images and literal-attribute `<mp-image>` were unaffected (compile-time channels). Also corrects the ordering claim in `docs/images-v2-design.md` §5.

## 0.8.1

### Patch Changes

- f5fdea5: search: data-only entries are searchable — title fallback and the `fields` option (feedback C1)

  Entries without a body — data-only collections fed by a custom loader — used to contribute nothing to the search index: their pages rendered fine, but `documentCount` stayed 0 and no query ever matched (downstream feedback C1). Now each such entry gets one document from its title, so an entry named「动静」is findable at `/album/动静`, and the new `fields` option makes structured data searchable:

  ```ts
  search({
    collections: ["albums"],
    fields: { albums: ["tracks.name", "year", "publisher"] },
  });
  ```

  Dot paths descend into `entry.data`, flattening arrays along the way (`tracks.name` yields one document per track; a string-array leaf like `tags: ["x","y"]` flattens the same way). Each value becomes its own document — not a concatenation — with the value as its heading, so a result reads "page title · value" and links to the entry's page: searching a track name lands on its album. Leaf values are limited to string / number / boolean; objects and undefined are skipped rather than guessed at. `fields` keys hit i18n expansion names by base name, matching `collections` semantics.

  Body-less entries also skip the render pass entirely (`ctx.render` was already a no-op returning empty segments for them); entries with a body keep their section documents, and field documents coexist alongside.

## 0.8.0

### Minor Changes

- 848cb43: Add `config.base` for subpath deployments (GitHub Pages project sites, intranet mounts).

  Setting `base: "/docs/"` bakes the prefix into every internal URL the site emits — navigation/sidebar/prev-next links, language switcher, head entries and theme `css` files, image pipeline output, Markdown site-internal links, search results, and the sitemap/RSS/robots absolute URLs — while the build output keeps its mount-root shape (`dist/server/public/` maps directly onto the subpath). Dev and `markopress preview` serve under the same prefix. Sites without `base` are byte-for-byte unchanged.

  Notes for plugin authors: `PluginCtx` gains a normalized `base` field, and `ctx.urlOf` now returns prefixed URLs — filter chrome pages by entry id (`entry.id === "404"`) rather than comparing the URL string.

## 0.7.0

### Minor Changes

- 525b2a1: `contentDir`: zero-config Markdown — declare no collections and `content/` just works

  A site can now start from an empty config: when `collections` is not declared, markopress synthesizes a collection named `content` — a plain glob over `./content` (or the directory you name in `contentDir`) with no schema, so frontmatter is unvalidated. The minimal config is `export default defineMarkoPressConfig({});` plus Markdown files.

  The rules (coexistence, not mutual exclusion):

  - no `collections`, no `contentDir` → synthesized from `./content`
  - `collections` declared, `contentDir` omitted → nothing synthesized — existing sites behave exactly as before
  - both declared → they coexist: Markdown pages from the directory plus your collections (e.g. a CMS-fed one), no hand-written glob required
  - the name `content` is reserved for the synthesized collection while `contentDir` is active; a hand-declared `collections.content` alongside it is a build error

  The synthesized collection is ordinary: plugins and queries refer to it by name, generated types use `Record<string, unknown>`. To move to typed frontmatter, declare `collections.content` over the same directory with a schema — URLs, ids and module paths stay identical; only zod starts checking. Getting-started now teaches the zero-config form first (zod joins at the collections step).

- f7198e5: `mpPage`: one page-level declaration for layout and title (mpLayout renamed, no compat layer)

  Custom pages now declare engine options in a single object export instead of the 0.5.0 boolean/string export:

  ```marko
  export const mpPage = {
    layout: true,                  // was: export const mpLayout = true
    title: "About · Site",         // new: the page's <title>, post-build
  };
  ```

  **Breaking:** `export const mpLayout = …` is no longer accepted — the build stops with a migration message pointing at the new form (a silent ignore would strip the page's shell without warning). Migrate by renaming: `mpLayout = true` → `mpPage = { layout: true }`; `mpLayout = "./shell.marko"` → `mpPage = { layout: "./shell.marko" }`.

  **New — page titles (feedback I2):** `mpPage.title` flows through the theme's `titleTemplate` and is patched into the built HTML, the same pipeline as collection entries — until now a page wrapped in the theme shell could not declare its own `<title>` and showed the site name. Bare pages can declare a title too; in `pnpm dev` the title is still the site name (same as Markdown pages — check titles on the built output).

  **Contract note — page declaration syntax (v1):** the object is read from the page's source at route generation (the page's code is never run), so it stays flat with literal values — keys `layout` / `title`, values `true` / `false` / quoted strings. Unknown keys, duplicate keys, nesting, variables, template literals or `let` stop the build naming the file. Exports starting with `mp` remain reserved for the engine.

## 0.6.2

### Patch Changes

- 9c686d3: Require markopack >= 0.6.2: the vendored compile toolchain closes the dual-instance hole

  markopack 0.6.2 bundles `@marko/compiler` and the `@marko/runtime-tags` translator into its loader, making the compile unit self-contained. Before it, a site's dependency graph could hand the translator a different `@marko/compiler` instance than the one driving the compile (its own transitive caret range floats to the highest version anything in the graph pulled in), splitting the compile session — `"Unable to access Marko File outside of a compilation"`. Sites then needed a graph-wide pnpm override as a workaround; with markopack >= 0.6.2 that override is no longer necessary (verified on a downstream site: fresh resolution with no overrides, a graph holding two compiler copies, build green). The engine's markopack ranges move from ^0.6.1 to ^0.6.2 so every install resolves a vendoring build.

## 0.6.1

### Patch Changes

- d33938e: Exact-pin `@marko/compiler` (5.43.6) to match the existing `@marko/runtime-tags` 6.4.16 pin

  A fresh install of 0.6.0 resolved `@marko/compiler` to 5.44.0 while pnpm's version reuse held the translator at 6.4.16 — a mixed pair across marko's 2026-11-30 lockstep releases (the translator reads the compiler's internal file shape, which changed from `file.opts.filename` to top-level `file.filename` in 5.44.0). Every `.marko` compile died in `trackImportedTemplate` with `Cannot read properties of undefined (reading 'filename')`, so any fresh install of 0.6.0 could not build at all. Exact-pinning the compiler alongside the runtime-tags pin holds the whole dependency graph (including markopack's own ranges, via version reuse) on one matched pair. The two pins are era-matched and must be bumped together; markopack ≥ 0.6.1 pins the same pair on its side.

## 0.6.0

### Minor Changes

- 46843f0: Add `lang` to the site config: sets `<html lang>` on single-language sites (`lang: "en"`, `lang: "zh-CN"`, …). Before, single-language sites rendered `<html>` with no `lang` at all. The option is ignored when `i18n` is declared — there every page's `lang` is its locale code, as before. Sites that do not set `lang` produce byte-identical output.

  Theme layout contract: on single-language sites the generated layouts (`_content/+layout.marko`, the 404 wrapper and `mpLayout` user pages, all from `layout-shape.ts`) now pass `lang` to the theme's `mp-layout` — the configured value when `lang` is set, `undefined` otherwise. Both built-in themes render it as `<html lang>`; an external theme that hardcodes the attribute keeps working and simply ignores the option.

### Patch Changes

- 522436c: Fix page descriptions going missing when the page body mentions `name="description"`. The post-build check for an existing `<meta name="description">` now looks only at `<head>`, so a code sample in the page content no longer suppresses the tag.
- 7d77244: Stop listing the 404 page in the search index. The sitemap and RSS exclusions landed in 0.4.0 (consumer-side, alongside the `routesGenerated`-based sitemap); the search index still treated the `404` entry as a normal page — it now skips `url === "/404"` the same way the RSS plugin does.

  Make `plugins` optional in `MarkoPressConfig`. The quick-start configs in the docs omit it, but the type required it, so a config copied from the docs failed `tsc` with TS2345 while running fine. Omitting `plugins` means no plugins.

- 0945529: Two fixes for the search box:

  - Run the search as soon as the index has loaded when a query was already typed. The search index is fetched on first open; text entered during that window was kept in the input but produced an empty panel until the next keystroke.
  - Start from a clean state when the box is reopened. The query and its results survived closing, so reopening showed the previous hits under an empty input.

## 0.5.1

### Patch Changes

- f9267d5: Bump `@markopack/rspack` and `@markopack/adapter-static` to 0.6.0 (lockstep with `@markopack/compiler` 0.6.0). Pages without client code now ship zero JS in the Rspack build: entry chunks of fully-static pages are elided from the browser build while their stylesheet links survive, and the `window.Run` href bootstrap rides the pinned marko-runtime chunk instead of being injected into every entry. A site without hydrated components is now literally 0 external script tags — the ~1.3 KB gzip per-page floor on the Rspack path is gone, matching the Vite comparison path. Verified on the dogfood build with the search plugin disabled: every content page and 404 renders 0 external script tags, CSS links survive; interactive pages (showcase, markdown component demos, mp-search) keep their JS. Full engine suite (279 tests) green.

## 0.5.0

### Minor Changes

- d48e3f6: Custom pages can now opt into a shell with a `export const mpLayout` declaration in the page file (downstream report F1 — previously custom pages were always bare and had to hand-copy engine internals to get the theme shell or plugin slots):

  - `export const mpLayout = true` — wrap the page in the theme layout (nav/sidebar/head, same as content pages), including plugin slot wiring (e.g. the search box).
  - `export const mpLayout = "./shell.marko"` — wrap it in your own layout instead (path relative to the page file; keep shells outside `pages/`, e.g. in `.markopress/components/`). Plugin slots are wired the same way — a custom shell that declares a `<@search>` attr tag gets the plugin UI.
  - Absent or `false` — bare passthrough, the previous default, unchanged.

  The value is read statically at generation time (never executes page code), so only the literals `true` / `false` / a quoted path are accepted; anything else (variables, template literals, `let`/`var`) fails the build with the file named. Editing the export in dev regenerates the wrapper automatically at the end of the watcher batch. Exports with an `mp` prefix are reserved for the engine.

  The root `+404.marko` page previously missed plugin slot wiring entirely (it wrapped the layout but never received `<@search>`-style slots) — it is now wired like every other shell, via the new `layout-shape.ts` single source of truth for the theme layout call shape (props + slots), shared by the content layout, 404 and opt-in user pages with a consistency test.

  No theme layout contract change in this release — but note for future reference: changes to `mp-layout` props or slot wiring must be listed under a dedicated "Theme layout contract" section in the changeset so downstream custom themes and `mpLayout` shells can be updated.

### Patch Changes

- c57c13d: Fix the Vite comparison path (`build:vite`), broken since the search-gaps work landed: two `@marko/compiler` copies (5.42.11 under `@marko/run@0.11.13`, 5.43.4 under `@marko/runtime-tags`) loaded in one process — `@marko/vite` opened the compilation session against its copy while the runtime-tags translator called `getFile()` against the other, whose module-level state was never set, so every template using attribute tags (`<@search>`, `<const/>`) failed with "Unable to access Marko File outside of a compilation". The site now declares `@marko/compiler` explicitly, aligning the whole graph on a single 5.43.4 instance (lockfile re-resolved; `@marko/run` floats to 0.11.17 within `^0.11.13`). Both bundler paths verified: `build:vite` and the Rspack build crawl 11/11; full engine suite green. A local pre-push hook now runs `build:vite` before every push so the comparison path cannot silently rot again.

## 0.4.0

### Minor Changes

- 7420397: Plugins get a `routesGenerated(ctx, routes)` hook, fired at the end of route generation with the finalized three-source route table (collection pages, custom `pages/` routes, plugin handler routes, each tagged with its origin; param routes stay as patterns like `/blog/$slug`). Collect-style consumers should read this table instead of re-deriving URLs from the store. The built-in sitemap now does exactly that: custom pages appear in `/sitemap.xml`, plugin handler routes (e.g. `/rss.xml`), un-enumerable param patterns and the `/404` chrome page are excluded, and the URL set can no longer drift from the routes the generator actually emits (downstream report E1). The rss feed also stops listing `/404`.

### Patch Changes

- f6fa598: Fix built-in tags that only worked from a source checkout. From the npm package, `<mp-search>` always reported the index as not ready (its options module was imported from `../src/`, which is not published), and `<mp-image>` inside Marko templates failed the build. Engine modules are now resolved per install form, so both work from npm as well as from the workspace.
- d2bcfa3: Bump `@markopack/rspack` and `@markopack/adapter-static` to 0.5.1. The adapter-static release files crawled pages under their decoded path: a `/中文` route used to be written as `%E4%B8%AD%E6%96%87.html`, which every static host answered with 404 at its own URL while the build stayed green; spaces and other encoded characters were affected the same way. Sites built with markopress now serve non-ASCII routes correctly.
- e1a1b6d: A plugin whose `contentSynced` hook throws now fails the build instead of being reduced to a log line — `docs/plugin-design.md` §4 always specified hard-fail on build, but the orchestrator caught every error. Previously a broken plugin could ship a build with its data absent (a fresh checkout: the panel/feed stayed empty) or silently reuse the previous run's `plugin-data` files. The terminal error now names the plugin and keeps the original error as `cause`; dev keeps the log-and-skip degradation, and the serial chain survives a rejected round so later content edits retry normally. Note this can turn builds that previously passed (with missing or stale plugin output) red.
- ea94fe6: Plugin data modules now carry an owner marker (`// markopress-plugin-data owner:<plugin name>`) on their first line, written automatically from the plugin whose hook called `setData` (no plugin code changes needed). At the end of route generation, data modules whose owner is no longer among the configured plugins — or that have no owner marker (files from older versions) — are deleted, so removing a plugin no longer leaves stale `plugin-data/` behind. Module and owner names are also validated against path traversal. Downstream report G1.
- 066f563: Keep `search()` working on sites that have data-only collections (entries without a `body`). `ctx.render(entry)` now returns empty `segments`/`headings` for body-less entries — the behavior page rendering already had — instead of throwing `no renderer for contentType undefined`, which aborted the whole search index as soon as one routed collection contained such an entry. A failed full index rebuild also no longer leaves an empty index behind that later incremental rounds would serialize with only the edited pages in it; the next round rebuilds in full.

## 0.3.0

### Minor Changes

- 7c6b441: Generate `/robots.txt` as a companion route of the sitemap plugin: an allow-all policy plus a `Sitemap:` pointer line single-sourced from the sitemap plugin's `site` option (no more copy-pasting the URL into a static file). Placing your own `public/robots.txt` takes over in dev and build — the generated route is simply not registered.
