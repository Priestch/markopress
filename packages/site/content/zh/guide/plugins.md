---
title: 插件
order: 9
description: 内置的 sitemap、rss 和 search 插件及其选项，以及如何编写自己的插件——路由、数据模块，以及读取或转换内容的钩子。
---

插件在配置留有余地的地方扩展 markopress：额外的端点、从内容推导出的数据、对页面正文的修改。包内自带三个。

```ts
import { rss, search, sitemap } from "markopress";

plugins: [
  sitemap({ site: "https://example.com" }),
  rss({ site: "https://example.com", title: "我的项目" }),
  search({ lang: "zh" }),
],
```

`plugins` 是可选的；没有任何插件的站点同样可用。

## 内置插件

### `sitemap`

`sitemap({ site })` 提供 `/sitemap.xml` 和 `/robots.txt`。两者都在 [SEO](/zh/guide/seo)中说明。

### `rss`

`rss(options)` 用站点集合的内容提供 `/rss.xml`。

| 选项 | 默认值 | 含义 |
|---|---|---|
| `site` | — | **必填。** 条目链接的绝对源站，例如 `https://example.com` |
| `title` | `site` | 订阅源标题 |
| `description` | 空 | 订阅源描述 |
| `collections` | 全部集合 | 要包含的集合。多语言站点上默认只有默认语言 |
| `limit` | 不限 | 条目数量上限 |
| `dateField` | `"date"` | 用作发布日期的 frontmatter 字段 |

条目按日期排序，最新的在前；没有日期的内容排在最后。条目的描述是它 frontmatter 的 `description`——从不截取正文。没有 URL 的内容（`route: false`）和 404 页面不在其中。

### `search`

`search(options)` 在 docs 主题的顶栏放一个搜索框，并为全站构建全文索引：

| 选项 | 默认值 | 含义 |
|---|---|---|
| `collections` | 全部集合 | 要索引的集合 |
| `titleField` | `"title"` | 用作页面标题的 frontmatter 字段 |
| `fields` | — | 纳入索引的数据字段：集合名 → entry.data 的点路径 |
| `lang` | `"zh"` | 界面文字的语言：`en` 或 `zh` |
| `labels` | — | 在 `lang` 之上替换单条界面文字 |

索引在每次内容同步时构建，并随站点一起发布。查询完全在浏览器中运行；背后没有搜索服务。页面按小节逐段索引，所以一条结果会标明它是在哪个标题下找到的。匹配支持模糊与前缀，中文按字索引，所以查询不需要空格。多语言站点上，这一个索引覆盖所有语言。

没有正文的条目——自定义 loader 喂的 data-only 集合——同样可搜：每条至少产出一条标题文档，`fields` 让结构化数据也可搜。点路径在 `entry.data` 里逐段下钻，途中的数组自动摊平；每个值一条独立文档，heading 携带该值，结果行读作「页面标题 · 值」，链接指向条目页面：

```ts
search({
  collections: ["albums"],
  fields: { albums: ["tracks.name", "year", "publisher"] },
});
```

搜歌名落到专辑页——正是这个形状让这个功能值得做。

`labels` 可以替换单条文字：

```ts
search({
  lang: "zh",
  labels: { button: "查找", placeholder: "输入以查找…" },
}),
```

| 键 | 文字 |
|---|---|
| `button` | 打开搜索的按钮上的文字 |
| `dialog` | 按钮和对话框的无障碍名称 |
| `placeholder` | 输入框占位文字 |
| `loading` | 索引加载期间显示 |
| `unavailable` | 索引尚未生成时显示——开发服务器刚启动的那段时间 |
| `empty` | 查询没有结果时显示；`{query}` 替换为查询内容 |

## 编写插件

插件是一个带 `name` 和它所需钩子的对象。可以写在配置文件里、旁边的模块里，或者发布为 npm 包。下面的插件添加一个端点，报告站点的构建时间：

```ts
// .markopress/plugins/built-at.ts
import type { MarkoPressPlugin } from "markopress";

export function builtAt(): MarkoPressPlugin {
  return {
    name: "built-at",
    staticData: { "built-at": { at: new Date().toISOString() } },
    routes: () => [
      {
        path: "/built-at.txt",
        handlerModule: new URL("./built-at-handler.ts", import.meta.url).pathname,
        verbs: ["GET"],
      },
    ],
  };
}
```

```ts
// .markopress/plugins/built-at-handler.ts
import data from "virtual:mp/plugin/built-at";

export function GET(): Response {
  const { at } = data as { at: string };
  return new Response(`built at ${at}\n`, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
```

```ts
// .markopress/config.ts
import { builtAt } from "./plugins/built-at.ts";

plugins: [builtAt()],
```

`staticData` 在站点启动时写入小型数据模块。每个键成为模块 `virtual:mp/plugin/<key>`，它的值是默认导出，并且文件在任何编译之前就已存在——所以 handler 和 Marko 标签可以放心地 import 它，不必考虑时机。

`routes` 声明端点。每个端点指定一个 handler 模块——打包器能解析的任何东西：站点里的文件（像上面那样给绝对路径）或包的导出——以及它处理的 HTTP 动词。模块为每个动词导出一个函数；函数收到请求并返回一个 `Response`，与 marko-run 中一样。构建时每个端点会被请求一次，响应成为静态文件。`sitemap.xml` 和 `rss.xml` 就是这样产出的，这也是路由不能带参数的原因。

### 钩子

| 钩子 | 运行时机 | 用途 |
|---|---|---|
| `routes(ctx)` | 启动时一次 | 端点：`{ path, handlerModule, verbs }` |
| `staticData` | 启动时一次 | 编译前就已存在的数据模块 |
| `contentSynced(ctx, changed?)` | 每次内容同步之后，在后台 | 从整体内容推导的数据——聚合、索引、订阅源。结果用 `ctx.setData(name, value)` 写入 |
| `routesGenerated(ctx, routes)` | 路由表定稿之后：构建时一次；开发时每次重新生成路由 | 从站点的完整路由清单推导的数据——`sitemap` 插件在这里生成它的 URL 集 |
| `transformBody(body, entry, ctx)` | 渲染某条内容时 | 在解析之前修改它的 Markdown |
| `pageData(entry, ctx)` | 渲染某条内容时 | 额外字段，合并进该内容的 `data` |
| `slots` | 启动时一次 | 插件提供给主题的 `mp-*` 标签名，例如 `["mp-search"]`。Markdown 页面、404 页面和声明了 `mpPage` 的自定义页面都会渲染它们 |
| `entryTypes` | 启动时一次 | 让内容层认识 Markdown 以外的文件类型 |

这些钩子收到同一个上下文：

| `ctx` | 内容 |
|---|---|
| `store` | 内容 store：`values(collection)` 列出一个集合，`get(collection, id)` 取一条内容 |
| `config` | 内容配置，包含所有集合 |
| `render(entry)` | 通过站点的 Markdown 管线把一条内容渲染成 HTML |
| `urlOf(collection, id)` | 某条内容的页面 URL，没有 URL 时为 `null` |
| `setData(name, value)` | 写入数据模块 `virtual:mp/plugin/<name>` |
| `i18n` | 语言设置，多语言站点上才有 |

剩下的钩子，加在同一个插件上：

```ts
async contentSynced(ctx) {
  const pages = ctx.store.values("docs");
  await ctx.setData("stats", { pages: pages.length });
},
transformBody: async (body, entry) =>
  entry.id === "changelog" ? `${body}\n\n_生成于 ${new Date().toISOString()}。_\n` : body,
pageData: async (entry) => ({ source: entry.filePath }),
```

- `setData` 是 `staticData` 的对应物，用于依赖内容的数据。它在同步期间写入，而开发期同步在后台进行——所以这类模块要动态 import（`await import("virtual:mp/plugin/stats")`）或在 handler 里 import，绝不要在首屏就渲染的标签里静态 import。
- `transformBody` 和 `pageData` 对每条内容的每次变化运行一次；结果会缓存到内容再次变化。`transformBody` 收到的 Markdown 已去掉 frontmatter，它的输出就是页面渲染的内容。`ctx.render` **不会**应用它——例如搜索索引看到的是原始 Markdown。
- `routesGenerated` 的第二个参数是定稿的路由表，每个路由一项 `{ path, origin, collection? }`。`origin` 对 Markdown 页面是 `"collection"`，对 `pages/` 里的页面是 `"user"`，对端点是 `"plugin"`；带参数的路由给出的是模式串，例如 `/blog/$slug`。结果与 `contentSynced` 一样用 `ctx.setData` 写入。
- `pageData` 的字段合并到 frontmatter 之上，同名的键会覆盖它。页面和组件通过集合的数据模块读取它们——`virtual:mp/collection/docs` 导出的每条内容的 `data` 已包含这些字段。

`markopress/content` 的 `getCollection` 和 `getEntry` 在上表的每个钩子里都能用：钩子运行在加载配置的那个进程里。它们在页面中会失败，页面在别处运行——页面请使用 `virtual:` 模块（[自定义页面](/zh/guide/custom-pages)）。
