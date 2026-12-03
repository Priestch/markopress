---
"markopress": patch
---

Require markopack >= 0.6.2: the vendored compile toolchain closes the dual-instance hole

markopack 0.6.2 bundles `@marko/compiler` and the `@marko/runtime-tags` translator into its loader, making the compile unit self-contained. Before it, a site's dependency graph could hand the translator a different `@marko/compiler` instance than the one driving the compile (its own transitive caret range floats to the highest version anything in the graph pulled in), splitting the compile session — `"Unable to access Marko File outside of a compilation"`. Sites then needed a graph-wide pnpm override as a workaround; with markopack >= 0.6.2 that override is no longer necessary (verified on a downstream site: fresh resolution with no overrides, a graph holding two compiler copies, build green). The engine's markopack ranges move from ^0.6.1 to ^0.6.2 so every install resolves a vendoring build.
