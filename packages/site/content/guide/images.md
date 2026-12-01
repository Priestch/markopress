---
title: Images
order: 4
description: Optimized responsive images with mp-image — local and authorized remote sources, AVIF and WebP variants, sizes, placeholders and Markdown image takeover.
---

`<mp-image>` turns an image into responsive HTML: the right widths and formats are generated at build time, the markup reserves space before the image loads, and the browser picks the smallest file it can use.

## Basic usage

Put the image next to the Markdown file and write the tag on a line of its own:

````md
<mp-image src="images-sample.png" alt="A sample image"/>
````

<mp-image src="images-sample.png" alt="A sample image"/>

The source image is 1280×640. markopress generated WebP and AVIF variants at several widths, wrote a blurred placeholder into the page and set `width`, `height` and `srcset`, so nothing shifts while it loads.

## Where files can live

- **Next to the Markdown file.** A relative `src` is resolved against the file's directory. This is the usual choice; keep the image with the page that uses it.
- **In `public/`.** A `src` that starts with `/` is resolved against the site's `public/` directory: `src="/hero.png"` reads `public/hero.png`. Use this for images shared by many pages, and in `pages/*.marko`, where there is no Markdown file to be relative to.

Formats: `png`, `jpg`, `webp` and `avif` are fully processed. `gif` and `svg` are copied as they are and emitted as a plain `<img>`, since converting them would lose animation or crispness. Anything else is left untouched.

The generated files go to `public/_markopress/image/`, named by content hash. Add that directory to `.gitignore`; it is rebuilt on demand.

## Attributes

```md
<mp-image src="images-sample.png" alt="…" layout="fixed" width=480 quality=70 placeholder="color"/>
```

| Attribute | Default | Meaning |
|---|---|---|
| `src` | — | **Required.** Local path or remote URL |
| `alt` | empty | Alt text. Describe the image for readers who cannot see it |
| `title` | — | Shown as a tooltip |
| `layout` | `responsive` | `responsive` scales up to the display width and never beyond the original; `fixed` renders at an exact width in CSS pixels, with variants for high-density screens; `fluid` fills the width of its container |
| `width`, `height` | original size | Display size. Give either one and the other follows from the aspect ratio |
| `quality` | `80` | Compression quality, `1`–`100` |
| `sizes` | derived from `layout` | The `sizes` hint for the browser. Override it when the image is shown in a narrower column than the page |
| `placeholder` | `blur` | `blur` embeds a tiny blurred copy; `color` uses the dominant color; `none` adds nothing, for above-the-fold images where every byte counts |
| `formats` | from `images.formats` | Comma-separated list, e.g. `formats="avif,webp"` |
| `densities` | — | Which pixel densities to emit, relative to the display width, e.g. `densities="1,2,3"`. Most useful with `fixed`. Without it, `fixed` emits 1× and 2× and the other layouts emit a ladder of widths from 320 to 1920 |
| `fetchpriority` | — | Set `fetchpriority="high"` on the image that is visible on first paint |
| `link` | off | Any value wraps the image in a link to the original file, opened in a new tab |
| `class` | — | Extra class on the wrapper, for your own CSS |

Remember that unquoted values are numbers and quoted values are strings: `width=480`, but `placeholder="color"`.

### Fixed width

```md
<mp-image src="images-sample.png" alt="…" layout="fixed" width=480/>
```

<mp-image src="images-sample.png" alt="A fixed-width sample image" layout="fixed" width=480/>

### Lower quality, dominant-color placeholder

```md
<mp-image src="images-sample.png" alt="…" quality=40 width=640 placeholder="color"/>
```

<mp-image src="images-sample.png" alt="A lower-quality sample image" quality=40 width=640 placeholder="color"/>

### Link to the original

```md
<mp-image src="images-sample.png" alt="…" width=480 link/>
```

<mp-image src="images-sample.png" alt="A sample image that links to the original" width=480 link/>

## Markdown images

With `images.markdown`, ordinary Markdown images are optimized too, so authors can keep writing `![]()`:

```ts
// .markopress/config.ts
images: {
  markdown: true,
}
```

```md
![A sample image written as plain Markdown](images-sample.png)
```

![A sample image written as plain Markdown](images-sample.png)

- Only an image that is **on a line of its own** is processed. An image inside a sentence is left as a plain `<img>`.
- `alt` and `title` come from the Markdown syntax. Every other attribute comes from the site-wide defaults:

```ts
images: {
  markdown: {
    width: 1200,
    quality: 75,
    placeholder: "blur",
    link: true, // wrap each image in a link to the original
  },
}
```

To override the defaults for one image, write it as `<mp-image>` instead.

Without `images.markdown`, Markdown images are ordinary `<img>` tags and relative paths are resolved by the browser against the page's URL — which does not reach files that sit next to the Markdown file. So for co-located images, either turn this option on or use `<mp-image>`.

## Remote images

markopress never downloads from a host you did not name. List the hosts you trust:

```ts
images: {
  domains: ["images.example.com"],
  remotePatterns: [
    { protocol: "https", hostname: "*.cdn.example.com" }, // any sub-domain
  ],
}
```

An image on a listed host is downloaded and processed exactly like a local one. Downloads are cached under `.markopress/cache/images` and revalidated with `ETag` and `Last-Modified`, so unchanged remote images cost nothing on the next build.

An image on any other host is left as a plain `<img>` that points at the original URL: it is not downloaded, resized or converted.

:::warn
The build stops when an authorized remote image cannot be downloaded — a broken image should not ship unnoticed. In development the error is shown in place of the image and the server keeps running.
:::

## Output formats

`images.formats` decides what is generated for the whole site:

| Setting | Markup |
|---|---|
| `["webp"]` (default) | `<img srcset>` with WebP variants |
| `["avif", "webp"]` | `<picture>` with an AVIF `<source>`, a WebP `<source>` and the original as fallback |

This site uses `["avif", "webp"]`, so every image on this page is a `<picture>`. AVIF files are smaller than WebP at the same quality but take longer to generate; the results are cached, so the cost is paid once per image.

## Site-wide settings

Everything under `images` in the config:

```ts
images: {
  domains: ["images.example.com"],
  remotePatterns: [{ protocol: "https", hostname: "*.cdn.example.com" }],
  markdown: true, // or an object of defaults
  formats: ["avif", "webp"],
}
```

Individual `<mp-image>` attributes override the site-wide formats; `markdown` defaults apply only to `![]()` images.
