---
"markopress": patch
---

Stop listing the 404 page in the search index. The sitemap and RSS exclusions landed in 0.4.0 (consumer-side, alongside the `routesGenerated`-based sitemap); the search index still treated the `404` entry as a normal page — it now skips `url === "/404"` the same way the RSS plugin does.

Make `plugins` optional in `MarkoPressConfig`. The quick-start configs in the docs omit it, but the type required it, so a config copied from the docs failed `tsc` with TS2345 while running fine. Omitting `plugins` means no plugins.
