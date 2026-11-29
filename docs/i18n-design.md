# i18n 构建期模式设计

> 状态：设计定稿待评审（2026-11-23，对齐记录见下）。首个消费者 = markopress 官网
> （单站、主语言 en、zh 镜像）；同时回应 `docs/pdflux-pilot-blockers.md` #1 的
> nanodoc 半边（构建期双产物形态在本设计中只是 R3 留门，不是交付物）。
> 运行时切换半边（pdflux 形态）维持既定结论：app 层 fluent-bundle，不上收引擎。

## 0. 目标 / 非目标

**目标**：一个 markopress 站点声明多语言后——

- 每个 URL 只有一种语言（默认语言在根，其余 `/zh` 前缀），SSG 一份产物含全部 locale；
- SEO 正确：`<html lang>` 渲染期即对、hreflang（R2）、sitemap 全量（R2 补 alternates）；
- dev 同一 server 挂全部 locale 路由，编辑任一语言照常 O(1) 热更；
- 语言切换器：同页跨语言互链，缺译回退目标语言首页。

**非目标**（记在这里防止 scope 漂移）：

- 运行时语言切换（navigator.language / 客户端换语言不刷新）——pdflux 半边，app 层；
- CMS loader 的 locale 面（strapi i18n plugin 对接）——R3；
- per-collection locale 声明（某集合单语言、另一集合双语）——R3，站点级先行；
- 翻译管理（抽取/回填工具、缺译 CI 报告）——R3 只做只读清单；
- 官网 landing/marketing 布局——另一条工作线，与 i18n 正交。

## 1. 用户面

### 1.1 配置（`.markopress/config.ts`）

```ts
export default defineMarkoPressConfig({
  i18n: {
    defaultLocale: "en",            // 根路径语言，无前缀
    locales: [
      "en",
      { code: "zh", label: "简体中文", site: "markopress 中文站" }, // site/nav 可选覆盖
    ],
  },
  collections: { docs: defineCollection({ loader: glob({ pattern: "**/*.md", base: "./content" }), schema }) },
  ...
});
```

- 不声明 `i18n` = 现状逐字节不变（零配置路径不受任何影响）。
- `locales` 元素为字符串（label/code 同值）或对象（`code` + 可选 `label` / `site`）。
- code 约束 = `routeIdFor` 的段规则（`[A-Za-z0-9_-]+`，支持 `zh-CN`）；code 同时用作
  `<html lang>` / hreflang 值（BCP-47 形状由用户自负，引擎不校验语义）。

### 1.2 内容目录约定（VitePress 形态）

```
content/guide/getting-started.md     → en → /guide/getting-started
content/zh/guide/getting-started.md  → zh → /zh/guide/getting-started
pages/showcase.marko                 → en → /showcase          （用户页通道）
pages/zh/showcase.marko              → zh → /zh/showcase
pages/zh/index.marko                 → zh → /zh                （locale 着陆页）
```

- 默认语言读 base 根，其余语言读 `base/<locale>/`；**locale 目录内路径形状与默认语言一致**。
- **配对规则：跨语言树同相对路径/id = 互为翻译**（hreflang 与切换器的数据源）。
- 缺译 = 该 locale 的 URL 不存在（404），**不用**默认语言内容顶替渲染（SEO 污染 +
  机器复杂；「默认语言渲染 + noindex」被否，见 §8）。

### 1.3 语言切换器

docs 主题顶栏组件（数据全部来自 site.json，纯 `<a>` 链接零 JS）：当前页在目标语言
有配对 → 链到配对页；无配对 → 链到目标语言根（`/zh` 或 `/`）。当前 locale 高亮。

## 2. 决策记录（含对齐结论）

| # | 决策 | 结论 | 关键理由 |
|---|---|---|---|
| A | locale 维度 | 站点级 `i18n` 配置 + 目录约定，引擎把一个集合声明展开成 N 份 per-locale 集合 | 用户声明一次；per-collection 后置 |
| B | URL 形状 | 默认语言在根、其余 `/<locale>` 前缀 | en 主语言 URL 干净；VitePress/Astro 同款 |
| C | 缺译策略 | URL 不存在 + 切换器回退 | 顶替渲染污染 SEO |
| D | 字符串机制 | 主题自带 `locales/<code>.json` + config 覆盖（R2）；R1 仅 `label`/`site` | 不引 i18n 框架，纯键值 |
| E | 构建形态 | 一次构建全 locale；「挑语言」一律后置 | 官网单域名单产物；见 §7 R3 |
| F | dev 形态 | 同一 dev server 全 locale 路由并挂 | 零新概念；巨站需要时与 E 同旋钮 |
| G | `<html lang>` 机制 | **渲染期从 `$global.url.pathname` 推导**，非 postbuild | 见 §4.5 源码证据 |
| H | locale 进内容的位置 | **集合展开**（docs → docs + docs@zh），非 entry 加 locale 字段 | 复用 store/digest/untouched 全套机械 + route.prefix 通道；见 §8 备选 |

## 3. 配置归一化与失效

- `I18nSettings = { defaultLocale, locales: Array<{ code, label, site? }> }`（plugins.ts
  定义 + `normalizeI18nConfig`，同 images 的既有模式）。
- i18n 声明经 config 文件内容 digest 进配置指纹（content.ts setup 现机制，deltas #9）
  ——改 locales 即 clearAll 全量重建，**零新增失效代码**。
- 校验（装配期 fail fast）：defaultLocale ∈ locales；code 重复；code 过段规则。

## 4. 机制设计

### 4.1 集合展开（content.ts setup，loadConfig 之后、ContentConfig 构造之前）

声明了 i18n 时，对每个集合：

- **默认语言**：`glob({ ...options, pattern: [用户 pattern, ...其余 locale 的 `!<code>/**` 负向] })`，
  base 不变，集合名不变（`docs`）——**默认语言的行为与无 i18n 站完全一致**。
- **其余语言 `<l>`**：`glob({ ...options, base: resolve(用户 base, "<l>") })`，pattern 原样
  （locale 目录内的相对路径 = id，天然与默认语言同形 → 配对免费成立）。集合名
  **`docs@<l>`**，`route.prefix` 组合为 `[<l>, ...用户 prefix].join("/")`（无用户 prefix
  则 `<l>`；经 routeIdFor 段校验，"zh/blog" 合法）。
- glob loader 返回值追加 `options` 字段（内部契约：同包内 engine 读它重建变体；
  `loader.name === "glob"` 识别）。**非 glob loader + i18n ⇒ fail fast**（R1 边界，报
  「i18n 暂只支持 glob 集合，strapi/自定义 loader 见 R3」）。
- locale 目录不存在 ⇒ 跳过该展开 + 一行 info（会话中途新建 locale 目录需重启——
  对齐「会话中途新增组件文件要重启」的既有边界；en 侧 pattern 负向保证这些文件
  也不会被默认集合误收）。
- store / vmeta / vcontent / vcollection 自然按展开名分键（`store/docs@zh.json`、
  `virtual:mp/content/docs@zh/<id>`）；`@` 对文件系统与两路虚拟模块解析均为安全字符。
- SyncedContent 追加 `i18n: I18nSettings` 与 `collectionLocales: Map<展开名, { base, locale }>`
  （gen-routes / 插件消费）。
- **watcher 嵌套**：en 的 watchDirs = `content/`，zh 的 = `content/zh/`（嵌套）。事件
  路由必须取**最深匹配**的 watchDir 归属集合（浅层集合的 loader 对 `zh/**` 相对路径
  过 pattern 负向检查后返回 NOT_HANDLED，双层防线）。实现检查点：rspack-dev 的
  drain 分流逻辑（Vite 路同检）。

### 4.2 用户页 locale 目录（user-pages.ts）

- `scanUserPages`：首段 ∈ 非默认 locale 集合 ⇒ 该页 locale = 首段，routeId 剥掉该段
  再走现有规则（`zh/showcase.marko` → routeId `showcase` → route `/zh/showcase`；
  `zh/index.marko` → `/zh`）。包装文件名 = locale 段照常参与扁平化（`zh.showcase+page.marko`），
  真身 import 不变。撞车校验（taken 表）与差集清理自动跟随。
- `pages/<locale>/404.marko` **不支持**（marko-run 的 NotFound 是根特例；locale 目录内
  404 会变成普通页 `/zh/404`，扫描期 warn 提示）。

### 4.3 gen-routes（路由表 / site.json / 配对表）

- pages 数组增加 `locale`（来自 collectionLocales / 用户页首段）。路由/文件名经既有
  `routeIdFor`/`pageFileFor` 自动出前缀，**生成器主循环零特殊分支**。
- **site.json 形状**（默认语言字段原样保留 = 无 i18n 站形状不变）：

```jsonc
{
  "site": "...", "style": "...", "nav": [], "head": [],
  "tree": [...], "flat": [...],                  // = 默认语言（向后兼容）
  "defaultLocale": "en",
  "locales": { "en": { "lang": "en", "site": "...", "tree": [...], "flat": [...] },
               "zh": { "lang": "zh", "site": "...", "tree": [...], "flat": [...] } },
  "alternates": { "/guide/foo": { "en": "/guide/foo", "zh": "/zh/guide/foo" } }
}
```

- sidebar 集合成员判定按**基名**映射（`sidebar.collections: ["docs"]` 命中 `docs@zh`），
  per-locale 各建树（buildSidebar 每语言一跑，输入 = 该 locale 的 pages）。
- **alternates**：集合侧按 `基名 + entry id` 分组、用户页侧按剥 locale 后的相对路径
  分组 → `route → { locale → route }`（仅双方都存在的 route 进表）。
- page wrapper（per-entry 生成物）gen 期自知 locale：`flat=site.locales["zh"].flat`
  （prev/next 邻居天然限制在同语言内）；虚拟模块 import 用展开名
  `virtual:mp/content/docs@zh/<id>`。
- urls.json = 全部 locale 路由（SSG 爬取清单）。

### 4.4 生成助手 `.markopress/i18n.js`（静态，一次生成，同 page-nav.js 模式）

```js
export function localeOf(pathname)      // "/" 前缀段匹配 locales；无匹配 = defaultLocale
export function pickSite(siteJson, locale) // locales[l]?.site ?? site 兜底
export function switchTargets(siteJson, route) // 切换器数据：配对 or locale 根
```

### 4.5 布局与 `<html lang>`（决策 G 的证据链）

- **源码事实**（@marko/run 0.11.13 `dist/runtime/internal.js` `createContext`）：
  `$global.url`（WHATWG URL）与 `$global.params` 渲染期可用，且
  `serializedGlobals: { params: true, url: true }`（客户端序列化白名单内，client-safe）。
  adapter-static 逐 URL 经 server 渲染 ⇒ SSG 产物里每页的 `$global.url.pathname`
  就是该页自身 URL。
- **marko-run 无 head 通道**（patch-titles.ts 注释，源码核实过：布局融合只传 render
  body）——页面数据上不去布局，但**布局可以在渲染期自己算**：生成的
  `_content/+layout.marko` 保持静态（文件内容不变 = 死锁纪律不破），内联
  `<const/locale = localeOf($global.url.pathname)>` 后把 `lang`/per-locale `tree`/`site`
  传给 `<mp-layout>`。dev（真实请求）与 SSG（逐 URL 渲染）同一条代码路径。
- **mp-layout 契约扩展**（AGENTS-themes.md 同步改）：`<html lang=(input.lang ?? "en")>`
  一个属性 + `tree`/`site` 语义改为「当前语言的数据」。外部主题可忽略 lang（缺省 en）。
- **404 免费跟随**：notFound 包装经 router 渲染，未知 URL `/zh/xxx` 的 `$global.url`
  含 `/zh` 前缀 ⇒ 404 页自动出 zh 侧边栏与 lang（404 正文仍只有默认语言一份，§6 边界）。
- hreflang `<link rel="alternate">`（R2）：布局渲染期查 `alternates[$global.url.pathname]`
  即可，同机制零新通道；`x-default` = 默认语言。og:locale 同（R2）。

### 4.6 内置三件与插件面

- **urlOf**（PluginCtx）：认展开名（`urlOf("docs@zh", id)` → `/zh/...`，prefix 通道现成）。
- **rss**：默认只出默认语言集合（展开名过滤，一行）；`locale` 选项后置。
- **sitemap**：全 locale URL 进表（它们都是 canonical）；hreflang alternates R2。
- **search**：R1 索引全部 locale（混语言结果是已知边界，§6）；R2 按 locale 分索引 +
  查询期按当前前缀过滤。
- 插件看到 `config.collections` 含展开名——内置三件如上适配；第三方插件文档标注
  「多语言站的集合名带 `@<locale>` 后缀，按前缀识别」。

### 4.7 类型与运行时 API

- `content.d.ts` / `virtual.d.ts` 按展开名机械生成（`docs@zh` 命名空间）。
- `getCollection("docs")` = 默认语言 store（R1）；`getCollection("docs", "zh")` 形态后置
  （官网侧边栏/正文都不经它，不急）。

## 5. 失效与增量语义（全部复用既有机械）

| 事件 | 路径 | 新代码 |
|---|---|---|
| 任一语言 md 编辑 | watcher → 最深 watchDir 匹配 → 该 locale 集合 syncFile O(1) → 单虚拟模块失效 | watchDir 深度匹配（§4.1 检查点） |
| slug 增删（任一语言） | 单个 +page.marko + site.json 重写 | 无（pages 带 locale 后自动） |
| locales 配置变更 | config digest → clearAll 全量重建 | 无 |
| locale 目录中途新建 | **需重启**（en 侧负向 pattern 双保险不误收） | 无 |

## 6. 边界与已知限制（R1 期如实记录）

1. **404 单页**：marko-run NotFound 是根特例，只有默认语言正文；zh URL 的 404 出 zh
   chrome（§4.5）但正文是默认语言。
2. **搜索混语言**（R1）：索引全 locale，结果可能跨语言；R2 分索引。
3. **非 glob 集合 + i18n**：fail fast（strapi/自定义 loader 的 locale 面 = R3）。
4. **会话中途新建 locale 目录**：需重启 dev。
5. **`pages/<locale>/404.marko`**：不支持，扫描期 warn。
6. **主题 UI 字符串**（搜索占位符等）：R1 仅 en（硬编码现状），R2 字典化。

## 7. 分期与验收

- **R1（官网双语可跑）**：I18nSettings + 集合展开 + 用户页 locale 目录 + gen-routes
  （site.json locales/alternates、per-locale sidebar/flat）+ i18n.js 助手 + 生成布局
  渲染期 locale + mp-layout `lang` + docs 主题切换器 + rss 默认语言过滤。
  **验收**：dogfood 站 `content/`（en）+ `content/zh/`（guide 全量镜像）+ `pages/`
  landing 双语——dev `/guide/...` 与 `/zh/guide/...` 侧边栏/lang/切换器各自正确、缺译
  页切换器回退 `/zh`、md 编辑 O(1) 热更不串语言；build 产物双树齐全、`<html lang>`
  逐页正确、`pnpm --filter markopress test` 全绿（新增展开/配对/localeOf 单测）。
- **R2（SEO 与体验补全）**：sitemap hreflang + x-default、og:locale/head per locale、
  search 分 locale、主题 UI 字符串字典、per-locale nav 覆盖。
- **R3（留门项，按需排期）**：locale 过滤构建（nanodoc 双产物形态——预期 = 一份单
  defaultLocale 配置经 MP_CONTENT_CONFIG 切换，零引擎改动或加显式选项）、loader 契约
  locale 面（CMS）、per-collection locale、缺译清单报告、`getCollection(name, locale)`。

## 8. 备选方案记录（被否原因）

| 备选 | 否因 |
|---|---|
| entry 加 `locale` 字段（单集合存全语言） | id 不再唯一（id+locale 才是键），store/digest/untouched/虚拟模块全套契约都要动；集合展开零契约改动 |
| `<html lang>` 走 postbuild 补写（titleTemplate 通道） | 只覆盖 SSG、dev 永远错；渲染期 `$global` 双形态一致且零补丁；title 补写维持原职责 |
| 缺译页默认语言顶替 + noindex | SEO 语义脏（同 URL 两语言内容历史）、实现多一条渲染分支；404 + 切换器回退更诚实 |
| per-collection locale 声明先行 | 官网用不上；站点级先行，集合级 override 到真需求出现再叠加（展开机制对两者同构） |
| 目录约定对称形（`content/en/` + `content/zh/`） | 迁移成本相同但破坏「无 i18n = 现状不变」的零配置兼容（默认语言必须能在 base 根）；对称形留给 R3 单语言构建场景再评估 |

## 9. 测试计划

- **engine 单测**：i18n 归一化校验（code 规则/重复/default 缺失）；集合展开（en 负向
  pattern、zh base 重写、prefix 组合、非 glob fail fast）；alternates 计算（集合侧 +
  用户页侧 + 缺译剔除）；`localeOf`（根/前缀/未知路径回退）；userPages 扫描（locale
  目录、`zh/index` → `/zh`、locale 目录 404 warn）。
- **dogfood 验收**：§7 R1 清单 + Playwright 手测（切换器往返、暗色/移动端不回归）。
