---
"markopress": patch
---

Bump `@markopack/rspack` and `@markopack/adapter-static` to 0.5.1. The adapter-static release files crawled pages under their decoded path: a `/中文` route used to be written as `%E4%B8%AD%E6%96%87.html`, which every static host answered with 404 at its own URL while the build stayed green; spaces and other encoded characters were affected the same way. Sites built with markopress now serve non-ASCII routes correctly.
