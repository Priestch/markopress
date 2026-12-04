---
"markopress": minor
---

`contentDir`: zero-config Markdown — declare no collections and `content/` just works

A site can now start from an empty config: when `collections` is not declared, markopress synthesizes a collection named `content` — a plain glob over `./content` (or the directory you name in `contentDir`) with no schema, so frontmatter is unvalidated. The minimal config is `export default defineMarkoPressConfig({});` plus Markdown files.

The rules (coexistence, not mutual exclusion):

- no `collections`, no `contentDir` → synthesized from `./content`
- `collections` declared, `contentDir` omitted → nothing synthesized — existing sites behave exactly as before
- both declared → they coexist: Markdown pages from the directory plus your collections (e.g. a CMS-fed one), no hand-written glob required
- the name `content` is reserved for the synthesized collection while `contentDir` is active; a hand-declared `collections.content` alongside it is a build error

The synthesized collection is ordinary: plugins and queries refer to it by name, generated types use `Record<string, unknown>`. To move to typed frontmatter, declare `collections.content` over the same directory with a schema — URLs, ids and module paths stay identical; only zod starts checking. Getting-started now teaches the zero-config form first (zod joins at the collections step).
