// markopress 官网（同时是 dogfood 站点）——唯一用户配置文件，形态同任何 markopress 站点
// （用户文档：content/guide/configuration.md，改这里的选项请同步那页）：
//   collections —— 内容层（loader + zod schema，契约 packages/engine/CONTRACT.md）
//   i18n —— 构建期多语言（docs/i18n-design.md）：默认语言 en 读 content/ 根，zh 读 content/zh/
//   theme / markdown / images / plugins —— 管线（类型参考 = packages/engine/src/plugins.ts MarkoPressConfig）
// 改本文件 → dev watcher 全量重建（resetSynced）。同目录另两份覆盖配置（MP_CONTENT_CONFIG 切换）：
//   perf.config.ts（pnpm dev:perf，docs + 5000 页夹具）、blog.config.ts（内置 blog 主题的验证载体）。
import { defineCollection, defineMarkoPressConfig, glob, rss, search, sitemap } from "markopress";
import { z } from "zod";

export default defineMarkoPressConfig({
  i18n: {
    defaultLocale: "en",
    locales: [{ code: "en", label: "English" }, { code: "zh", label: "简体中文" }],
  },
  collections: {
    docs: defineCollection({
      loader: glob({ pattern: "**/*.md", base: "./content" }),
      // date/description 可选：rss 按 dateField（默认 "date"）排序，description 只取 frontmatter；
      // order 可选：侧边栏显式排序键（src/sidebar.ts 排序链首位）。schema 变更 → config digest 变 →
      // store 全量重建（自愈）
      schema: z.object({
        title: z.string(),
        date: z.coerce.date().optional(),
        description: z.string().optional(),
        order: z.number().optional(),
      }),
    }),
  },

  // 主题（内置 "docs" | "blog"；外部主题 = npm 包名或 "./本地路径"，契约 packages/engine/AGENTS-themes.md）。
  // lang 不需要：声明 i18n 后每页 lang = 该语言的 code
  theme: {
    name: "docs",
    options: {
      site: "markopress",
      // 页 <title> 模板（build 后补写；dev 期显示站名）
      titleTemplate: "%s · markopress",
      // 风格预设（纯样式）：default | vitepress | starlight | nextra | docusaurus
      style: "docusaurus",
      // 站点自有样式（public/ 下，head link 直链）：首页落地页 hero/特性卡
      css: "public/landing.css",
      sidebar: { collections: ["docs"] },
    },
  },
  // 图片管线 v2（docs/images-v2-design.md）：md ![]() 接管（opt-in）+ AVIF。
  // 不列名远程域——官网构建保持离线可复现（远程图在 build 期失败会硬退）。
  images: {
    markdown: true,
    formats: ["avif", "webp"],
  },
  // markdown 管线：shiki 默认开；remarkPlugins/rehypePlugins 直通 unified。
  markdown: {
    shiki: { themes: { light: "github-light", dark: "github-dark" } },
  },
  // 站点源站 = GitHub Pages 用户站（priestch.github.io）。sitemap / rss 要绝对 URL，
  // 换正式自定义域名时改这两处即可（ deploying 指南：无子路径 base，只能域根）。
  plugins: [
    sitemap({ site: "https://priestch.github.io" }),
    rss({
      site: "https://priestch.github.io",
      title: "markopress",
      description: "markopress documentation",
    }),
    // 本地全文搜索（MiniSearch）：dev/build 都可搜（store 常驻服务端）。
    // 不传 collections = 索引全部集合：dogfood 走默认路径（显式 collections 曾把「带路由的
    // data-only 集合让索引整轮失败」挡在 dogfood 之外，下游反馈 C1）。大集合站点才需要排除。
    // lang = <mp-search> UI 文案选词典：双语站单索引（R1），UI 用英文词典（缺省 zh）。
    // 换搜索方案 = 换实现 <mp-search> 槽位的另一个插件包（plugin-design.md §5.3）。
    search({ lang: "en" }),
  ],
});
