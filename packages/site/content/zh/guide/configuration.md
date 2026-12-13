---
title: 配置
order: 1
description: .markopress/config.ts 的每个选项——集合、主题、markdown、images、head、插件、语言、开发代理和 SSG URL——含类型与默认值。
---

`.markopress/config.ts` 是唯一的配置文件。它是一个普通的 ES 模块，带一个默认导出：

```ts
import { defineCollection, defineMarkoPressConfig, glob } from "markopress";
import { z } from "zod";

export default defineMarkoPressConfig({
  collections: {
    docs: defineCollection({
      loader: glob({ pattern: "**/*.md", base: "./content" }),
      schema: z.object({ title: z.string() }),
    }),
  },
});
```

`defineMarkoPressConfig` 只是原样返回参数，存在的意义是让编辑器检查结构。每个选项都是可选的：什么都不声明，`content/` 下的每个 `.md` 文件就是一页（见下面 `contentDir` 的默认行为），用内置 `docs` 主题渲染。编辑这个文件会让开发服务器的内容管线按新设置重启。

## 总览

| 选项 | 配置的内容 | 默认值 |
|---|---|---|
| `contentDir` | 零配置的 Markdown 目录 | 未声明 `collections` 时为 `./content` |
| `collections` | 内容从哪里来，以及它的 schema | — |
| `base` | 把站点部署在子路径下 | 站点根 `/` |
| `lang` | 单语言站点的 `<html lang>` | 不输出 |
| `i18n` | 额外的语言 | 单语言 |
| `theme` | 用哪个主题及其选项 | 内置 `docs` 主题 |
| `markdown` | Markdown 管线 | 开启 shiki 高亮 |
| `images` | 图片管线 | WebP，远程图关闭，Markdown 图片关闭 |
| `head` | 注入每个页面 `<head>` 的标签 | 无 |
| `plugins` | sitemap、RSS、搜索和第三方插件 | 无 |
| `dev` | 开发服务器（代理） | 无 |
| `ssg` | 构建时额外渲染的 URL | 无 |

精确类型以 `MarkoPressConfig`（从 `markopress` 导出）的 TypeScript 定义为准。

## `contentDir`

`contentDir` 是 Markdown 的零配置通道。未声明 `collections` 时，markopress 会合成一个名为 `content` 的集合——对该目录的普通 glob（`**/*.md`），无 schema，frontmatter 不校验：

```ts
export default defineMarkoPressConfig({
  contentDir: "./posts", // 省略 = "./content"
});
```

规则：

- 不写 `collections`、不写 `contentDir` —— 从 `./content` 合成 `content` 集合。
- 声明了 `collections`、省略 `contentDir` —— 不合成，以你声明的为准（已经能跑的配置继续原样工作）。
- 两者都声明 —— 共存：目录里的 Markdown 页面加上你的集合，`contentDir` 和 CMS 喂的集合可以同在一个站点。合成集合的名字 `content` 被预留；`contentDir` 生效时再手写 `collections.content` 是构建错误。

合成的集合就是普通集合：插件和查询按名字引用它（`search({ collections: ["content"] })`），生成的类型是 `Record<string, unknown>`。想要 frontmatter 校验时，自己接管这个名字——对同一目录声明 `collections.content` 并加上 schema。URL、id、模块路径全部不变，只是 frontmatter 从此经过 zod。这就是从零配置到带类型集合的完整路径。

## `base`

```ts
base: "/docs/",
```

把整个站点部署在子路径下——GitHub Pages 项目站（`user.github.io/repo/`）、内网挂载、共享主机。它是构建期的 pathname，归一化为首尾都带 `/`（`"docs"` 和 `"/docs"` 都表示 `/docs/`）；完整 URL、查询串和 hash 会在启动时报错拒绝。

设置了 `base` 后，站点发出的所有内部 URL 都在构建期改写：导航与侧边栏链接、prev/next、语言切换、head 条目与主题 `css` 文件、图片管线产物、Markdown 站内链接、搜索结果，以及 sitemap/RSS/robots 的绝对 URL（`site` 保持纯 origin 不变）。产物保持挂载根形态——`dist/server/public/` 直接映射到子路径——dev 服务器和 `markopress preview` 也在同一前缀下服务，每条命令的行为都和部署一致。改 `base` 即全量重建（它随配置指纹一起生效）。

边界：Markdown 里裸 HTML 不改写（站内链接请用 Markdown 语法——与标题/锚点的规则一致）；head 条目只改写 `href`/`src` 属性（`og:url` 这类绝对语义的 `content` 保持原样）；CDN 资产前缀不在本选项范围——head 直链的文件不经过 bundler。

## `collections`

一个集合把一个 loader 和一个 zod schema 配在一起。schema 校验 frontmatter，它推断出的类型会写进生成的集合类型（`.markopress/content.d.ts`）。

```ts
collections: {
  docs: defineCollection({
    loader: glob({ pattern: "**/*.md", base: "./content" }),
    schema: z.object({
      title: z.string(),
      description: z.string().optional(),
      date: z.coerce.date().optional(),
      order: z.number().optional(),
    }),
  }),
  // 只有数据、没有页面：无路由，无侧边栏条目，不进订阅源
  authors: defineCollection({
    loader: glob({ pattern: "**/*.md", base: "./data/authors" }),
    route: false,
    schema: z.object({ name: z.string(), avatar: z.string().optional() }),
  }),
}
```

- `loader`——文件用 `glob`，Strapi 实例用 `strapi`，或者用你自己的。见[内容 loader](/zh/guide/loaders)。
- `schema`——可选；没有它，frontmatter 不经校验直接通过。
- `route`——`{ prefix: "guide" }` 让集合挂在某个 URL 前缀下，文件位置与 URL 互不影响；`false` 表示这个集合没有自己的页面。

集合名会用在 `theme.options.sidebar.collections`、插件选项以及 `virtual:mp/collection/<name>` 模块里。

## `lang`

```ts
lang: "zh-CN", // 或 "en"、"pt-BR"……
```

给每个页面设置 `<html lang>`。任何 [BCP 47](https://en.wikipedia.org/wiki/IETF_language_tag) 标签都可以；markopress 只是把它交给浏览器。不设置时不输出该属性——浏览器只能去猜，这会影响读屏软件、连字和翻译提示——所以公开站点请务必设置。多语言站点上此选项被忽略：每个页面的 `lang` 是它所属语言的代码。

## `i18n`

```ts
i18n: {
  defaultLocale: "en",
  locales: ["en", { code: "zh", label: "简体中文" }],
}
```

给站点添加语言。默认语言保持原有 URL；其他每种语言位于 `/<code>/` 之下，并读取 `content/<code>/`。细节见[多语言](/zh/guide/i18n)。

## `theme`

```ts
theme: {
  name: "docs", // 或 "blog"、npm 包名，或 "./local-theme"
  options: {
    site: "我的站点",
    titleTemplate: "%s · 我的站点",
    sidebar: { collections: ["docs"], sortBy: "alpha" },
    style: "vitepress",
    css: "./public/overrides.css",
  },
}
```

省略 `theme` 即使用默认选项的 `docs` 主题。所有选项见[主题](/zh/guide/themes)。

## `markdown`

```ts
// 任何 unified 插件都可以；用 [plugin, options] 元组传选项
import myRemarkPlugin from "some-remark-plugin";
import myOtherPlugin from "another-remark-plugin";
import myRehypePlugin from "some-rehype-plugin";

markdown: {
  remarkPlugins: [myRemarkPlugin, [myOtherPlugin, { strict: true }]],
  rehypePlugins: [myRehypePlugin],
  // shiki 内置主题中的任意一对
  shiki: { themes: { light: "github-light", dark: "github-dark" } },
}
```

- `remarkPlugins` / `rehypePlugins`——[unified](https://unifiedjs.com) 插件列表。它们在内置步骤（GFM、容器）之后、标题收集之前运行，看到的是完整解析后的文档。
- `shiki`——`{ light, dark }` 从 [shiki 内置主题](https://shiki.style/themes)中选两个高亮主题。设 `shiki: false` 可在 `rehypePlugins` 里自带高亮器。

## `images`

```ts
images: {
  domains: ["cdn.example.com"],
  remotePatterns: [{ protocol: "https", hostname: "*.example.org" }],
  markdown: true, // 或 { quality: 75, layout: "responsive", … }
  formats: ["avif", "webp"],
}
```

- `domains` / `remotePatterns`——markopress 可以从中下载图片的远程主机。其余的一律保留为普通 URL。
- `markdown`——把独占一行的 `![]()` 图片变成优化后的图片。`true` 使用默认值；传对象则设置全站默认值，如宽度、质量、占位图等。
- `formats`——`["webp"]`（默认）输出 `<img srcset>`；加上 `"avif"` 则输出 `<picture>`。

见[图片](/zh/guide/images)。

## `head`

```ts
head: [
  { tag: "meta", attrs: { name: "generator", content: "markopress" } },
  { tag: "link", attrs: { rel: "icon", href: "/favicon.svg" } },
  { tag: "script", attrs: { src: "https://example.com/analytics.js", defer: true } },
  { tag: "style", content: "/* 全站微调 */" },
]
```

每个条目都渲染进每个页面的 `<head>`，位于主题自身的标签之后。`content` 原样输出。用它放统计、字体、站点验证 meta 和全站 SEO 标签。页面标题和描述则来自 frontmatter——见 [SEO、head 与订阅源](/zh/guide/seo)。

## `plugins`

```ts
import { rss, search, sitemap } from "markopress";

plugins: [
  sitemap({ site: "https://example.com" }),
  rss({ site: "https://example.com", title: "我的站点" }),
  search({ collections: ["docs"], lang: "zh" }),
]
```

markopress 自带三个插件，列出来即启用。选项见[插件](/zh/guide/plugins)。

## `dev`

```ts
dev: {
  proxy: {
    "/api": { target: "https://cms.example.com", changeOrigin: true },
  },
}
```

把开发服务器上某个路径前缀下的请求转发到另一台服务器，于是抓取 `/api/...` 的页面在本地无需 CORS 就能工作。结构与 Vite 的 `server.proxy` 相同。对构建没有影响。

## `ssg`

```ts
ssg: {
  urls: ({ collections }) => collections.releases.map((release) => `/releases/v${release.data.version}`),
}
```

构建时额外渲染的 URL。构建会顺着内部链接走，这覆盖了所有常规页面；带参数的路由（`/releases/$version`）没有固定链接可跟，所以要把它的 URL 列在这里。可以传数组，或者一个函数——函数收到路由表和所有集合的快照。

## 环境变量

| 变量 | 作用 |
|---|---|
| `PORT` | `markopress dev`（默认 `3000`）和 `markopress preview`（默认 `3001`）的端口 |
| `MP_CONTENT_CONFIG` | 加载另一份配置文件，例如 `.markopress/staging.config.ts`。适合测试夹具或替代构建 |

## 不要把密钥写进文件

配置是代码，通常最终会进入 git。当 markopress 在配置文件里发现 `token`、`secret`、`password` 或 `apiKey` 后面跟着字符串字面量时，会拒绝启动。这类值请从环境变量读取：

```ts
import { defineCollection, strapi } from "markopress";

collections: {
  articles: defineCollection({
    loader: strapi({
      url: process.env.CMS_URL!,
      token: process.env.CMS_TOKEN,
      contentType: "articles",
    }),
    schema: z.object({ title: z.string() }),
  }),
}
```
