// spike：blog（~/Enter/blog，旧 markopress 0.0.24）内容直连新栈——内置 blog 主题的验证载体。
// posts 集合 base 指向 blog 仓库的 content/（glob loader 的 base 按 cwd 解析——
// 经 pnpm --filter 运行时 cwd = packages/site，与配置文件所在目录无关）。
// 旧站 layout 值（blog/blog-listing/root/projects）不映射——缺省 "post" 兜底，
// 真迁移时 sed 成新规范值（post/home/list/page）一次。
import { defineCollection, glob } from "markopress";
import { z } from "zod";
import { defineMarkoPressConfig, rss, search, sitemap } from "markopress";

export default defineMarkoPressConfig({
  collections: {
    posts: defineCollection({
      loader: glob({ pattern: "**/*.md", base: "../../../blog/content" }),
      schema: z.object({
        title: z.string(),
        date: z.coerce.date().optional(),
        description: z.string().optional(),
        layout: z.string().optional(),
      }),
    }),
  },
  theme: {
    name: "blog",
    options: {
      site: "Priestch's Blog",
      titleTemplate: "%s · Priestch's Blog",
      nav: [
        { href: "/", label: "Home" },
        { href: "/blogs", label: "Blogs" },
        { href: "/excerpts", label: "Excerpts" },
      ],
      sidebar: { collections: ["posts"], sortBy: "date" },
    },
  },
  // 单语言站的 <html lang>（blog 正文是英文；声明 i18n 的站不需要——每页 lang = locale code）
  lang: "en",
  markdown: {
    shiki: { themes: { light: "github-light", dark: "github-dark" } },
  },
  plugins: [
    rss({
      // TODO(迁移): 换成 blog 的真实域名（老 netlify.toml 零配置，默认子域未查到）
      site: "https://blog.example.com",
      title: "Priestch's Blog",
      description: "Notes on web development, tooling, and software engineering.",
    }),
    search({ collections: ["posts"] }),
  ],
});
