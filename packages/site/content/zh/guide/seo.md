---
title: SEO
order: 8
description: markopress 为搜索引擎放进 HTML 的内容——页面标题、描述、语言、sitemap、robots.txt 和全站 head 条目——以及留给主题或留给你的部分。
---

markopress 站点是静态 HTML：页面的内容就在服务器发出的文件里，所以爬虫无需运行 JavaScript 就能读到整个页面。在这些内容之外，框架和内置插件会生成搜索引擎要找的标签和文件。

## 页面标题

Markdown 页面的 `<title>` 是它 frontmatter 的 `title`，套在主题的 `titleTemplate` 里：

```ts
theme: {
  name: "docs",
  options: { site: "我的项目", titleTemplate: "%s · 我的项目" },
},
```

frontmatter 里写 `title: 安装`，构建出的页面就带有 `<title>安装 · 我的项目</title>`。没有模板时，标题就是页面标题本身。

标题是在构建之后写入 HTML 的，所以开发期间浏览器标签页显示的是站点名。这是已知的局限，不是配置问题。

`pages/` 中使用主题外壳的页面没有自己的页面标题，保留站点名。404 页面与其他页面一样，标题来自它的 frontmatter。

## 描述

frontmatter 的 `description` 会变成 `<meta name="description">` 标签：

```md
---
title: 安装
description: 在新项目中安装 markopress，启动开发服务器并构建静态站点。
---
```

```html
<title>安装 · 我的项目</title>
<meta name="description" content="在新项目中安装 markopress，启动开发服务器并构建静态站点。">
```

这个字段必须是集合 schema 的一部分（`description: z.string().optional()`），并且与标题一样只在构建时注入。请为每个页面都写一条：搜索引擎会把它显示在标题下方，RSS 订阅源也把它用作条目的描述。

## 语言

单语言站点上，配置里的 `lang` 设置 `<html lang>`。多语言站点上，每个页面得到它所属语言的代码，`lang` 被忽略。

```ts
export default defineMarkoPressConfig({
  lang: "zh-CN",
  // …
});
```

搜索引擎用这个属性识别页面的语言；读屏软件用它选择语音。

## Sitemap 与 robots.txt

sitemap 插件产出两个文件：

```ts
import { sitemap } from "markopress";

plugins: [sitemap({ site: "https://example.com" })],
```

- `/sitemap.xml` 列出站点的每个页面，涵盖所有语言——Markdown 页面和 `pages/` 里的页面都在其中。不在其中的有 404 页面、没有 URL 的内容（`route: false`）、带参数的路由，以及 `/rss.xml` 这类插件端点。
- `/robots.txt` 允许一切并指向 sitemap：

```text
User-agent: *
Disallow:

Sitemap: https://example.com/sitemap.xml
```

`site` 是站点最终的源站地址，不带尾斜杠；sitemap 需要绝对 URL。想写自己的规则，就把一个 `robots.txt` 放进 `public/`——生成的那个会让位。

## RSS

订阅源更像是给读者的发现渠道，而不是给爬虫的，但它属于同一份清单。[插件](/zh/guide/plugins)介绍了 `rss` 插件。

## 全站 head 条目

站点验证标签、统计脚本、字体——凡是应该出现在每个页面 `<head>` 里的东西，都写进 `head`：

```ts
export default defineMarkoPressConfig({
  head: [
    { tag: "meta", attrs: { name: "google-site-verification", content: "…" } },
    { tag: "link", attrs: { rel: "preconnect", href: "https://fonts.gstatic.com", crossorigin: true } },
    { tag: "script", attrs: { async: true, src: "https://example.com/analytics.js" } },
    { tag: "script", content: "window.dataLayer = window.dataLayer || [];" },
  ],
  // …
});
```

一个条目包含 `tag`、可选的 `attrs`，以及（对非空元素标签）可选的内联 `content`。设为 `true` 的属性渲染成不带值的属性。脚本原样写进 HTML——内联的在页面绘制前运行——这正是统计和站点验证需要的。条目在每个页面上都相同。

## 留给主题或留给你的部分

- **逐页的 head 条目。** 没有 frontmatter 字段能给单个页面添加标签；`head` 是全站的。
- **Open Graph 与 Twitter Card 标签。** 内置主题不输出它们，所以社交平台上的链接预览取决于平台从标题和描述里读到多少，且没有图片。外部主题可以添加全站标签；逐页的预览在本版本尚不支持。
- **Canonical URL。** 不输出。干净 URL 让每个页面只有一个地址，但如果主机同时也提供 `page.html`，就会出现第二个——请在主机上配置跳转。
- **`hreflang`**，针对多语言站点。见[多语言](/zh/guide/i18n)。
- **结构化数据。** 全站的条目可以走 `head`；没有逐页的机制。

对一个文档站来说，标题、描述、语言和 sitemap 就是搜索引擎正确收录页面所需要的一切。社交预览标签是看得见的缺口。
