---
"markopress": patch
---

Exact-pin `@marko/compiler` (5.43.6) to match the existing `@marko/runtime-tags` 6.4.16 pin

A fresh install of 0.6.0 resolved `@marko/compiler` to 5.44.0 while pnpm's version reuse held the translator at 6.4.16 — a mixed pair across marko's 2026-11-30 lockstep releases (the translator reads the compiler's internal file shape, which changed from `file.opts.filename` to top-level `file.filename` in 5.44.0). Every `.marko` compile died in `trackImportedTemplate` with `Cannot read properties of undefined (reading 'filename')`, so any fresh install of 0.6.0 could not build at all. Exact-pinning the compiler alongside the runtime-tags pin holds the whole dependency graph (including markopack's own ranges, via version reuse) on one matched pair. The two pins are era-matched and must be bumped together; markopack ≥ 0.6.1 pins the same pair on its side.
