---
title: 内容 loader
order: 10
description: 集合的内容从哪里来——用于本地文件的内置 glob loader、用于 Strapi 实例的 strapi loader、entry id 如何变成 URL，以及如何为任何其他数据源编写 loader。
---

一个集合等于一个 loader 加一个 schema。loader 决定内容从哪里来、每条内容的 `id` 是什么；schema 校验它们的数据。markopress 自带两个 loader。

## `glob`

从目录中读取文件。本文档的每个集合都在用它：

```ts
import { defineCollection, glob } from "markopress";

docs: defineCollection({
  loader: glob({ pattern: "**/*.md", base: "./content" }),
  schema: z.object({ title: z.string() }),
}),
```

| 选项 | 默认值 | 含义 |
|---|---|---|
| `pattern` | — | **必填。** 相对 `base` 的一个或多个 glob；以 `!` 开头的模式排除文件 |
| `base` | `"."` | 模式相对哪个目录解析。相对路径从项目根目录解析 |
| `root` | `base` | 内容的 `filePath` 相对哪个目录存储 |
| `generateId` | 见下文 | 计算一条内容的 `id` |

模式不能以 `../` 或 `/` 开头——请把 `base` 设为上级目录。开发期间该目录受到监听：编辑、新增或删除文件都会即时生效，无需重启。

Markdown 是唯一内置解析器的文件类型。匹配到的其他扩展名的文件会被跳过并给出警告；读取 JSON 或 YAML 数据文件需要为该扩展名提供 `entryTypes` 条目，插件可以做到（[钩子](/zh/guide/plugins)）。

### Entry id

Markdown 文件的 `id` 由它在 `base` 下的路径得到：去掉扩展名，路径的每一段做 slug 化——转小写，空白和特殊字符折叠为 `-`，任何文字的字母和数字都保留。`content/guide/Getting Started.md` 的 id 是 `guide/getting-started`。最后一段为 `index` 时代表文件夹本身：`guide/index.md` 的 id 是 `guide/index`，URL 是 `/guide`。

页面的 URL 就是它的 id 前面加一个斜杠。由此有两件事：

- 文件名里的点会保留在 id 里，而 URL 把每个点变成一个斜杠：`api/v1.0.md` 会在 `/api/v1/0` 提供。请改用 `v1-0.md`。
- frontmatter 的 `slug` 会替换整个 id。`content/guide/markdown.md` 写上 `slug: writing` 后 id 是 `writing`，URL 是 `/writing`——文件放在哪里不再重要。

`generateId` 给你完全的控制权。它收到文件相对 `base` 的路径、作为 URL 的 `base`、解析后的 frontmatter（`data`）及其 `slug`：

```ts
loader: glob({
  pattern: "**/*.md",
  base: "./content/releases",
  generateId: ({ data }) => String(data.version),
}),
```

id 在集合内必须唯一。两个文件产生同一个 id 时，后者替换前者，并有一条警告指出两个文件。

### Store

一次同步的结果保存在 `.markopress/store/<collection>.json`。下一次同步时，文件没有变化的内容不会再次解析，所以一次重建的代价是一次目录扫描加上变化了的文件。集合的 schema 或 loader 变化时，store 会被丢弃并重建。

## `strapi`

通过 REST API 从 Strapi 实例读取内容。v4 和 v5 都支持。Markdown 正文来自每条内容的某个字段，frontmatter 也包含在内：

```ts
import { strapi } from "markopress";

changelog: defineCollection({
  loader: strapi({
    url: process.env.STRAPI_URL ?? "",
    token: process.env.STRAPI_TOKEN,
    contentType: "changelog",
    fields: ["version", "type"],
  }),
  schema: z.object({
    title: z.string(),
    publishAt: z.coerce.date().optional(),
    version: z.string().optional(),
    frontmatter: z.record(z.string(), z.unknown()).optional(),
  }),
}),
```

| 选项 | 默认值 | 含义 |
|---|---|---|
| `url` | — | **必填。** 实例的基址 |
| `token` | — | **必填。** Bearer token，从环境变量读取。配置里的字面量 token 会被拒绝 |
| `contentType` | — | **必填。** 内容类型 uid；REST 端点由它推导 |
| `endpoint` | 推导 | 复数不规则的内容类型用的显式端点，例如 `/api/my-news` |
| `populate` | `"*"` | `populate` 查询参数 |
| `pageSize` | `100` | REST 请求的分页大小 |
| `contentPath` | `"content"` | Markdown 文本在内容里的路径 |
| `mediaPath` | `"medias"` | 媒体数组在内容里的路径 |
| `fields` | — | 复制进数据的其他顶层字段 |

路径按摊平后的形状书写，所以同一条路径在两个 Strapi 版本上都可用。嵌在组件里的字段用点来访问，例如 `contentPath: "content.content"`。

一条内容的数据包含来自该内容的 `title`、`publishAt` 和 `medias`，`fields` 列出的字段，以及 Markdown 文本的 frontmatter——放在 `frontmatter` 下，与 REST 字段分开，二者绝不会冲突。id 是 Strapi 的 `documentId`（v4 是数字 id）；slug 先取 frontmatter 的 `slug`，其次取内容的 `version`，最后取 id。网络错误和服务端错误会重试；token 过期之类的客户端错误会让构建停止并给出提示。

没有任何机制监听 Strapi 实例。那里发生的变化要到下一次构建或开发服务器重启之后才会出现。环境中设置 `STRAPI_OFFLINE=1` 时不发起任何请求，store 按现状使用，并给出一条可能过期的警告。

## 编写 loader

任何其他数据源——产品 API、数据库、别的 CMS——都靠编写 loader 接入：一个带 `name` 和 `load` 函数的对象，`load` 把内容写进集合的 store。下面这个从 JSON API 读取公告：

```ts
// .markopress/loaders/announcements.ts
import { defineLoader, type Loader } from "markopress";

interface Announcement {
  slug: string;
  title: string;
  date: string;
  markdown: string;
}

export function announcements(baseUrl: string): Loader {
  return defineLoader({
    name: "announcements",
    async load(ctx) {
      const res = await fetch(`${baseUrl}/announcements`);
      if (!res.ok) throw new Error(`announcements: ${res.status} ${res.url}`);
      const rows = (await res.json()) as Array<Announcement>;
      const seen = new Set<string>();
      for (const row of rows) {
        seen.add(row.slug);
        const digest = ctx.generateDigest(row);
        if (ctx.store.get(row.slug)?.digest === digest) continue;

        const md = ctx.entryTypes.get(".md");
        if (!md) throw new Error("announcements: the .md entry type is missing");
        const info = await md.getEntryInfo({
          contents: row.markdown,
          fileUrl: new URL(`file:///announcements/${row.slug}.md`),
        });

        const data = await ctx.parseData({
          id: row.slug,
          data: { ...info.data, title: row.title, date: row.date },
        });
        ctx.store.set({ id: row.slug, slug: row.slug, data, body: info.body, contentType: "text/markdown", digest });
      }
      for (const id of ctx.store.keys()) {
        if (!seen.has(id)) ctx.store.delete(id);
      }
    },
  });
}
```

```ts
// .markopress/config.ts
import { announcements } from "./loaders/announcements.ts";

announcements: defineCollection({
  loader: announcements(process.env.API_URL ?? ""),
  schema: z.object({ title: z.string(), date: z.coerce.date().optional(), order: z.number().optional() }),
}),
```

这个函数里有三处，让一个 loader 的行为与内置的一致：

- **数据经过 `ctx.parseData`。** 它运行集合的 schema，数据不符时报错并指出该内容的 id。未经验证的数据永远到不了 store。
- **保存 digest。** `ctx.generateDigest(row)` 为一行数据生成指纹。digest 没变的内容会被跳过，所以一次重建只花一次请求。
- **消失的内容被删除。** 一次运行中见到的每个 id 都被收集起来，store 里其余的在最后删除，于是被删掉的行会从站点上消失。

Markdown 正文交给 `.md` entry type，它返回 frontmatter 作为 `data`、去掉 frontmatter 的文本作为 `body`；内容把后者连同 `contentType: "text/markdown"` 一起保存，页面渲染的方式与文件完全相同。

`load` 在每次同步时完整运行。远程数据源没有监听：服务端变化的数据要到下一次构建或开发服务器重启之后才会出现。自己读取文件的 loader 可以通过实现 `watchDirs` 和 `handleFileChange` 支持实时更新——内置的 `glob` loader 就是参考实现。

loader 运行在内容层，不得 import 打包器或 Marko——只能用 Node 内置模块和它自己的依赖。`defineLoader` 和契约类型来自 `"markopress"`。loader 可以放在站点里（如上），也可以发布为包。
