---
title: Markdown
order: 2
description: Markdown 文件如何成为页面——frontmatter、路由与侧边栏顺序、容器、代码高亮、链接与图片，以及接入 remark 或 rehype 插件。
---

`glob` 集合中的每个 `.md` 文件都是一个页面。文件所在的位置决定它的 URL 和它在侧边栏中的位置；frontmatter 在此基础上做微调。

## 从文件到页面

| 文件 | URL | 在侧边栏中 |
|---|---|---|
| `content/index.md` | `/` | 首页链接 |
| `content/about.md` | `/about` | 顶层页面 |
| `content/guide/index.md` | `/guide` | `指南` 分组，且分组本身可点击 |
| `content/guide/markdown.md` | `/guide/markdown` | `指南` 分组里的一个页面 |
| `content/404.md` | — | 渲染为「未找到」页面 |

- **路径逐段做 slug 化。** 任何文字的字母和数字都保留，其余字符变成 `-`，并转为小写：`Getting Started.md` 变成 `/getting-started`，`指南.md` 变成 `/指南`。
- **`index.md` 是所在文件夹的落地页。** `guide/index.md` 对应 `/guide`。它的 `title` 和 `order` 成为分组的标题和顺序。
- **顺序**在每个文件夹内决定。带 `order` 的页面——来自 frontmatter，或来自 `01-` 这样的数字文件前缀——排在前面，按升序；其余按字母顺序跟在后面，数字按自然大小比较（`page-2` 在 `page-10` 之前）。数字前缀能决定排序，但会留在 URL 里，所以在意 URL 整洁时请用 `order`。首页永远排第一。
- 内容目录**根部的 `404.md`** 成为站点的「未找到」页面。它不出现在侧边栏、订阅源和 sitemap 里。

## Frontmatter

Frontmatter 是文件顶部夹在 `---` 行之间的 YAML。有哪些字段由你集合的 schema 决定；下面这些是 markopress 和内置主题会读取的：

```yaml
---
title: 快速上手
description: 创建项目、写页面、运行开发服务器并构建。
date: 2026-11-30
order: 1
slug: start-here
---
```

| 字段 | 用途 |
|---|---|
| `title` | 页面的 `<h1>`、侧边栏标签、`<title>` 标签和搜索结果。没有它时，文件名会被转成标题 |
| `description` | 构建产物中的 `<meta name="description">` 标签、RSS 订阅源里的条目，以及博客列表里的摘要 |
| `date` | RSS 的发布日期，以及主题按日期排序时的排序键 |
| `order` | 在侧边栏中的位置；数字小的在前 |
| `slug` | 替换由路径得到的 id。URL *和* 侧边栏位置都改为跟随 slug 而不是文件路径，所以 `slug: guide/intro` 能把一个页面移进 `guide` 分组，无论文件放在哪里 |

站点启动时以及文件每次变化时，内容都会按 schema 校验。缺少 `title` 或日期无法解析，会让开发服务器的同步报错并指出文件名；构建则会失败。schema 没有声明的字段会被丢弃。

主题会把 `title` 渲染成页面标题，所以正文请从 `##` 开始。

## 容器

提示框用 `:::name` 块书写：

```md
:::tip
代码块用 shiki 高亮。亮色与暗色配色都内嵌在页面里。
:::

:::warn
开发服务器里，标签页显示的是站点名。真正的页面标题在构建时写入。
:::
```

`tip`、`info`、`warn` 和 `danger` 在两个主题里都有样式。其他任何名字也可以用，会渲染成一个带 `mp-container mp-<name>` 类的中性方框，你可以用 `theme.options.css` 给它写样式。

## 代码块

带语言的围栏代码由 [shiki](https://shiki.style) 高亮：

```ts
import { defineMarkoPressConfig } from "markopress";

export default defineMarkoPressConfig({
  lang: "zh-CN",
});
```

- 亮色和暗色两套配色都在 HTML 里，随主题切换一起切换。
- 语言在首次用到时才加载，所以新增一种语言不会增加启动成本。
- shiki 不认识的语言按纯文本渲染，从不会让构建失败。
- 代码块就是高亮后的 `<pre><code>`——行号、文件名标题和行内 diff 都不是内置的。

想换配色主题或关掉 shiki，见 [`markdown` 选项](/zh/guide/configuration)。

## 标题与目录

每个 Markdown 标题都会得到一个 GitHub 风格的 id：小写、空格变成 `-`、标点去掉，重复的标题依次得到 `-1`、`-2`。用 `#the-id` 链接到某个小节。

docs 主题把 `##` 和 `###` 标题收进右侧的「本页内容」栏。`#` 是页面标题，不列入；更深的层级也不列入。

## 链接

链接原样输出，markopress 不做改写。请链接到页面的 URL，而不是它的文件：

```md
[图片](/zh/guide/images)      ✓
[图片](./images.md)           ✗ 文件路径没有对应的路由
```

多语言站点上也是如此：中文页面链接到 `/zh/guide/images`，英文页面链接到 `/guide/images`。

## 图片

独占一行的图片在开启 [`images.markdown`](/zh/guide/images) 时会被优化：得到响应式变体、占位图和正确的 `srcset`。没有这个选项时，Markdown 图片就是普通的 `<img>` 标签，相对路径按页面的 URL 解析——对放在 Markdown 文件旁边的图片来说这就错了。`<mp-image>` 总是走图片管线。全部内容见[图片](/zh/guide/images)。

## 原始 HTML

Markdown 里的 HTML 原样透传。它不会被消毒——你的内容与你的代码享有同等的信任——Markdown 插件也看不到它。用原始 `<h2>` 写的标题没有 id，不会出现在目录里。

## 扩展管线

markopress 用 [remark](https://github.com/remarkjs/remark) 解析、用 [rehype](https://github.com/rehypejs/rehype) 转换，并开箱即用地支持 GitHub 风格 Markdown：表格、任务列表、删除线和自动链接。其他需求——脚注、数学公式、自定义指令——在配置里添加 unified 插件：

```ts
markdown: {
  remarkPlugins: [myRemarkPlugin],
  rehypePlugins: [myRehypePlugin],
}
```

用户插件在内置步骤之后运行，看到的是已经应用了 GFM 和容器的解析后文档。
