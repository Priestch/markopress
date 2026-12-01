---
"markopress": minor
---

Add `lang` to the site config: sets `<html lang>` on single-language sites (`lang: "en"`, `lang: "zh-CN"`, …). Before, single-language sites rendered `<html>` with no `lang` at all. The option is ignored when `i18n` is declared — there every page's `lang` is its locale code, as before. Sites that do not set `lang` produce byte-identical output.

Theme layout contract: on single-language sites the generated layouts (`_content/+layout.marko`, the 404 wrapper and `mpLayout` user pages, all from `layout-shape.ts`) now pass `lang` to the theme's `mp-layout` — the configured value when `lang` is set, `undefined` otherwise. Both built-in themes render it as `<html lang>`; an external theme that hardcodes the attribute keeps working and simply ignores the option.
