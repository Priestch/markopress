---
"markopress": patch
---

Fix page descriptions going missing when the page body mentions `name="description"`. The post-build check for an existing `<meta name="description">` now looks only at `<head>`, so a code sample in the page content no longer suppresses the tag.
