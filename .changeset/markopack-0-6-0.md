---
"markopress": patch
---

Bump `@markopack/rspack` and `@markopack/adapter-static` to 0.6.0 (lockstep with `@markopack/compiler` 0.6.0). Pages without client code now ship zero JS in the Rspack build: entry chunks of fully-static pages are elided from the browser build while their stylesheet links survive, and the `window.Run` href bootstrap rides the pinned marko-runtime chunk instead of being injected into every entry. A site without hydrated components is now literally 0 external script tags — the ~1.3 KB gzip per-page floor on the Rspack path is gone, matching the Vite comparison path. Verified on the dogfood build with the search plugin disabled: every content page and 404 renders 0 external script tags, CSS links survive; interactive pages (showcase, markdown component demos, mp-search) keep their JS. Full engine suite (279 tests) green.
