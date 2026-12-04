---
"markopress": minor
---

`mpPage`: one page-level declaration for layout and title (mpLayout renamed, no compat layer)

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
