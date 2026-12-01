---
title: 简介
order: 0
description: markopress 是一个基于 Marko 6、以 Markdown 为内容模型的内容框架——Markdown 文件即页面，集合带类型校验，dev、build、preview 各一条命令。
---

markopress 把一个放 Markdown 的文件夹变成静态站点。每个 `.md` 文件是一条路由；侧边栏、上一篇/下一篇、目录、搜索索引、RSS 和 sitemap 全部从同一批文件推导出来。页面在构建期用 [Marko 6](https://markojs.com) 渲染成 HTML，读者拿到的是真实的标记，只有真正需要交互的组件才会向浏览器下发代码。

## 你能得到什么

- **Markdown 即内容模型**——GitHub 风格 Markdown、亮/暗双主题的语法高亮、`:::tip` 容器、标题锚点和右侧目录。需要更多时可以接入 remark 和 rehype 插件。
- **带类型的集合**——每条内容都按 zod schema 校验。frontmatter 里写错一个字段，构建会失败并指出是哪个文件。
- **正文里直接写组件**——写一个 Marko 组件，在 Markdown 里直接使用。它在服务端渲染、在浏览器中恢复，没有水合样板代码。
- **图片管线**——`<mp-image>` 为本地图片和你授权的远程图片生成响应式的 AVIF/WebP 变体、占位图和 `srcset`。
- **那些通常要花一个下午的部分**——RSS、sitemap 和 `robots.txt`，支持中文的本地全文搜索，暗色模式，`<head>` 条目，`<html lang>`，404 页面。
- **多语言站点**——一次构建产出所有语言，每种语言有自己的 URL、侧边栏和搜索条目。
- **两个内置主题，或者用你自己的**——包内自带 `docs` 和 `blog` 主题；外部主题只是一个提供两个标签的包。

## 三步搭一个站点

```sh
mkdir my-site && cd my-site && pnpm init && pnpm add markopress zod
mkdir -p content .markopress
```

创建 `.markopress/config.ts`：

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

在 `package.json` 里加上 `"type": "module"` 和一个 `dev` 脚本，在配置旁边放一个 `content/index.md`，然后：

```sh
pnpm dev      # http://localhost:3000，每次编辑自动刷新
pnpm build    # 静态站点输出到 dist/server/public/
```

[快速上手](/zh/getting-started)完整走一遍搭建过程，包括构建以及哪些内容要放进 `.gitignore`。

## 浏览文档

- [快速上手](/zh/getting-started)——安装、第一页、开发、构建
- [配置](/zh/guide/configuration)——`.markopress/config.ts` 的每个选项
- [Markdown](/zh/guide/markdown) · [组件](/zh/guide/components) · [图片](/zh/guide/images)——写内容
- [自定义页面](/zh/guide/custom-pages) · [主题](/zh/guide/themes) · [多语言](/zh/guide/i18n)——呈现方式
- [SEO、head 与订阅源](/zh/guide/seo) · [插件](/zh/guide/plugins) · [内容 loader](/zh/guide/loaders) · [部署](/zh/guide/deploying)

## 关于项目

markopress 采用 [MIT 许可](https://github.com/Priestch/markopress/blob/main/LICENSE)，在 [github.com/Priestch/markopress](https://github.com/Priestch/markopress) 公开开发。本网站就是用 markopress 构建的；它的内容就是仓库里的 `packages/site/content` 目录。
