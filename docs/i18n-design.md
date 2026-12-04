# i18n 构建期模式设计

> 状态：**R1 已实现并合入 main**（2026-11-29 实现，同日经 PR #4 合入；此前在分支
> `wip/i18n-design`）。正文已对齐实现；与
> 2026-11-23 初稿的出入汇总在 §10。首个消费者 = markopress 官网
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
      { code: "zh", label: "简体中文", site: "markopress 中文站" }, // label / site 可选
    ],
  },
  collections: { docs: defineCollection({ loader: glob({ pattern: "**/*.md", base: "./content" }), schema }) },
  ...
});
```

- 不声明 `i18n` = 现状逐字节不变（零配置路径不受任何影响；§10 有逐字节比对的证据）。
- `locales` 元素为字符串（label/code 同值）或对象（`code` + 可选 `label` / `site`）。
- code 约束 = `routeIdFor` 的段规则（`[A-Za-z0-9_-]+`，支持 `zh-CN`），另拒 Object
  原型名（`__proto__` / `prototype` / `constructor`——code 兼作 `site.locales` 的键）；
  code 同时用作 `<html lang>` / hreflang 值（BCP-47 形状由用户自负，引擎不校验语义）。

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

docs 主题顶栏组件（数据 = 生成布局渲染期算好的 `switchTargets`，纯 `<a>` 链接零 JS）：
当前页在目标语言有配对 → 链到配对页；无配对 → 链到目标语言根（`/zh` 或 `/`）。
当前语言 = 加粗文本（`aria-current`），其余语言各一个图标按钮，显示大写 code，
`title` / `aria-label` = label；复用既有 `.mp-site` / `.mp-icon-button`，零新增 CSS。
只在声明了 i18n 时渲染（单语言站点的标记与样式块逐字节不变）。blog 主题 R1 只接
`lang` / `home`，切换器未做。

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
- 校验（装配期 fail fast）：defaultLocale ∈ locales；code 重复；code 过段规则 / 原型名。
- 实现落点：归一化在 `plugins.ts`（`normalizeI18nConfig`）；展开 / 配对表 / 静态助手源码
  在 `src/i18n.ts`（装配层，内容层 `src/content/` 不认 i18n——展开只是换 base/pattern
  重建 glob loader，store/digest/untouched 全套机制零改动）。

## 4. 机制设计

### 4.1 集合展开（content.ts setup，loadConfig 之后、ContentConfig 构造之前）

声明了 i18n 时，对每个集合：

- **默认语言**：`glob({ ...options, pattern: [用户 pattern, ...其余 locale 的 `!<code>/**` 负向] })`，
  base 不变，集合名不变（`docs`）——**默认语言的行为与无 i18n 站完全一致**。
- **其余语言 `<l>`**：`glob({ ...options, base: resolve(用户 base, "<l>") })`，pattern 原样
  （locale 目录内的相对路径 = id，天然与默认语言同形 → 配对免费成立）。集合名
  **`docs@<l>`**，`route.prefix` 组合为 `[<l>, ...用户 prefix].join("/")`（无用户 prefix
  则 `<l>`；经 routeIdFor 段校验，"zh/blog" 合法）。
- 声明的选项经 `globOptions(loader)` 读回（glob.ts 内的 WeakMap 登记；Loader 契约形状
  不变，非 glob loader 返回 undefined 兼作识别）。**非 glob loader + i18n ⇒ fail fast**
  （R1 边界，报「i18n 暂只支持 glob 集合，strapi/自定义 loader 见 R3」）；集合名含 `@`
  或与保留的展开名撞车同样 fail fast。
- locale 目录不存在 ⇒ 跳过该展开 + 一行 info（会话中途新建 locale 目录需重启——
  对齐「会话中途新增组件文件要重启」的既有边界；en 侧 pattern 负向保证这些文件
  也不会被默认集合误收）。
- store / vmeta / vcontent / vcollection 自然按展开名分键（`store/docs@zh.json`、
  `virtual:mp/content/docs@zh/<id>`）；`@` 对文件系统与两路虚拟模块解析均为安全字符。
  locale 变体的 loader root 默认 = base（`entry.filePath` 相对 locale 目录）——资产归属层
  （images-owners.ts）按集合自己的 base 解析，`root === base` 的不变式保持。
- SyncedContent 追加 `i18n: I18nSettings | undefined` 与
  `collectionLocales: Map<集合名, { baseName, locale, base }>`（gen-routes 消费；
  `PluginCtx.i18n` 是插件面的同一份设置）。
- **watcher 嵌套**：en 的 watchDirs = `content/`，zh 的 = `content/zh/`（嵌套）。两路
  watcher 都只盯**最外层**目录（`src/watch-dirs.ts` 的 `outermostDirs`；Rspack = 每个树根
  一棵 fs.watch 树，Vite = chokidar add）——嵌套的两份都注册会让子目录里一次文件事件
  到达两次。事件**不做**按集合的归属路由：`syncFile` 照旧交给全部 loader，glob loader
  自己判定（变体对根目录文件的相对路径以 `..` 开头 ⇒ 不认领；默认集合对 `zh/**` 过
  负向 pattern ⇒ 不认领）。单测锁定了两个方向各只认领一个集合。

### 4.2 用户页 locale 目录（user-pages.ts 零改动）

- `pages/zh/showcase.marko` 本来就落 `/zh/showcase`（现有扁平路由规则：`zh` 只是普通
  目录段），包装文件名 `zh.showcase+page.marko`，真身 import 不变；撞车校验与差集清理
  自动跟随。**user-pages.ts 没有改动**——locale 只在两处被认知：
  - 配对表（gen-routes 调 `userPageLocale`）：首段 ∈ 非默认 locale 集合 ⇒ 该页
    locale = 首段，配对键 = 剥掉首段的路径（`zh/showcase.marko` ↔ `showcase.marko`）。
    默认语言的目录名不是语言标记（没有 `pages/en/` 这一层约定）。
  - `pages/<locale>/404.marko` **不支持**（marko-run 的 NotFound 是根特例；locale 目录内
    404 会变成普通页 `/zh/404`）：generateRoutes 期 warn 提示。
- 用户页不进侧边栏树、默认裸渲染（`_pages/` 既有语义），locale 目录下的用户页同样。

### 4.3 gen-routes（路由表 / site.json / 配对表）

- pages 投影（`PageProjection`）增加 `base`（用户声明的集合名；无 i18n = collection）与
  `locale`（来自 collectionLocales；无 i18n = 无此键）。路由/文件名经既有
  `routeIdFor`/`pageFileFor` 自动出前缀，**生成器主循环零特殊分支**。
- **site.json 形状**（未声明 i18n = 只有前六个键，逐字节不变）：

```jsonc
{
  "site": "...", "style": "...", "nav": [], "head": [],
  "tree": [...], "flat": [...],                  // = 默认语言（单语言消费者零改动）
  "defaultLocale": "en",
  "locales": {
    "en": { "lang": "en", "label": "en", "root": "/", "site": "...", "tree": [...], "flat": [...] },
    "zh": { "lang": "zh", "label": "简体中文", "root": "/zh", "site": "...", "tree": [...], "flat": [...] }
  },
  "alternates": { "/guide/foo": { "en": "/guide/foo", "zh": "/zh/guide/foo" } }
}
```

  `lang` = code（`<html lang>` / hreflang 值）；`root` = 该语言着陆 URL（切换器无配对时的
  回退、顶栏 logo 链接）；`site` = `locales[].site` 覆盖否则顶层 site。`nav` / `head`
  R1 只有站点级一份（per-locale 覆盖 = R2）。
- **分语言建树**（`buildSiteData`）：sidebar 集合成员判定按**基名**（`sidebar.collections:
  ["docs"]` 命中 `docs@zh`），每种语言各跑一次 `buildSidebar`，输入 = 该语言的 pages。
  一棵树只装一种语言的页面，所以各语言的树**同形**：侧边栏的结构按 store id（跟内容
  目录）、链接按路由——语言前缀和 `route.prefix` 一样只改链接、不加分组层级。某语言
  的根 `index` 是该语言的着陆页（zh 树的首页链到 `/zh`）。
- **alternates**：集合侧按 `基名 + entry id` 分组、用户页侧按剥 locale 后的相对路径
  分组 → `route → { locale → route }`（只在两种以上语言都存在时进表——缺译页没有条目）。
- page wrapper（per-entry 生成物）gen 期自知 locale：`nav=neighbors("/zh/x",
  site.locales["zh"].flat)`（prev/next 邻居天然限制在同语言内）；虚拟模块 import 用
  展开名 `virtual:mp/content/docs@zh/<id>`。`neighbors(href, flat = site.flat)` 的缺省
  参数让单语言站的包装源码保持原形。
- urls.json = 全部 locale 路由（SSG 爬取清单）。

### 4.4 生成助手 `.markopress/i18n.js`（静态，一次生成，同 page-nav.js 模式）

```js
import site from "./site.json"          // 数据经模块 import，文件内容永不变化
export function localeOf(pathname)      // 首个路径段 ∈ site.locales 即该语言；否则 defaultLocale
export function switchTargets(pathname) // [{ code, label, current, href }]：配对页 or locale 根
```

只在声明了 i18n 的站点生成（撤掉声明即清残留）；生成的布局与 404 包装 import 它。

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
- **mp-layout 契约扩展**（AGENTS-themes.md 同步改）：新增三个可选输入 `lang?`（→
  `<html lang=input.lang>`）、`home?`（顶栏 logo 链接 = 当前语言着陆 URL，缺省 `/`）、
  `languages?`（切换器数据，见 §1.3）；`tree` / `site` 的语义改为「当前语言的数据」。
  **`lang` 未知时不输出属性**（Marko 对 undefined 属性值的既有行为），而不是初稿的
  `?? "en"`——单语言站点的 `<html>` 逐字节不变，也不会给中文单语言站猜出一个
  `lang="en"`。外部主题可以全部忽略。
- **404**：正文只有默认语言一份（locale 目录里的 `404.md` 在装配期 fail fast，报错指明
  文件与改法）。404 包装与布局走同一条渲染期推导，但**静态产物里 `404.html` 只渲染一次**
  （URL `/404`）⇒ 默认语言外壳；托管方对所有未知 URL 都服务这同一份文件。「zh URL 的
  404 出 zh 外壳」只在服务端真的渲染未知 URL 时成立（markopack dev 对未知路由返回空
  404 body，是既有行为），对静态托管不成立——初稿的这条表述作废。
- hreflang `<link rel="alternate">`（R2）：布局渲染期查 `alternates[$global.url.pathname]`
  即可，同机制零新通道；`x-default` = 默认语言。og:locale 同（R2）。

### 4.6 内置三件与插件面

- **urlOf**（PluginCtx）：认展开名（`urlOf("docs@zh", id)` → `/zh/...`，prefix 通道现成）。
- **rss**：缺省（未写 `collections`）只出默认语言——一份 feed 一种语言；显式列出展开名
  （`collections: ["docs@zh"]`）= 要该语言。`locale` 选项后置。
- **sitemap**：全 locale URL 进表（它们都是 canonical）；hreflang alternates R2。
- **search**：`collections: ["docs"]` 按**基名**命中展开名 ⇒ R1 索引全部语言（混语言
  结果是已知边界，§6）；R2 按 locale 分索引 + 查询期按当前前缀过滤。
- 插件看到 `config.collections` 含展开名 + `PluginCtx.i18n`（设置；未声明 = undefined）。
  内置三件**只用这两样**识别语言（`src/builtins/locale.ts`：`localeSuffix` / `baseNameOf`），
  不 import 引擎内部的集合映射——与第三方插件同一条路，内置件继续当插件契约的诚实性
  试纸。第三方插件文档标注「多语言站的集合名带 `@<locale>` 后缀（默认语言保持原名），
  按 `ctx.i18n.locales` 识别」。

### 4.7 类型与运行时 API

- `content.d.ts` 按展开名机械生成，schema 推断映射回基名：`'docs@zh': InferEntrySchema<'docs'>`
  （用户 config 的类型里没有展开名；`getCollection("docs@zh")` 可用且带类型）。
- `getCollection("docs")` = 默认语言 store（R1）；`getCollection(name, locale)` 形态后置
  （官网侧边栏/正文都不经它，不急）。

## 5. 失效与增量语义（全部复用既有机械）

| 事件 | 路径 | 新代码 |
|---|---|---|
| 任一语言 md 编辑 | watcher 只盯最外层目录 → `syncFile` 交给全部 loader → 只有该 locale 集合的 glob loader 认领 → 单虚拟模块失效 | watch 去嵌套（`outermostDirs`） |
| slug 增删（任一语言） | 单个 +page.marko + site.json 重写（只有该语言的 tree/flat 变） | 无（pages 带 locale 后自动） |
| locales 配置变更 | config digest → clearAll 全量重建 | 无 |
| locale 目录中途新建 | **需重启**（en 侧负向 pattern 双保险不误收） | 无 |

## 6. 边界与已知限制（R1 期如实记录）

1. **404 单页**：marko-run NotFound 是根特例，正文与外壳都只有默认语言一份——静态
   产物里 `404.html` 对所有未知 URL（含 `/zh/...`）相同（§4.5）。
2. **搜索混语言**（R1）：索引全 locale，结果可能跨语言；R2 分索引。
3. **非 glob 集合 + i18n**：fail fast（strapi/自定义 loader 的 locale 面 = R3）。
4. **会话中途新建 locale 目录**：需重启 dev。
5. **`pages/<locale>/404.marko`**：不支持，落成普通页 + generateRoutes 期 warn。
6. **主题 UI 字符串**：docs 主题硬编码英文（Skip to content / On this page / 切换器 title…），
   blog 主题硬编码中文（最近文章 / 较早·较新），都不随语言变；搜索 UI 文案另有
   `search({ lang, labels })`（内置 zh / en 词典，**缺省 zh**），也不随页面语言切换。R2 字典化。
7. **nav / head 只有站点级一份**：顶栏 nav 链接与 head 条目不随语言变（自己写 `/zh/...`
   链接可以）；per-locale 覆盖、hreflang = R2。
8. **一个站点只有一份 feed**：rss 的路径（`/rss.xml`）与数据名（`rss`）是写死的，声明两个
   rss 实例不会报错而是互相覆盖（最后一个赢）。所以 R1 只能出默认语言的 feed；要按语言
   出 feed 需要插件支持自定义 path / 数据名（未做）。
9. **用户页不随语言换外壳**：`pages/zh/x.marko` 与其它用户页一样默认裸渲染，只进配对表。
   2026-11-30（0.5.0）起对 opt-in 页解除：页面声明 `export const mpPage = { layout: true }`（0.7.0 前写法为离散 mpLayout 导出）
   后包装走 layout-shape 的 i18n 分支（`localeOf($global.url.pathname)` +
   `site.locales[locale].*` + `switchTargets`），外壳随请求 URL 的语言变；自定义壳
   （`mpPage = { layout: "./shell.marko" }`）不传站点数据，语言仍由壳自己推导。

## 7. 分期与验收

- **R1（官网双语可跑）——已实现**：I18nSettings + 集合展开 + 用户页配对 + gen-routes
  （site.json locales/alternates、per-locale sidebar/flat）+ i18n.js 助手 + 生成布局
  渲染期 locale + mp-layout `lang` / `home` / `languages` + docs 主题切换器 + rss 默认
  语言过滤 + watcher 去嵌套。落地与验证记录见 §10。
  **验收口径**：dev `/guide/...` 与 `/zh/guide/...` 侧边栏/lang/切换器各自正确、缺译
  页切换器回退 `/zh`、md 编辑 O(1) 热更不串语言；build 产物双树齐全、`<html lang>`
  逐页正确；单语言站点（dogfood）生成物与产物逐字节不变；
  `pnpm --filter markopress test` 全绿（`tests/i18n.test.ts` 40 条）。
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

- **engine 单测**（`tests/i18n.test.ts`，R1 已落地）：i18n 归一化校验（code 规则/原型名/
  重复/default 缺失/未声明 = undefined）；集合展开（en 负向 pattern、zh base 重写、
  prefix 组合、`route:false`、目录缺失跳过、非 glob / `@` / 撞车 fail fast）+ **真实
  sync 与增量事件归属**（zh 文件事件只认领 `docs@zh`、根目录事件只认领 `docs`）；
  分语言建树（同形、链接前缀、顶层 = 默认语言、单语言六键不变、基名成员判定）；
  alternates（集合侧 + 用户页侧 + 缺译剔除）；`userPageLocale`；生成模板的 i18n 分支与
  单语言原形；静态助手求值（`localeOf` / `switchTargets` / `neighbors` 的 flat 参数）；
  内置三件的语言处理（含未声明 i18n 行为不变的对照）；watcher 去嵌套。
  `tests/route-prefix.test.ts` 锁定侧边栏「结构按 id、链接按 route」与分语言树同形。
- **端到端**（R1 已做，§10）：临时 en + zh 站点的 gen / build / dev 增量；dogfood 单语言
  站逐字节比对。
- **待做**：Playwright 手测（切换器往返、暗色/移动端不回归）——官网接入时做。

## 10. 实现记录（R1，2026-11-29）

与初稿的出入（设计 → 实现，及原因）：

| 初稿 | 实现 | 原因 |
|---|---|---|
| watcher 事件按**最深 watchDir** 归属路由（drain 分流） | 只盯最外层目录 + 不做归属路由（glob loader 自带判定） | 写最深匹配前先验证：两份嵌套 watcher 才是真问题（事件翻倍）；归属早已由 loader 的 base 相对路径 / 负向 pattern 保证，多一层路由是重复机制 |
| `<html lang=(input.lang ?? "en")>` | `lang=input.lang`，未知不输出属性 | 逐字节不变 + 不给单语言站猜语言 |
| locale 目录 404 在路由前缀校验里炸 | 装配期 fail fast，报错指明文件与改法 | 同一个错误，早报且可动作 |
| site.json `locales[l]` 只有 `lang`/`site` | 加 `label` / `root` | 切换器显示名与回退目标需要；不带数据就得让模板硬编码 |
| `pickSite(siteJson, locale)` | 删掉；生成的布局直接读 `site.locales[locale].site` | 多一个助手没有换来任何复用 |
| `switchTargets(siteJson, route)` | `switchTargets(pathname)`，助手自己 import site.json | 同 page-nav.js 模式：数据走模块图，调用方只传 URL |
| `user-pages.ts` 改 `scanUserPages` 认 locale | `user-pages.ts` 零改动 | `pages/zh/x.marko` 本来就落 `/zh/x`；locale 只在配对表需要 |
| glob loader 加 `options` 字段 | `globOptions(loader)`（WeakMap 登记） | Loader 契约形状不动 |
| 404「zh URL 出 zh 外壳」 | 静态产物只有默认语言外壳 | `404.html` 只渲染一次；初稿忽略了静态托管的服务方式 |
| `content.d.ts` 按展开名生成 | 展开名的 schema 推断映射回基名 | 用户 config 类型里没有 `docs@zh`，直接引用会编译失败 |

验证证据（实现当日）：

- `tsc --noEmit` 干净；`vitest run` 235/235（原 195 + i18n 40），连跑三次稳定。
- **单语言站零影响**：dogfood 站生成物 17 个文件与 R1 前逐字节相同（唯一变化 =
  `page-nav.js` 一次性加了 flat 缺省参数与注释）；全量 build 产物 71 个文件，70 个
  逐字节相同，剩下的 `showcase.html` 只差 Marko 每次构建都变的 resume id。`i18n.js`
  不生成，`<html>` 无 `lang`，无切换器标记。
- **en + zh 临时站点**（en：index / guide / guide/intro / changelog / 404；zh：前三页的
  镜像 + 用户页）：build 12 个 URL 全部成功；`<html lang>` 逐页正确；en 侧边栏
  `/ /changelog /guide /guide/intro`、zh 侧边栏 `/zh /zh/guide /zh/guide/intro`（同形）；
  prev/next 不跨语言（`/zh → /zh/guide → /zh/guide/intro`）；顶栏 logo 在 zh 页链到
  `/zh`、站名取 `site` 覆盖；切换器在配对页互链、在缺译页 `/changelog` 回退 `/zh`；
  rss 只有 en、sitemap 全量、搜索索引含 `docs@zh/*`；`content.d.ts` 的 `docs@zh`
  映射到 `docs` 的 schema。dev：改 zh 文件只更新 1 个内容模块且 en 页不变（反之
  亦然）；新增中文页后只有 zh 侧边栏多出链接。
- 端到端抓到的一个真问题：切换器 `<if=a && b > 1>` 在 Marko 简洁模式里 ` > ` 有歧义，
  编译器拒绝——而错误在主题文件里，**所有 docs 主题站点都会构建失败**（单测全绿发现
  不了）。已改为 `<if=(…)>`。教训：主题模板的改动必须跑一次真实 build。

已知遗留（不在 R1）：§6 第 7–8 条（第 9 条已由 `mpPage`（0.5.0 mpLayout）解除）。内置 rss / search 曾把
`404` 这个 entry 当普通页处理（feed 里有 Not Found、索引里有 404 页）——单语言站就如此，
与 i18n 无关；已修：rss 跳过 `/404`（0.4.0），search 跳过 `url === "/404"`。
