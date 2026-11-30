---
"markopress": patch
---

A plugin whose `contentSynced` hook throws now fails the build instead of being reduced to a log line — `docs/plugin-design.md` §4 always specified hard-fail on build, but the orchestrator caught every error. Previously a broken plugin could ship a build with its data absent (a fresh checkout: the panel/feed stayed empty) or silently reuse the previous run's `plugin-data` files. The terminal error now names the plugin and keeps the original error as `cause`; dev keeps the log-and-skip degradation, and the serial chain survives a rejected round so later content edits retry normally. Note this can turn builds that previously passed (with missing or stale plugin output) red.
