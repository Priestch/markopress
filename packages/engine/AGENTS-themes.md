# 主题系统（内置 + 外部契约）

2026-11-20 v0.1.0 形态定案：**主题内置化**——docs/blog 随 markopress 单包分发
（原三个 theme 包并入 engine；与 2026-10-29 rss/sitemap/search 并入同款判断：
换件单元不值得单独成包）。发布面 = 单包 `markopress`。本文合并原三个主题包的
AGENTS 契约并按新形态更新。

## 目录与发现机制

- `engine/tags/` —— 引擎级 taglib（marko.json `tags-dir: ./tags`）：
  mp-image / mp-image-html / mp-search / **mp-content-styles** / **mp-head-entries**。
  内置主题位于 engine 包内（就近 root = markopress），这里的 taglib 直接可用；
  `.markopress/` 生成物与用户组件就近 root = app 包，由 app 的 markopress 依赖探测
  命中。外部主题包**不继承 app 依赖**：其模板要用 mp-* tag，必须在主题包自己的
  dependencies / peerDependencies / devDependencies 中声明 markopress（以及
  `@marko/runtime-tags`），或在模板里按相对路径显式 import。
- `engine/themes/{docs,blog}/tags/` —— 主题槽位实现，**不进** marko.json
  tags-dir：docs/blog 的 mp-layout/mp-page 同名互斥，全局发现会撞名（theme-blog
  曾顶包 theme-docs）。绑定手段 = 生成物相对路径**显式 import**（gen-routes 的
  pageTemplate/layoutTemplate/notFoundTemplate）；主题内部跨文件引用同样显式
  import（docs 的 mp-layout → `./mp-sidebar.marko`）。同目录递归（mp-sidebar
  自引用）走模板自身 tag 名，无需处理。

## config 形态（纯对象，v0.1.0 定案）

```ts
theme: { name: "docs" | "blog" | "<npm 包名>" | "./本地路径", options?: ThemeOptions }
```

- 省略 `theme` = docs（零配置路径）
- `options` 类型联动：`name` 内置字面量收敛（IDE 补全）；字段面是 engine 中介
  的共享面（sidebar.sortBy 连 blog 的 prev/next 都喂）——不按主题分裂类型
- **css 注入口**：`options.css: 路径 | 路径数组`（**必须位于站点 public/ 下**，
  装配期校验）→ head 注入 `<link>` 指原文件（dev sirv 链 / build adapter 拷贝
  静态服务）——改文件即生效，无快照。为什么不走 bundler（实测否决）：.marko
  模板内未引用的 side-effect import 被 Marko 编译器丢弃；浏览器 entry 的 css
  chunk 不进 SSR html 的 <link> 集。稳定覆盖抬特异性（如 `html` 前缀）
- 解析（content.ts resolveTheme）：内置 → `ENGINE_PACKAGE_ROOT/themes/<name>`；
  `./x` → 相对站点根（须含 package.json）；其余 → 从 app 上下文 require.resolve

## 槽位契约（生成器写死 tag 名，主题提供实现）

- `mp-layout` 站点骨架：input `{ site, tree, style, nav, head, content, search? }`。单语言站
  配了 `config.lang` 时另有 `lang?`——生成布局**静态**写 `lang=site.lang`，值来自 site.json
  的 `lang` 键（未配置不出键 ⇒ 属性不输出，产物逐字节不变）
- **i18n 站点另传三个可选输入**（单语言站点不传——不传时的标记必须逐字节不变，
  dogfood 产物有逐字节比对；docs/i18n-design.md §4.5）：
  - `lang?` → `<html lang=input.lang>`（i18n 下 = 当前语言的 code）：未知时**不输出属性**
    （别写 `?? "en"`——会给没配 `lang` 的站点猜出语言；中文单语言站应显式配 `lang: "zh-CN"`）；
  - `home?` = 当前语言的着陆 URL（顶栏 logo 链接；缺省 `/`）；
  - `languages?` = `[{ code, label, current, href }]`（生成的布局渲染期算好的切换器
    数据）：docs 主题据此渲染切换器，blog 主题暂未实现。
  i18n 下 `site` / `tree` 是**当前语言**的数据——语言由生成的布局从
  `$global.url.pathname` 选，主题不自己算。
- **简洁模式的 `>` 有歧义**：`<if=input.languages && input.languages.length > 1>`
  编译失败（` > ` 被当成标签结束），必须写 `<if=(…)>`。任何含 `>` 的属性表达式同理。
- `mp-page` 页面骨架：input `{ page: { data, segments, headings }, nav: { prev, next }, flat }`
  （page = 虚拟模块导出；nav = page-nav.js 从 sidebar flat 序算的邻居）
- `SidebarNode = { type: "page", title, href, date?, description? } | { type: "group", title, href?, children }`
- 功能槽位（mp-search 等）可选：插件声明 `slots: ["mp-search"]`（mp-* 保留
  命名空间，撞名 fail fast）→ 生成器 `<@search><mp-search/></@search>` 属性体
  注入 → 主题 `<if=input.search><${input.search}/></if>`（**位置归主题，实现
  归插件**）。gating 必须在生成器——Marko 对未知 tag 是硬错误。
- 主题**不得自 import** site.json：跨包解析 app 文件是 taglib 探测
  同款坑，生成器传参是唯一干净通道。

## 内置 docs 主题（themes/docs）

- 风格预设 `options.style`：default / vitepress / starlight / nextra /
  docusaurus —— 纯 CSS 变量层（只覆盖 --mp-accent/bg/bg-soft/fg/fg-muted/
  border/radius + 少量组件规则；色值出处见 mp-layout 预设块注释）。经
  site.json → `<html data-style>` 驱动。加新预设三步：ThemeStyle 联合类型
  加名 → mp-layout 加亮/暗两个 token 块（**暗块必须紧跟亮块**——同特异性全靠
  顺序）→ 组件级差异加在预设区尾部。
- mp-sidebar 渲染侧边栏树，active 态由页尾脚本按 location.pathname 标注。
- 语言切换器（i18n）：顶栏搜索槽位之后，`input.languages` 存在且多于一种语言才渲染。
  当前语言 = `.mp-site` 文本（`aria-current`），其余 = `.mp-icon-button` 链接（显示大写
  code，`title`/`aria-label` = label，带 `hreflang`）；零新增 CSS、零 JS。

## 内置 blog 主题（themes/blog）

- 无侧边栏顶栏（nav 走顶栏链接）+ 文章流；tree/style 接收但忽略。
- i18n：只接 `lang` / `home`（`<html lang>` + logo 链接），切换器未实现。
- mp-page 按 frontmatter `layout` 分流：`post`（缺省，日期头 + 较早/较新）/
  `home`（hero + 前 8 篇带日期的文章）/ `list`（全部带日期的文章）/ `page`（纯文档式）。
- **顺序前提**：home / list 的文章序与 post 的 prev/next 都来自 flat 序——只有
  `options.sidebar.sortBy: "date"` 时才是日期倒序（「较早/较新」才成立）；缺省 `alpha`
  下是标题字母序。主题自己不排序（排序属共享层 `src/sidebar.ts`）。
- 推荐配置：`options.sidebar.sortBy: "date"`；推荐 schema：title（必填）/ date / description / layout。

## 机械内容样式（engine/tags/mp-content-styles）

- 归属划分：**机械**（.mp-image 几何 / .mp-container 家族 + 语义色板 / shiki
  双主题切换）归本 tag；**排版立场**（.mp-doc 字体/间距/标题层级/链接）归各主题。
- 纪律：除 .mp-container 语义色板外零自带色值——只吃 --mp-* 令牌；暗色规则
  的选择器特异性（html[data-theme]）必须压过主题亮色规则，与加载顺序无关。
- `<mp-head-entries/>` 是**裸 HTML 构造**，不走 Marko 编译——内联 script 必须
  字面进首帧（走编译会进 bundle 延迟执行）。
- markopack 把主题 CSS 注在 head 末尾：站点自定义 CSS（public/ + head link
  或 options.css）需抬特异性才能稳定覆盖。

## CSS 变量契约（tokens 即契约，v0.1.0 定案）

- 机械样式只以 `<mp-content-styles/>` tag 的形式存在（没有可 import 的 CSS 模块）。
  **taglib 发现不跨包**：@marko/compiler 按模板就近 package.json 的 deps / peerDeps /
  devDeps 逐个加载 `<name>/marko.json`（package layer）——内置主题与 markopress 同包，
  所以直接可用；外部主题包要用 `<mp-content-styles/>` / `<mp-head-entries>` 就把
  `markopress` 列为 dependencies（与站点同版本），否则按下面的契约自行实现等价样式。
  令牌单一事实源 = 各主题 mp-layout 的 `:root` 声明块。
- 令牌面：`--mp-bg / --mp-bg-soft / --mp-fg / --mp-fg-muted / --mp-border /
  --mp-accent / --mp-radius / --mp-content-w / --mp-sidebar-w / --mp-toc-w`。
- 暗色：`html[data-theme="dark"]` 同 token 重声明；切换键 localStorage
  `markopress-theme`；**属性选择器而非 prefers-color-scheme**（后者不跟手动切换）。
- 无法变量化的结构行为写成"必须实现的类行为"：.mp-container 家族几何、
  .mp-image 响应式几何、shiki 双主题的 html[data-theme] 映射模式。
- 用户微调 = options.css + 令牌覆盖，无需写主题。

## 外部主题契约（v0.1.0 起公开）

- 目录形态：`package.json` + `marko.json`（`tags-dir` 缺省 "tags"）+
  `tags/mp-layout.marko` + `tags/mp-page.marko`（缺槽位 = 装配期硬错误）。
- **不得给 package.json 加 `exports`**——装配层要从 app 上下文解析
  `<name>/package.json` 子路径做槽位校验。
- `@marko/runtime-tags` 必须 **dependencies** 且与所用 markopress 的编译版本
  pin 对齐（两份 runtime-tags = hydration 炸；engine 侧 pin 6.4.16）。
- 无框架依赖：纯 Marko 组件 + CSS；主题状态不进 Marko state（data-* + 手写
  脚本，resume 安全）。
- 渲染义务：mp-layout 在 `<head>` 内输出 `input.head` 条目（依赖 markopress 时直接
  `<mp-head-entries entries=input.head/>`，否则自己拼）；mp-page 输出机械内容样式
  （依赖 markopress 时 `<mp-content-styles/>`，否则自带等价 CSS）。
- 本地路径主题（`theme: { name: "./my-theme" }`）同形态，相对站点根解析。

## 验收

- docs 站：`pnpm build`（Rspack 主链路）+ `pnpm dev` 手测（暗色三态、侧边栏、搜索）
- blog spike：在 `packages/site` 下 `MP_CONTENT_CONFIG=.markopress/blog.config.ts pnpm dev`
  （内容直连本机 `../blog` 仓库，没有该仓库则跳过）
- 双主题回归点：容器四色、图片几何、shiki 亮暗切换
