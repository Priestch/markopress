---
"markopress": patch
---

Fix the Vite comparison path (`build:vite`), broken since the search-gaps work landed: two `@marko/compiler` copies (5.42.11 under `@marko/run@0.11.13`, 5.43.4 under `@marko/runtime-tags`) loaded in one process — `@marko/vite` opened the compilation session against its copy while the runtime-tags translator called `getFile()` against the other, whose module-level state was never set, so every template using attribute tags (`<@search>`, `<const/>`) failed with "Unable to access Marko File outside of a compilation". The site now declares `@marko/compiler` explicitly, aligning the whole graph on a single 5.43.4 instance (lockfile re-resolved; `@marko/run` floats to 0.11.17 within `^0.11.13`). Both bundler paths verified: `build:vite` and the Rspack build crawl 11/11; full engine suite green. A local pre-push hook now runs `build:vite` before every push so the comparison path cannot silently rot again.
