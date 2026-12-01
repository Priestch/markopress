---
"markopress": minor
---

Add `lang` to the site config: sets `<html lang>` on single-language sites (`lang: "en"`, `lang: "zh-CN"`, …). Before, single-language sites rendered `<html>` with no `lang` at all. The option is ignored when `i18n` is declared — there every page's `lang` is its locale code, as before. Sites that do not set `lang` produce byte-identical output.
