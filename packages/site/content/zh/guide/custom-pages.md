---
title: 自定义页面
order: 5
description: pages 目录中的 .marko 页面，用于一切不是 Markdown 的内容——自己持有整个文档的独立页面、套在主题外壳里的页面，以及在页面中读取集合数据。
---

并非每个页面都是 Markdown。带自有布局的落地页、交互式演示、由 API 驱动的视图——这些写成 `pages/` 下的 Marko 文件。

## 文件即路由

`pages/` 下的每个 `.marko` 文件都是一条路由。路径就是 URL：

| 文件 | URL |
|---|---|
| `pages/showcase.marko` | `/showcase` |
| `pages/pricing/team.marko` | `/pricing/team` |
| `pages/guide/index.marko` | `/guide` |
| `pages/404.marko` | 「未找到」页面 |

- 页面使用普通的 Marko：状态、事件处理器、import、`<await>`——Marko 6 支持的一切都可以。
- 开发服务器运行期间添加、删除或重命名页面，会相应地添加或删除路由，无需重启。编辑页面会重新加载它。
- 只允许固定路径。以 `[` 开头的名字会被拒绝，因为构建无法知道该为它渲染哪些 URL。名字不能以 `+` 或 `_` 开头，也不能含点；需要层级就用文件夹。
- 非 `.marko` 的文件会被忽略，所以辅助文件可以放在页面旁边。
- 页面的 URL 不能与 Markdown 页面的冲突。如果 `pages/about.marko` 和 `content/about.md` 同时存在，站点会拒绝启动并指出两个文件。

## 页面持有整个文档

默认情况下，页面写成什么样就渲染成什么样。markopress 不给它包任何东西：没有主题、没有侧边栏、没有 `<html>`。这是刻意的——页面负责自己的标记——所以独立页面要包含自己的文档结构：

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1"/>
  <title>定价</title>
</head>
<body>
  <h1>定价</h1>
  <let/billedAnnually=false>
  <button onClick() { billedAnnually = !billedAnnually }>${billedAnnually ? "按年" : "按月"}</button>
</body>
</html>
```

`.markopress/components/` 里的组件和 markopress 自己的标签（如 `<mp-image>`）在页面里同样可用。图片请使用 `public/` 下的 `src`——这里没有 Markdown 文件可以作为相对路径的基准。

## 使用主题外壳

要让页面渲染在 `docs` 主题里——顶栏、侧边栏、暗色模式——自己渲染主题的布局。它需要的数据在生成的 `.markopress/site.json` 里：

```html
import site from "../.markopress/site.json";
import Layout from "markopress/themes/docs/tags/mp-layout.marko";

<Layout site=site.site nav=site.nav head=site.head tree=site.tree style=site.style lang=site.lang>
  <article>
    <h1>演示</h1>
    <p>Marko 能渲染的一切。</p>
  </article>
</Layout>
```

`site.json` 在内容或配置变化时重新生成；import 它能让页面留在正常的模块图里，所以编辑会即时生效。布局提供文档、顶栏和侧边栏；夹在 `<Layout>` 和 `</Layout>` 之间的是页面正文。布局已经把正文放在一个 `<main>` 元素里了，所以外面再包一层 `<div>` 或 `<article>`，不要再写第二个 `<main>`。主题的 Markdown 排版（`.mp-doc`）属于它的页面组件，这里不会应用，所以请自带 `<style>`；主题的颜色变量（`--mp-fg`、`--mp-border`、`--mp-accent` 等）可以使用，并且会跟随暗色模式。

本站的[演示页](/zh/showcase)就是这样构建的。它还保留了站点的搜索框：搜索框是搜索插件的 UI，生成的页面把它传给布局的 `search` 插槽，所以自己渲染布局的页面要显式传入——作为 `<Layout>` 的子节点，放在正文之前：

```html
<Layout …>
  <@search>
    <mp-search/>
  </@search>
  <article>…</article>
</Layout>
```

## 在页面中读取内容

要在页面里展示内容数据，import 集合生成的模块：

```html
import { entries } from "virtual:mp/collection/docs";
```

`entries` 是一个数组，每条内容对应一个 `{ id, slug, data, headings }`——`data` 是校验后的 frontmatter，`headings` 是页面的标题。它只含元数据，所以在浏览器中运行的组件里使用也是安全的。列表里包含 `404` 这条内容；列举页面时请跳过它。

要拿到渲染后的 HTML，另一个模块包含每条内容的 `segments`。用 `server import` 引入它，让 HTML 永远不进浏览器包：

```html
server import { entries } from "virtual:mp/collection-content/docs";
```

:::warn
`markopress/content` 的 `getCollection` 和 `getEntry` 在页面里不能用。它们读取的是加载配置的那个进程——插件和 loader 所在的进程——的内容 store，而页面在别处运行；调用会以 `No content store set` 失败。请使用上面的虚拟模块。
:::

## 多语言站点上

`pages/` 对默认语言不加语言前缀，其他语言各占一个文件夹，与 `content/` 一样：

| 文件 | URL |
|---|---|
| `pages/showcase.marko` | `/showcase` |
| `pages/zh/showcase.marko` | `/zh/showcase` |

每个文件为自己的 URL 渲染，所以使用主题外壳的页面要传入它那种语言的数据：默认语言用 `site.tree` 和 `site.locales.en.lang`，中文用 `site.locales.zh.tree` 和 `site.locales.zh.lang`，并把 `home` 设为 `"/zh"`，让站点名链接到中文首页。语言切换的数据来自生成的 `.markopress/i18n.js`：`switchTargets(pathname)` 返回当前 URL 在各种语言里对应的页面。[演示页](/showcase)和[它的中文版](/zh/showcase)就是这样构建的。

## 页面得不到的东西

自定义页面在内容层之外，所以不在侧边栏、搜索索引和 RSS 订阅源里，但会出现在 sitemap 中。请从 Markdown 页面链接过去。使用主题外壳的页面，`<title>` 是站点名；来自 frontmatter 的页面标题只对 Markdown 页面生效。

构建会顺着链接渲染它能到达的每个 URL。位于没有任何链接指向的 URL 上的内容，需要把这些 URL 列进 [`ssg.urls`](/zh/guide/configuration)。
