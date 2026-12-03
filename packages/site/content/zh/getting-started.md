---
title: 快速上手
order: 1
description: 创建一个 markopress 项目，写下最初的几页，运行开发服务器、生产构建和预览。
---

本页从一个空目录开始搭出一个能运行的站点，大约需要两分钟。

## 环境要求

- **Node.js 22.18 或更高版本。** 引擎和你的配置都运行在 Node 内置的 TypeScript 支持之上，不需要先编译任何东西。
- **pnpm**、npm 或其他任何包管理器。下面的命令使用 pnpm。

## 1. 创建项目

```sh
mkdir my-site && cd my-site
pnpm init
pnpm add markopress
mkdir -p content .markopress
```

没有脚手架 CLI。一个 markopress 项目就是一个 `package.json`、一个配置文件和你的内容。

## 2. 设置 package.json

配置文件是一个 ES 模块，所以项目必须是 ESM。加上 `"type": "module"` 和三个命令：

```json
{
  "type": "module",
  "scripts": {
    "dev": "markopress dev",
    "build": "markopress build",
    "preview": "markopress preview"
  }
}
```

在 monorepo 里，把这些放进持有站点的那个包。

## 3. 添加站点配置

创建 `.markopress/config.ts`。它是 markopress 读取的唯一配置文件：

```ts
import { defineMarkoPressConfig } from "markopress";

export default defineMarkoPressConfig({});
```

这就是一份完整的配置。不声明 `collections` 时，`content/` 下的每个 `.md` 文件都会成为页面，属于一个隐式的、名为 `content` 的集合；站名和主题（内置 `docs`）同样有默认值。想把 Markdown 放在别处，指过去即可：

```ts
import { defineMarkoPressConfig } from "markopress";

export default defineMarkoPressConfig({ contentDir: "./posts" });
```

其余的一切——主题、图片、插件、语言——都有合理的默认值，可以以后再加。完整列表见[配置](/zh/guide/configuration)。

超出默认形态的时候——想要 frontmatter 校验、内容来自 CMS 或结构化数据——就自己声明[collections](/zh/guide/configuration#collections)，`pnpm add zod` 随那一步到来。对同一目录手写声明名为 `content` 的集合即可接管隐式集合，URL 一个都不变——从零配置走到带类型的 frontmatter，这条路上什么都不会丢。

## 4. 写页面

创建 `content/index.md`，它就是首页：

```md
---
title: 你好，markopress
---

欢迎来到你的新站点。
```

随意添加更多文件。文件路径**就是** URL：

| 文件 | URL |
|---|---|
| `content/index.md` | `/` |
| `content/about.md` | `/about` |
| `content/guide/index.md` | `/guide` |
| `content/guide/install.md` | `/guide/install` |
| `content/404.md` | 未找到页面 |

文件夹成为侧边栏里的分组，`index.md` 文件成为分组落地页。规则见 [Markdown](/zh/guide/markdown)。

## 5. 运行开发服务器

```sh
pnpm dev
```

打开 http://localhost:3000——用 `PORT` 可以换端口。你会看到内置的 `docs` 主题：顶栏、由你的文件生成的侧边栏、右侧目录和暗色模式切换。

服务器运行期间：

- 保存 Markdown 文件会带着新内容刷新页面。只有这一条内容会被重新处理。
- 添加或删除文件会添加或删除路由，不需要重启。
- 编辑 `.markopress/config.ts` 会重建整个站点。

## 6. 构建与预览

```sh
pnpm build
pnpm preview
```

`markopress build` 把每个页面渲染成静态 HTML，并把一个自包含的目录写入 `dist/server/public/`：页面、资源、优化后的图片，以及插件的产物，例如 `sitemap.xml` 和 `rss.xml`。`markopress preview` 在 http://localhost:3001 提供这个目录。

`dist/` 和 `.markopress/` 的生成部分是构建产物。忽略它们，但保留属于你的文件：

```gitignore
dist/
.markopress/*
!.markopress/config.ts
!.markopress/components/
```

## 项目结构

```
my-site/
├─ content/               Markdown 页面（一个集合）
├─ pages/                 可选：非 Markdown 内容的 .marko 页面
├─ public/                可选：原样提供的静态文件
├─ .markopress/
│  ├─ config.ts           站点配置（属于你）
│  ├─ components/         可选：可在 Markdown 中使用的 Marko 组件（属于你）
│  └─ …                   dev/build 时生成：路由、内容 store、类型
└─ dist/server/public/    构建产物
```

## 下一步

- [配置](/zh/guide/configuration)——每个选项及其默认值
- [Markdown](/zh/guide/markdown)、[组件](/zh/guide/components)、[图片](/zh/guide/images)——写内容
- [主题](/zh/guide/themes)与[自定义页面](/zh/guide/custom-pages)——站点长什么样
- [部署](/zh/guide/deploying)——`dist/server/public/` 放到哪里
