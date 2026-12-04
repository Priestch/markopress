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

要让页面渲染在主题的布局里——对 `docs` 主题来说是顶栏、侧边栏和暗色模式；站点有的话，还有搜索框和语言切换——在页面文件里声明即可：

```html
export const mpPage = {
  layout: true,
  title: "演示",
};

<article>
  <h1>演示</h1>
  <p>Marko 能渲染的一切。</p>
</article>
```

页面随后像 Markdown 页面一样被包起来：站点的导航和侧边栏传给布局，页面成为布局的正文，插件的插槽也一并接上——页面对搜索只字未提，也能得到搜索框，因为搜索插件声明了这个插槽。本站的[演示页](/zh/showcase)就是这样构建的。

布局把正文放在一个 `<main>` 元素里，所以外面再包一层 `<div>` 或 `<article>`，不要再写第二个 `<main>`。主题的 Markdown 排版（`.mp-doc`）属于它的页面组件，这里不会应用，所以请自带 `<style>`；主题的颜色变量（`--mp-fg`、`--mp-border`、`--mp-accent` 等）可以使用，并且会跟随暗色模式。

`title` 是可选的：构建后经主题的 `titleTemplate` 成为页面的 `<title>`，与集合条目走同一条管道。`pnpm dev` 期间标题仍是站名——和 Markdown 页面一样，标题要在构建产物上检查。

这个声明在生成路由时从文件源码里读取，不会运行页面代码。规则如下：

- 对象保持扁平、值为字面量——`true`、`false` 或带引号的字符串。白名单（`layout`、`title`）之外的键、不认识的值、嵌套、变量或 `let` 会让构建失败，并指出文件名。
- 以 `mp` 开头的导出名保留给引擎。

开发服务器运行期间修改这个声明，和编辑页面一样即时生效，无需重启。

## 自己的外壳

`layout` 也接受一个自定义布局的路径，相对页面文件：

```html
export const mpPage = { layout: "../.markopress/components/shell.marko" };
```

这个文件必须存在、以 `.marko` 结尾，并且位于 `pages/` 之外——`pages/` 里的任何东西都会成为路由，所以 `.markopress/components/` 是自然的去处。它以页面作为自己的正文内容，以插件插槽作为标签参数：渲染 `input.search` 的外壳会得到搜索框，不渲染的则不受影响。

```html
<!-- .markopress/components/shell.marko -->
<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8"/>
  <title>我的站点</title>
</head>
<body>
  <nav>…</nav>
  <main>
    <${input.content}/>
  </main>
</body>
</html>
```

自定义外壳不会收到任何站点数据。`<title>` 和 `<html lang>` 由它自己设置，其余需要的东西自己 import——生成的 `.markopress/site.json` 里有站名、导航和侧边栏树。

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

`mpPage = { layout: true }` 时，外壳跟随 URL：包装按正在渲染的语言选取导航、侧边栏和 `lang`，所以中文页面得到中文侧边栏，站名链接到 `/zh`，切换器把两个文件配成一对。[演示页](/showcase)和[它的中文版](/zh/showcase)就是这样构建的；两个文件只在文字、链接和读取的集合（`docs` 与 `docs@zh`）上不同。

自定义外壳得不到这些，需要时自己从 URL 推导语言。辅助函数在生成的 `.markopress/i18n.js` 里：`localeOf(pathname)` 和 `switchTargets(pathname)`，后者返回当前 URL 在各种语言里对应的页面。每种语言的数据——站名、侧边栏树、`lang`、根路径——在 `site.json` 的 `locales` 下。

## 页面得不到的东西

自定义页面在内容层之外，所以不在侧边栏、搜索索引和 RSS 订阅源里，但会出现在 sitemap 中。请从 Markdown 页面链接过去。使用主题外壳的页面，`<title>` 是站点名；来自 frontmatter 的页面标题只对 Markdown 页面生效。

构建会顺着链接渲染它能到达的每个 URL。位于没有任何链接指向的 URL 上的内容，需要把这些 URL 列进 [`ssg.urls`](/zh/guide/configuration)。
