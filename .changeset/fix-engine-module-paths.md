---
"markopress": patch
---

Fix built-in tags that only worked from a source checkout. From the npm package, `<mp-search>` always reported the index as not ready (its options module was imported from `../src/`, which is not published), and `<mp-image>` inside Marko templates failed the build. Engine modules are now resolved per install form, so both work from npm as well as from the workspace.
