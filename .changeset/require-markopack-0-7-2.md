---
"markopress": patch
---

Require markopack >= 0.7.2: assets written during the SSG crawl reach the static output on cold builds

adapter-static copies the project's `public/` into the static output **before** the crawl, so assets generated while pages render during the crawl — data-driven `<mp-image>` writing sharp variants to `public/_markopress/image/` as structured-data pages render — landed only in the source directory. Cold builds shipped HTML referencing files the output did not contain, the second build was complete only because the first crawl had left the files on disk, and the build stayed green throughout (the crawl writes only HTML; nothing verifies referenced assets). markopack 0.7.2 (Priestch/markopack#28) adds a no-clobber second copy of `public/` after the crawl, leaving the existing precedence — crawled HTML over client assets over source `public/` — untouched. The engine's markopack ranges move from ^0.7.1 to ^0.7.2 so every install resolves the fix; verified end to end on a scratch site (cold-build missing referenced assets 50 → 0, re-verified against the published 0.7.2). Markdown-content images and literal-attribute `<mp-image>` were unaffected (compile-time channels). Also corrects the ordering claim in `docs/images-v2-design.md` §5.
