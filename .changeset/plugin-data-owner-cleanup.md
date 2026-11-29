---
"markopress": patch
---

Plugin data modules now carry an owner marker (`// markopress-plugin-data owner:<plugin name>`) on their first line, written automatically from the plugin whose hook called `setData` (no plugin code changes needed). At the end of route generation, data modules whose owner is no longer among the configured plugins — or that have no owner marker (files from older versions) — are deleted, so removing a plugin no longer leaves stale `plugin-data/` behind. Module and owner names are also validated against path traversal. Downstream report G1.
