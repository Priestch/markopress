---
"markopress": patch
---

Two fixes for the search box:

- Run the search as soon as the index has loaded when a query was already typed. The search index is fetched on first open; text entered during that window was kept in the input but produced an empty panel until the next keystroke.
- Start from a clean state when the box is reopened. The query and its results survived closing, so reopening showed the previous hits under an empty input.
