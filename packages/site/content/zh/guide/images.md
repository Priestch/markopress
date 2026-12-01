---
title: 图片
order: 4
description: 用 mp-image 生成优化后的响应式图片——本地与已授权的远程来源、AVIF 与 WebP 变体、sizes、占位图，以及 Markdown 图片接管。
---

`<mp-image>` 把一张图片变成响应式 HTML：合适的宽度和格式在构建期生成，标记在图片加载前就预留好空间，浏览器会选择它能用的最小文件。

## 基本用法

把图片放在 Markdown 文件旁边，独占一行写这个标签：

````md
<mp-image src="images-sample.png" alt="示例图片"/>
````

<mp-image src="images-sample.png" alt="示例图片"/>

原图尺寸是 1280×640。markopress 生成了多种宽度的 WebP 和 AVIF 变体，把模糊占位图写进了页面，并设置了 `width`、`height` 和 `srcset`，所以加载过程中页面不会跳动。

## 文件可以放在哪里

- **Markdown 文件旁边。** 相对 `src` 以该文件所在目录解析。这是通常的选择；让图片和使用它的页面放在一起。
- **`public/` 里。** 以 `/` 开头的 `src` 以站点的 `public/` 目录解析：`src="/hero.png"` 读取 `public/hero.png`。适合被许多页面共用的图片，以及 `pages/*.marko` 中的图片——那里没有 Markdown 文件可以作为相对路径的基准。

`png`、`jpg`、`webp` 和 `avif` 会被完整处理。`gif` 和 `svg` 原样复制，并输出为普通的 `<img>`，因为转换会丢失动画或清晰度。其他格式不做处理。

生成的文件放在 `public/_markopress/image/` 下，按内容哈希命名。把这个目录加进 `.gitignore`；它会按需重建。

## 属性

```md
<mp-image src="images-sample.png" alt="…" layout="fixed" width=480 quality=70 placeholder="color"/>
```

| 属性 | 默认值 | 含义 |
|---|---|---|
| `src` | — | **必填。** 本地路径或远程 URL |
| `alt` | 空 | 替代文字。为看不到图片的读者描述它 |
| `title` | — | 作为提示显示 |
| `layout` | `responsive` | `responsive` 随显示宽度缩放，最大不超过原图；`fixed` 以精确的 CSS 像素宽度渲染，并为高密度屏幕生成变体；`fluid` 填满容器的宽度 |
| `width`、`height` | 原始尺寸 | 显示尺寸。给出其中一个，另一个按宽高比推算 |
| `quality` | `80` | 压缩质量，`1`–`100` |
| `sizes` | 由 `layout` 推导 | 给浏览器的 `sizes` 提示。图片显示在比页面窄的栏里时覆盖它 |
| `placeholder` | `blur` | `blur` 内嵌一张微小的模糊副本；`color` 使用主色；`none` 不添加任何东西，适合首屏可见、每个字节都要计较的图片 |
| `formats` | 来自 `images.formats` | 逗号分隔的列表，例如 `formats="avif,webp"` |
| `densities` | — | 要输出的像素密度，相对于显示宽度，例如 `densities="1,2,3"`。与 `fixed` 搭配最有用。不设置时，`fixed` 输出 1× 和 2×，其他布局输出 320 到 1920 的一组宽度 |
| `fetchpriority` | — | 对首屏可见的图片设 `fetchpriority="high"` |
| `link` | 关闭 | 任意值都会把图片包进一个指向原始文件的链接，在新标签页打开 |
| `class` | — | 加在外层容器上的额外 class，供你自己的 CSS 使用 |

记住：不带引号的值是数字，带引号的值是字符串——`width=480`，但 `placeholder="color"`。

### 固定宽度

```md
<mp-image src="images-sample.png" alt="…" layout="fixed" width=480/>
```

<mp-image src="images-sample.png" alt="固定宽度的示例图片" layout="fixed" width=480/>

### 更低的质量，主色占位

```md
<mp-image src="images-sample.png" alt="…" quality=40 width=640 placeholder="color"/>
```

<mp-image src="images-sample.png" alt="低质量的示例图片" quality=40 width=640 placeholder="color"/>

### 链接到原图

```md
<mp-image src="images-sample.png" alt="…" width=480 link/>
```

<mp-image src="images-sample.png" alt="链接到原图的示例图片" width=480 link/>

## Markdown 图片

开启 `images.markdown` 后，普通的 Markdown 图片也会被优化，作者可以继续写 `![]()`：

```ts
// .markopress/config.ts
images: {
  markdown: true,
}
```

```md
![用普通 Markdown 写的示例图片](images-sample.png)
```

![用普通 Markdown 写的示例图片](images-sample.png)

- 只有**独占一行**的图片会被处理。句子中间的图片保持为普通的 `<img>`。
- `alt` 和 `title` 来自 Markdown 语法。其他所有属性都来自全站默认值：

```ts
images: {
  markdown: {
    width: 1200,
    quality: 75,
    placeholder: "blur",
    link: true, // 把每张图片包进指向原图的链接
  },
}
```

要为某一张图片覆盖默认值，改用 `<mp-image>` 写它。

不开启 `images.markdown` 时，Markdown 图片就是普通的 `<img>` 标签，相对路径由浏览器按页面的 URL 解析——这够不到放在 Markdown 文件旁边的文件。所以对于放在一起的图片，要么打开这个选项，要么使用 `<mp-image>`。

## 远程图片

markopress 绝不会从你没有指名的主机下载图片。列出你信任的主机：

```ts
images: {
  domains: ["images.example.com"],
  remotePatterns: [
    { protocol: "https", hostname: "*.cdn.example.com" }, // 任意子域
  ],
}
```

位于已列出主机上的图片会被下载，并与本地图片同样地处理。下载内容缓存在 `.markopress/cache/images` 下，并用 `ETag` 和 `Last-Modified` 重新验证，所以没有变化的远程图片在下一次构建时不花任何代价。

其他任何主机上的图片保留为指向原 URL 的普通 `<img>`：不下载、不缩放、不转换。

:::warn
已授权的远程图片下载失败时，构建会停止——坏掉的图片不该悄悄上线。开发期错误会显示在图片的位置上，服务器继续运行。
:::

## 输出格式

`images.formats` 决定全站生成什么：

| 设置 | 标记 |
|---|---|
| `["webp"]`（默认） | 带 WebP 变体的 `<img srcset>` |
| `["avif", "webp"]` | `<picture>`，含 AVIF `<source>`、WebP `<source>` 和原图作为回退 |

本站使用 `["avif", "webp"]`，所以本页的每张图片都是 `<picture>`。AVIF 文件在同等质量下比 WebP 更小，但生成耗时更长；结果有缓存，所以每张图片只付一次代价。

## 全站设置

`images` 下的所有配置：

```ts
images: {
  domains: ["images.example.com"],
  remotePatterns: [{ protocol: "https", hostname: "*.cdn.example.com" }],
  markdown: true, // 或者一个默认值对象
  formats: ["avif", "webp"],
}
```

`<mp-image>` 上的属性覆盖全站格式；`markdown` 默认值只作用于 `![]()` 图片。
