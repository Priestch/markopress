---
title: 主题
order: 6
description: 内置的 docs 与 blog 主题——选项、侧边栏、样式、暗色模式和 CSS 变量——以及外部主题需要提供什么。
---

主题是页面之外的那一层：导航、排版、每个页面共用的框架。markopress 自带两个主题，`docs` 和 `blog`，也接受外部主题。

```ts
// .markopress/config.ts
theme: {
  name: "docs",
  options: {
    site: "我的项目",
    titleTemplate: "%s · 我的项目",
    sidebar: { collections: ["docs"] },
    style: "starlight",
  },
},
```

不写 `theme` 就得到带默认值的 `docs` 主题。

## docs 主题

默认主题，也是本站使用的主题。每个 Markdown 页面都有：

- 顶栏：站点名、搜索框（如果安装了搜索插件）、多语言站点上的语言切换，以及主题切换按钮；
- 由 `sidebar.collections` 构建的侧边栏——每个文件夹一个分组，当前页面高亮；
- 页面正文、二级和三级标题的目录，以及上一篇和下一篇的链接；
- 一行页脚：`<站点名> · built with markopress`。

宽度小于 960px 时，侧边栏变成从菜单按钮打开的抽屉。

### 选项

| 选项 | 默认值 | 含义 |
|---|---|---|
| `site` | `"markopress"` | 站点名：顶栏、页脚，以及页面标题的基础 |
| `titleTemplate` | `"%s"` | 页面 `<title>` 模板；`%s` 替换为页面 frontmatter 的 `title` |
| `sidebar.collections` | 全部集合 | 构成侧边栏的集合 |
| `sidebar.sortBy` | `"alpha"` | `"date"` 按日期排序，最新的在前，上一篇/下一篇也随之按时间排列 |
| `style` | `"default"` | 风格预设：`default`、`vitepress`、`starlight`、`nextra` 或 `docusaurus` |
| `css` | — | 你自己的样式表：`public/` 下文件的路径或路径数组 |

页面标题在构建之后写入 HTML，所以开发期间浏览器标签页显示的是站点名。`<head>` 里最终有什么，见 [SEO](/zh/guide/seo)。

### 暗色模式

顶栏的切换按钮在三种状态间循环——亮色、暗色、跟随系统。选择保存在 `localStorage` 的 `markopress-theme` 键下，由一段内联脚本在首帧绘制前应用，所以页面绝不会闪一下错误的主题。

状态通过 `<html>` 上的属性暴露出来：`data-theme` 是实际生效的主题（`light` 或 `dark`），`data-theme-choice` 是用户的选择（`light`、`dark` 或 `system`）。你自己的 CSS 可以据此响应：

```css
html[data-theme="dark"] .my-callout {
  background: #1d1f2b;
}
```

### 用 CSS 定制

主题由 CSS 变量驱动。要改变颜色、圆角或宽度，在你自己的样式表里覆盖它们，并把样式表列在 `theme.options.css` 里：

```css
/* public/custom.css */
html:root[data-style] {
  --mp-accent: #b91c1c;
  --mp-radius: 12px;
}
html:root[data-style][data-theme="dark"] {
  --mp-accent: #f87171;
}
```

```ts
theme: {
  name: "docs",
  options: { css: "public/custom.css" },
}
```

| 变量 | 用途 |
|---|---|
| `--mp-bg`、`--mp-bg-soft` | 页面背景；悬停和次要表面 |
| `--mp-fg`、`--mp-fg-muted` | 正文文字；次要文字 |
| `--mp-border` | 边框和分隔线 |
| `--mp-accent` | 链接、侧边栏当前项、焦点 |
| `--mp-radius` | 按钮和侧边栏当前项的圆角 |
| `--mp-content-w`、`--mp-sidebar-w`、`--mp-toc-w` | 内容栏、侧边栏和目录的宽度 |
| `--mp-font-mono` | 等宽文字 |

上面的选择器刻意带上了优先级（specificity）。主题自己的样式表链接在你的之后，所以与主题规则打平的规则会输——而主题把变量声明在 `:root` 下，又分别用风格预设和暗色模式各一个属性再声明一遍。`html:root[data-style]` 在亮色下压过预设规则；第二个块在暗色下压过它们。对于你自己的组件，写普通选择器即可；只有在覆盖主题已经设置过样式的东西时才需要这份优先级。对 `.mp-topbar` 这样的主题 class 也一样——要给它换样式，就提高优先级，比如写成 `html .mp-topbar`。

## blog 主题

没有侧边栏的主题：顶栏放站点名和 `options.nav` 里的链接，然后是内容。选择方式相同：

```ts
theme: {
  name: "blog",
  options: {
    site: "我的博客",
    nav: [{ href: "/", label: "文章" }, { href: "/about", label: "关于" }],
    sidebar: { sortBy: "date" },
  },
},
```

页面通过 frontmatter 的 `layout` 选择布局，所以它必须是集合 schema 的一部分：

```ts
schema: z.object({
  title: z.string(),
  date: z.coerce.date().optional(),
  description: z.string().optional(),
  layout: z.enum(["home", "list", "post", "page"]).optional(),
}),
```

| `layout` | 渲染内容 |
|---|---|
| `home` | 由页面的 `title` 和 `description` 组成的 hero，然后是最近八篇文章及日期 |
| `list` | 页面标题，然后是所有文章及日期 |
| `post` | 默认值：正文上方是标题、日期和描述，下方有上一篇和下一篇文章的链接 |
| `page` | 普通页面：标题和正文 |

`home`、`list` 以及上一篇/下一篇链接使用的文章顺序来自侧边栏排序。默认的 `"alpha"` 是标题顺序，此时「上一篇」「下一篇」没有意义——所以博客要设置 `sidebar.sortBy: "date"`。

:::warn
blog 主题的界面文字是中文（`最近文章`、`较早` / `较新`），并且没有语言切换。英文博客请使用 `docs` 主题或外部主题，直到这一点改变。
:::

## 外部主题

主题是一个带有两个 Marko 标签 `mp-layout` 和 `mp-page` 的包。把 `theme.name` 指向它的 npm 包名或本地路径：

```ts
theme: { name: "markopress-theme-acme", options: { … } }
theme: { name: "./themes/acme", options: { … } }
```

这个包提供：

| 文件 | 角色 |
|---|---|
| `package.json` | 名称与依赖——`@marko/runtime-tags` 必须是依赖，版本与 markopress 使用的一致 |
| `marko.json` | 可选；标签不在 `tags/` 里时用它声明 `"tags-dir"` |
| `tags/mp-layout.marko` | 外壳：`<html>`、`<head>`、顶栏、侧边栏、页脚 |
| `tags/mp-page.marko` | 单个页面：正文、目录、上一篇/下一篇 |

这个包不能声明 `exports` 字段；markopress 会读取 `<name>/package.json` 来检查两个标签都存在。npm 主题需要像其他依赖一样安装在站点里。

`mp-layout` 接收 `site`、`tree`（侧边栏）、`style`、`nav`、`head`（站点的 head 条目）、`content`（页面正文）以及安装了搜索插件时的 `search`（搜索框）。它还接收 `lang`——多语言站点上是页面所属语言的代码，单语言站点上是配置的 `lang`（配置了才有）；多语言站点上另有 `home` 和 `languages`。`mp-page` 接收 `page`（`{ data, segments, headings }`——`data` 即 frontmatter）、`nav`（`{ prev, next }`）和 `flat`（按阅读顺序排列的所有页面）。这些输入附带两项义务：布局要在 `<head>` 里渲染 `head`，页面要输出内容样式——依赖 markopress 时两者都只是一个标签：`<mp-head-entries entries=input.head/>` 和 `<mp-content-styles/>`。上面的 CSS 变量就是颜色的契约，所以站点的覆盖对任何遵守它们的主题都有效。[自定义页面](/zh/guide/custom-pages)里有最小的一个布局——只渲染 `content` 和 `search`，别无其他。
