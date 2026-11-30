---
"markopress": minor
---

Custom pages can now opt into a shell with a `export const mpLayout` declaration in the page file (downstream report F1 — previously custom pages were always bare and had to hand-copy engine internals to get the theme shell or plugin slots):

- `export const mpLayout = true` — wrap the page in the theme layout (nav/sidebar/head, same as content pages), including plugin slot wiring (e.g. the search box).
- `export const mpLayout = "./shell.marko"` — wrap it in your own layout instead (path relative to the page file; keep shells outside `pages/`, e.g. in `.markopress/components/`). Plugin slots are wired the same way — a custom shell that declares a `<@search>` attr tag gets the plugin UI.
- Absent or `false` — bare passthrough, the previous default, unchanged.

The value is read statically at generation time (never executes page code), so only the literals `true` / `false` / a quoted path are accepted; anything else (variables, template literals, `let`/`var`) fails the build with the file named. Editing the export in dev regenerates the wrapper automatically at the end of the watcher batch. Exports with an `mp` prefix are reserved for the engine.

The root `+404.marko` page previously missed plugin slot wiring entirely (it wrapped the layout but never received `<@search>`-style slots) — it is now wired like every other shell, via the new `layout-shape.ts` single source of truth for the theme layout call shape (props + slots), shared by the content layout, 404 and opt-in user pages with a consistency test.

No theme layout contract change in this release — but note for future reference: changes to `mp-layout` props or slot wiring must be listed under a dedicated "Theme layout contract" section in the changeset so downstream custom themes and `mpLayout` shells can be updated.
