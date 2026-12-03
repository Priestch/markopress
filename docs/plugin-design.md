# 插件系统钩子设计（v0）

> 状态：纸面设计 + **spike 验证完成**（2026-10-15，§8 双路实测全过；两处上游/管线修复已落地）。
> **as-built（2026-11-29）**：v0 已实现并随单包 `markopress` 发布——接口与助手在
> `packages/engine/src/plugins.ts`，三个试金石即内置 `sitemap` / `rss` / `search`
> （`packages/engine/src/builtins/`），与 `defineMarkoPressConfig` 同从 `"markopress"` 导出。
> 下文保留设计推导；与实现有出入处以「as-built」注记为准（§0 表、§1 配置面、§2 接口、§4 时序、§5.2、§7 head 面）。
> 功能规划与分轮见 `docs/plugin-plan.md`（本文 = 其 R2 的第一步）。
> 方法同 `docs/wp-loader-design.md`：拿 sitemap / rss / local-search 三个试金石插件把钩子在纸上跑一遍——
> 跑不通改钩子，不改插件去凑。
> 结论：跑得通，且逼出两条编排级要求——**contentSynced 在 dev 不得阻塞 ready**、
> **插件产出只准走模块图失效（plugin-data），不得写 routes 目录**（§9 对照清单）。

## 0. 插件面是什么 / 不是什么

markopress 已有的扩展点各有归属，本设计只补「app 级编排钩子」一层：

| 已有扩展点 | 机制 | 与本设计的关系 |
|---|---|---|
| 内容源（glob / strapi / 自定义） | loader 契约（`packages/engine/src/content/`） | 正交；插件可以携带 loader，但 loader 不是插件 |
| 内容格式（md / mdx / …） | EntryType 契约 | **注册面进插件**（entryTypes 数组，契约现成） |
| md 加工（shiki / katex / …） | unified 直通（站点 config 的 `markdown.remarkPlugins` / `rehypePlugins`） | as-built：**没有**插件级 markdown 合并面（初稿的 `markdown?` 插件字段未落地） |
| 主题（布局 + 组件） | D5 taglib（就近 package 依赖探测，外部主题须自行声明） | 正交；插件可随附组件，发现走编译器现成机制 |
| 部署目标 | adapter-static（经 markopack） | 不碰 |
| 渲染器（contentType → HTML） | 未来注册表 | **v0 不开**（YAGNI：今天只有 md 渲染器） |

对 Astro 的裁剪：不设 `addRenderer`（无 islands 问题）、不设 `injectScript` / `injectRoute` 运行时注入面
（产出统一为「路由声明 + 数据模块」两种静态物）、不设 updateConfig 深合并机械（只有 entryTypes / markdown
两个声明性合并面）。对 WP 的对照：**命名钩子 + 声明序串行，不做全局 action/filter 派发**（background.md
Phase 3 既定形状的四类钩子点中，layout 一类 v0 缓开，理由见 §7）。

## 1. 配置面与装配点

as-built：**唯一用户配置 `.markopress/config.ts`**（初稿的 `markopress.config.ts` /
`content.config.ts` 两文件分工没有落地——v0.1.0 单包定案后 collections 与管线共居一文件）：

```ts
// .markopress/config.ts
import { defineMarkoPressConfig, rss, search, sitemap } from "markopress";

export default defineMarkoPressConfig({
  markdown: { remarkPlugins: [], rehypePlugins: [] }, // 直通面
  plugins: [sitemap({ site: "https://…" }), rss({ site: "https://…" }), search()],
});
```

装配点唯一：`content.ts setup()`（ensureSynced 单例内），加载方式 = 动态 import + `?t=` 防模块缓存。
两路（Vite / Rspack）的一切入口都经 ensureSynced /
generateRoutes / writeContentModules，插件因此**天然双路可用，不感知后端**。

## 2. 钩子清单（v0 接口）

```ts
export interface MarkoPressPlugin {
  name: string;

  // —— 注册面（装配期求值一次，纯声明）——
  entryTypes?: Array<EntryType>;        // 并入 ContentSyncer 的 entryTypes（与内置 .md entryType 同链）
  slots?: Array<string>;                // 本包 taglib 实现的保留槽位名（如 ["mp-search"]，装配期撞名 fail fast）
  staticData?: Record<string, unknown>; // 键 = 模块名：装配期落盘 plugin-data/<name>.js，UI tag 可静态 import（§3）

  // —— 读路径（store 就绪后；dev 后台执行，不阻塞 ready）——
  contentSynced?(ctx: PluginCtx, changed?: ContentChange): Promise<void>;

  // —— 产出面（生成期一次；产物 = 路由声明）——
  routes?(ctx: PluginCtx): Array<HandlerRoute>;

  // —— 产出面（生成期，路由表定稿后；产物 = 数据模块）——
  routesGenerated?(ctx: PluginCtx, routes: Array<RouteInfo>): Promise<void>;

  // —— 页面级（内容模块渲染时；按 entry digest 缓存）——
  transformBody?(body: string, entry: DataEntry, ctx: PluginCtx): Promise<string>;
  pageData?(entry: DataEntry, ctx: PluginCtx): Promise<Record<string, unknown>>;
}

export interface PluginCtx {
  store: MutableStore;                                  // 只读消费（values / get）
  config: ContentConfig;
  render(entry: DataEntry): Promise<RenderedMarkdown>;  // 共享渲染实例 ⇒ digest 缓存复用；
                                                        // 纯数据 entry（无 body）⇒ 空 segments/headings（src/entry-render.ts）
  urlOf(collection: string, id: string): string | null; // 从 gen-routes 的 routeFor 抽出共用；route:false 的集合 = null；
                                                        // 404 如实返回 /404——rss/search 各自按消费方语义排除
  setData(name: string, value: unknown): Promise<void>; // → plugin-data + virtual:mp/plugin/<name>
  i18n?: I18nSettings;                                  // 多语言站点的设置（未声明 i18n = undefined）
}

export interface ContentChange {
  changed: Array<{ collection: string; id: string }>;
  removed: Array<{ collection: string; id: string }>;
} // undefined = 全量（启动 / config 变更后）

// 多语言站点（docs/i18n-design.md §4.6）：config.collections 含展开名——默认语言保持用户
// 声明的名字（docs），其余语言带 "@<code>" 后缀（docs@zh）。插件只凭 ctx.i18n.locales +
// 这个约定识别语言（内置 rss / search 的做法：src/builtins/locale.ts），没有别的面：
// 按「每种语言一份」产出的插件（feed 类）缺省只出默认语言；按集合名筛选的选项按基名命中。
```

export interface HandlerRoute {
  path: string;           // 如 "/sitemap.xml"；v0 须为无参数路由
  handlerModule: string;  // 插件包内模块说明符；其导出须含 verbs 列出的全部动词
  verbs: Array<"GET" | "POST" | "PUT" | "DELETE" | "PATCH" | "HEAD" | "OPTIONS">;
  // spike 定稿：显式声明并由生成器逐动词发射包装（§3），确定性地不依赖
  // 打包器的动词自动发现（spike 时两路机制曾分歧：Vite=AST、markopack=源码
  // 正则；markopack 后续 f99ddb6 已统一为 AST，§8 #2——分歧消除，设计不变）
}

/** routesGenerated 收到的路由表条目（三来源；URL 撞车在通知前已 fail fast） */
export interface RouteInfo {
  path: string;                                    // 页面 URL；参数路由是模式串（"/blog/$slug"）
  origin: "collection" | "user" | "plugin";
  collection?: string;                             // origin = collection 时
}
```

各钩子的调用点与时机：

| 钩子 | 调用点（锚文件） | 时机 | 缓存 / 失效 |
|---|---|---|---|
| 注册面 | `content.ts setup()` | sync 前 | 装配期一次；config 变更 → resetSynced 重建 |
| staticData | `content.ts setup()`（validateNamespace 之后） | sync 后、任何编译之前 | write-if-changed；只在 config 变更时可能重写 |
| contentSynced | setup() 全量；applyContentChange 增量 | sync 完成后 | 插件自管（变更集驱动）；同插件串行排队 |
| routes | `gen-routes.ts generateRoutes()` | 生成期一次 | write-if-changed；进 expected 集参与差集清理 |
| routesGenerated | `gen-routes.ts generateRoutes()` 末尾 | 路由表定稿后（build 一次；dev 每个触发 generateRoutes 的批次） | 插件自管；失败语义同 contentSynced（build 硬失败 / dev 降级） |
| transformBody / pageData | `content-modules.ts renderContentModule()` | 模块渲染时 | 按 entry digest × 插件链缓存 |

## 3. 插件产出物（两种，都走模块图）

1. **路由声明**（spike 定稿规则，§8 #1/#2）：
   - 文件名 = 路径段把 `.` 编码为 `%2E`：`/sitemap.xml` → `sitemap%2Exml+handler.mjs`
     （marko-run / markopack 的 `normalizeSegment` 里有 `decodeURIComponent`，段名解码回字面 `sitemap.xml`）。
     反引号整段包裹同样有效但被 Vite/rolldown 拒绝解析，不采用。
   - 包装文件内容固定为两路动词发现的交集形式：
     ```js
     import * as handler from "<handlerModule>";
     export const GET = handler.GET;   // 逐 verbs 声明发射
     ```
   - Vite 路需要 markopress 插件的 `resolveId` 垫片（rolldown 对 `%2E` 路径的相对导入解析失败 →
     映射绝对路径；已在 `markopress-plugin.ts` 落地并验证，属双路纪律允许的打包器特定代码）。
   - 死锁审计：路由文件只在生成期出现 / 消失（内容编辑零事件），动词是静态导出。
2. **数据模块**：`setData(name, value)` 落 `.markopress/plugin-data/<name>.js`（首行注释
   `// markopress-plugin-data owner:<插件名>` + default export JSON，write-if-changed）。
   owner 由引擎按调用钩子归属自动写入，插件代码零改动；名字与 owner 均限制为
   `[\w.-]+`（不含 `..`）。`generateRoutes` 末尾按 owner 差集清理：owner 不在存活插件
   列表、或无标记（升级前老文件）的数据模块一律删除——删插件后不残留过期产物。
   消费端统一写 `import x from "virtual:mp/plugin/<name>"`：
   - Vite：markopress-plugin.ts 的虚拟模块解析多认一个前缀；
   - Rspack：NormalModuleReplacementPlugin 的 `^virtual:mp/` 重写加一条映射（content→vcontent、
     plugin→plugin-data），落盘文件在编译图内 ⇒ 原生 watcher 失效（spike 已验证此失效路径）。
   handler 模块与主题组件都以此说明符取数——**插件包不感知 app 目录结构**，双后端同源。
   组件发现的前提见 §8 #4：包须声明为依赖 + marko.json 显式 `"tags-dir"`。
   - **静态 import 的前提**：`setData` 的产物依赖内容，dev 下走 contentSynced 后台链，编译时
     可能尚未落盘——消费端只能**动态** import（search 索引：首次打开才拉）。首帧就要的小件
     （UI 文案等配置）走注册面的 `staticData`：同一目录、同一说明符，但装配期落盘，
     编译前必存在，可以静态 import。

## 4. 管线时序（钩子触发点）

启动 / build（两路共用 prepare 形态）：

```
ensureSynced:
  load .markopress/config.ts → 实例化 plugins（工厂重跑）
  ContentSyncer({ entryTypes: [markdownEntryType, …pluginEntryTypes] })
  sync() 全量
  typegen（as-built：先于 contentSynced——content.d.ts 只依赖 config 类型，不等插件产物）
  contentSynced(ctx) 全量 —— build：await（产物必须齐）；dev：后台（不阻塞 ready，完成后失效产物模块）
generateRoutes(): pages ∪ plugins.routes() → 写 +page.marko / +handler.mjs / 差集清理
  → routesGenerated(ctx, routes) 通知（路由表定稿；收集型插件——sitemap——据此产 URL 集）
writeContentModules()（Rspack 落盘；Vite 走 load 惰性）
```

dev 单文件编辑（新增共享函数 `applyContentChange(event)`，两路 watcher 只做转发 + 失效执行）：

```
1. syncer.syncFile(event)                  // store O(1) 更新
2. contentSynced(ctx, change)              // 插件增量；同插件串行，后台
3. 失效（最后做）：virtual:mp/content/<c>/<id> + 本轮 setData 写过的 virtual:mp/plugin/<name>
   Vite → 模块图 + full-reload；Rspack → plugin-data 落盘即原生失效
4. slug 增/删 → generateRoutes()（差集 = 单路由文件事件，既有机制不变）
```

config 变更（`.markopress/config.ts`）：resetSynced → 全部重来
（配置指纹不同 ⇒ store clearAll，既有机制不变）。

失败语义：build 中插件抛错 = 硬失败（报错带插件名，原始错误挂 cause；实现 = runContentSynced
按 MARKOPRESS_PHASE 分流——与图片管线同一个开关，首个失败即停）；dev = 日志降级、该插件
本轮跳过（串行链存活，下一轮不受上一轮拒绝影响）。dev 启动的全量轮在置 phase 之前执行，
env 未设时按 dev 语义处理。

## 5. 三个试金石走查

### 5.1 sitemap（+ robots.txt 同型）

```ts
export function sitemap(opts: { site: string }): MarkoPressPlugin {
  return {
    name: "sitemap",
    routes: () => [{ path: "/sitemap.xml", handlerModule: "markopress/sitemap-handler" }],
    async routesGenerated(ctx, routes) {
      const urls = routes
        .filter((r) => r.origin !== "plugin") // handler 路由是端点不是页面
        .map((r) => r.path)
        .filter((p) => !p.includes("$") && p !== "/404"); // 参数模式串枚举不了；404 是 chrome 页
      urls.sort();
      await ctx.setData("sitemap", { site: opts.site, urls });
    },
  };
}
```

- 用到的面：routes / routesGenerated / setData。handler（包内）import
  `virtual:mp/plugin/sitemap` 拼 XML。
- 伴生产出 `/robots.txt`：routes() 追加一条（handler `markopress/robots-handler`，
  复用同一数据模块拼 Sitemap 指针行）；`public/robots.txt` 存在 ⇒ 该条不注册
  （覆盖语义，见 docs/robots-generation-design.md）。
- 增量性：dev 下 generateRoutes 每批重跑 ⇒ 本钩子每批触发；URL 集只在 slug 增删 /
  用户页增删时变，普通编辑下 urls 不变 → write-if-changed 吸收，O(事件) 成立。
- API 诚实性检查：若实现中发现它还需要更多东西，是钩子面设计错了。
- 走查结论：**✅ 跑通**。初版走 contentSynced 自行从 store 推导 URL 集，自定义页
  来源加入 gen-routes 后漂移（下游反馈 E1）——改收集定稿路由表，推导路径删除。

### 5.2 rss

```ts
export function rss(opts: { site: string; title?: string; description?: string; collections?: string[]; limit?: number; dateField?: string }): MarkoPressPlugin {
  return {
    name: "rss",
    routes: () => [{ path: "/rss.xml", handlerModule: "markopress/rss-handler" }],
    async contentSynced(ctx, changed) {
      const items = await projectItems(ctx, opts, changed); // 排序/date 取自 entry.data（zod schema 约束）
      await ctx.setData("rss", items);
    },
  };
}
```

- 走查时设想的额外面：**render(entry)**——excerpt 取渲染后首段。关键在 render 是共享实例，与页面渲染
  共用 digest 缓存，不产生第二份渲染。
- as-built：rss **不用 render**——`description` 只取 frontmatter 的 `description` 字段（避免
  contentSynced 期全站渲染，见 `src/builtins/rss.ts` 头注）；「render 必须共享实例」这条契约由
  search 兑现（§9 #3 仍有效）。`collections` 是数组（缺省 = 全部集合；多语言站缺省只含默认语言）。
- 增量性：changed 给出受影响 ids → 只重算对应 item（插件内 Map 缓存），再整体序列化一次。
  每次编辑都改 rss 数据是语义正确的（正文 / 时间变了），走模块图失效，/rss.xml 在 dev 即时更新。
- 走查结论：**✅ 跑通；逼出「render 必须共享实例」入契约（§9 #3）**。

### 5.3 local-search（MiniSearch）

- 无 routes——索引是**数据模块**，由随附的搜索组件（插件包 taglib）消费：
  `import docs from "virtual:mp/plugin/search"`。
- 全量轮：逐 entry `ctx.render(entry)` → `segments[0].html` 按 headings 切节 → MiniSearch 文档；
  增量轮（changed）：O(变更) 更新内存索引，debounce 后 setData 序列化。
- **本次走查的核心产出（逼出的编排规则）**：
  1. dev 启动的全量索引是 O(N) 渲染——**contentSynced 不得阻塞 dev ready**（后台执行，完成后失效
     模块）。build 无此问题（prepare 本就 await 全量，且渲染缓存与页面渲染共享）。
  2. v0 接受 VitePress 同款取舍：dev 全量后台索引（Vite 路径仅此场景牺牲惰性）；v1 的门 =
     setData 支持拉取式（thunk，首请求才计算），v0 不做，记开放问题。
  3. 大站点分块（per-collection 多个 setData name + 客户端逐块搜索、合并 top-k）是插件内部策略，
     契约不感知。
- 走查结论：**✅ 跑通（带上述两条编排规则）**。

**落地注记（as-built：内置 `search` = `packages/engine/src/builtins/search.ts` + `tags/mp-search.marko`；逼出下列契约事实）**：

1. **槽位接线归生成器，不归主题模板**。Marko 对未注册 tag 是**硬错误**（无「空 custom element
   透传」）；且 taglib 依赖探测从模板**就近 package.json** 出发（lasso-package-root），主题包内
   看不到 app 依赖里的插件 taglib——只有 `.markopress/` 下生成物（就近 root = app 根）能解析。
   ⇒ 机制：插件注册面声明 `slots: ["mp-search"]`（装配期 `validatePluginSlots` 撞名/命名空间
   fail fast）→ gen-routes 在 +layout.marko 生成 `<@search><mp-search/></@search>` 属性体
   （无声明则不生成）→ 主题在选定位位置 `<if=input.search><${input.search}/></if>`。
   接线共三处（`src/layout-shape.ts` 唯一事实源，tests 断言三处一致）：`_content/+layout.marko`
   （组 layout）、根 `+404.marko`（内容 404）、`mpPage` opt-in 的用户页包装（F1；0.7.0 前名为 mpLayout）。
   **位置归主题，实现归插件，可选性由生成器 gating**——换搜索方案 = 换声明同槽位的插件包。
2. **MiniSearch options 双端同源**：`loadJSON(json, options)` 不序列化函数（tokenize），
   服务端建索引与浏览器重建必须共用一份配置（`src/search-options.ts`）；CJK 需自定义
   tokenize 逐字切分（默认按标点/空白切，无空格语言整句变单 token 不可搜）。
3. dev 已加载的索引可能滞后一轮 full-reload（contentSynced 批次末后台与虚拟模块失效的
   reload 有竞态）——刷新即新，v1 可带版本号驱动 UI 失效。
4. **UI 文案走 `staticData`，索引走 `setData`**：`search({ lang, labels })` 的文案在装配期落盘
   `plugin-data/search-ui.js`，`<mp-search>` 静态 import `virtual:mp/plugin/search-ui`；
   索引仍懒加载。缺省中文；`lang`（BCP-47 主子标签）选内置词典（内置 zh/en，无词典的
   语言回落中文并警告），`labels` 在词典之上逐键覆盖（`empty` 支持 `{query}` 占位）。
5. 节文档带 `path`（h3 节 = 所在 h2 的标题；h2 节与引言为空，只存储不入索引），
   `<mp-search>` 据此在结果里画「上位节 › 本节」面包屑。

## 6. 四纪律的落点（审计清单）

| 纪律 | 落点 |
|---|---|
| 确定性 | 声明序 = 一切顺序（注册合并、钩子调用、transform 链）；无优先级、无事件总线；transformBody / pageData 必须是 (body, entry) 的纯函数——要时间戳走 pageData 的 store 数据（如 git mtime），不准在 transform 里塞 |
| 死锁 | routes 钩子只在生成期产出静态文件；插件数据一律走 plugin-data（routes 目录外）；布局不可被插件触碰（layout 钩子 v0 不开） |
| 双路 | 钩子调用点全在共享层（content.ts / gen-routes.ts / content-modules.ts / applyContentChange）；Vite / Rspack 的 watcher 层只转发事件与执行失效 |
| 增量 | contentSynced 带变更集；pageData / transformBody 按 digest 缓存；transformBody 后必须重算有效 digest（否则毒化渲染缓存）；setData write-if-changed |

transformBody 缓存键推导：变换是纯函数 ⇒ 有效 digest = `generateDigest(entry.digest + 变换链插件名)`，
renderer 以有效 digest 为键——原始 digest 与变换后的缓存互不污染。

## 7. v0 明确不做的面（及理由）

| 裁掉 | 理由 | 重开条件 |
|---|---|---|
| layout 钩子 | 布局选择已是 frontmatter `layout:`（D5）；布局触碰直连死锁红线 | 主题系统落地 |
| renderers 注册面 | 只有 md 一个渲染器（YAGNI；content AGENTS 红线「ctx 按需加」） | 第二个渲染器（mdx / 纯 html）出现 |
| injectScript / head 面 | seo / analytics 需求真实但量小；先看 R2 三插件是否真撞上。as-built：站点级 `config.head[]`（HeadEntry）已落地——是 config 而非插件钩子，插件仍无 head 注入面 | 插件确需按页/按内容注入 head 时 |
| 拉取式惰性数据模块 | 当前只有 search 一个消费者 | search 的 dev 启动成本实测不可接受时 |
| buildEnd / postbuild 钩子 | 只有产物索引类方案（Pagefind：postbuild 爬 dist HTML）需要；dev 搜索是 MiniSearch 路线的既有优势，不为它开钩子 | 有人真的做 pagefind 类插件（槽位契约已留缝：实现 `mp-search` 槽位 + buildEnd 索引） |
| pageData 的 typegen | content.d.ts 不知插件字段；模板内可用但弱类型 | 首个 dogfood 痛点出现 |

## 8. spike 验证结果（2026-10-15，双路实测：markopack/Rspack + @marko/run/Vite，dev + build）

| # | 验证项 | 结果 |
|---|---|---|
| 1 | 含 `.` 路由段的命名 | ✅ `sitemap%2Exml+handler.mjs` → `/sitemap.xml`（两路 build 产物 + dev 均验证）。**根因**：`parseFlatRoute` 把 `.`（charCode 46=Directory）当扁平路由分隔符，字面点段必须转义；反引号（charCode 96=Escape）须**包住整个段**（``sitemap.`xml` `` 无效），且反引号路径被 Vite/rolldown 解析拒绝 ⇒ `%2E` 编码是唯一双路解 |
| 2 | 包装文件的动词发现 | ✅ 但两路机制**分歧**（spike 时）：Vite 路走 AST（`export { GET } from` 可见），markopack 路对源码跑正则（`routes.ts:139-160`，只认 `export (async )?function/const GET=`，re-export 形式不可见）⇒ 统一 `import * as h; export const GET = h.GET`；HandlerRoute 的 `verbs` 声明由 fallback 转正。**更新（2026-10-16）**：markopack `f99ddb6` 已把动词发现改为 AST export identifiers，分歧消除——显式 `verbs` 声明仍保留（确定性不依赖发现机制） |
| 3 | XML handler 的预渲染 | ✅ 两路都产出 `dist/*/sitemap.xml`。机制：static adapter 把**所有无参路由**（含 handler）列为爬取起点；非 HTML 200 且路径带扩展名 → 原样写盘。**边界**：无扩展名路径被爬虫跳过（`/sitemap` 不落盘）⇒ dot-path 命名是功能硬需求，非装饰 |
| 4 | 插件包 taglib 组件 | ✅ 两路（`<spike-search-box/>` 与直接导入都渲染）。两个前提：包必须出现在根 package.json 依赖里（发现机制 = 逐个**探测声明依赖**的 `<name>/marko.json`，不扫 node_modules 目录）；marko.json 必须显式 `"tags-dir": "./tags"`（`{}` 不触发目录扫描）。taglib 有进程内缓存，改 marko.json 需重启 dev |
| 5 | plugin-data 热更新 | ✅ 两路：编辑 `.markopress/plugin-data/*.js` → Rspack 原生 watcher / Vite 模块图，`/sitemap.xml` 即时反映新数据，routes 目录零文件事件（死锁纪律保持） |

**spike 逼出的两处修复（已落地）**：

1. **markopack `rspack/src/dev.ts`**：原先带扩展名的 URL 一律 sirv 静态优先、未命中直接 404——dev 下
   `/sitemap.xml` 永远到不了 router。改为 sirv 未命中落回 router（sirv 中间件的 next 回调）。已改 + 重建。
2. **markopress `markopress-plugin.ts` resolveId 垫片**：rolldown 对 routes 目录内 `+handler.*` 的
   （`%2E`/反引号）相对导入解析失败（页面能过是因为 `.marko` 走 @marko/vite 自有解析器）→ 插件把
   这类导入映射为绝对路径。build:vite 由必挂转全过。

**spike 遗物（R2 实现的种子）**：`gen-routes.ts` 的 SPIKE 块（= routes 钩子生成器的雏形）、
`.markopress/spike-plugins/` + `.markopress/plugin-data/`（= handlerModule 与 setData 产物样例）。
（spike 期的假包 `packages/mp-spike-search` 与其继任 `packages/plugin-search` 都已随 v0.1.0
并入引擎——taglib 写法参考 `packages/engine/tags/mp-search.marko`。）

## 9. 契约对照清单（走查逼出的要求 → 实现义务）

| # | 要求 | 条款 |
|---|---|---|
| 1 | search 全量索引不能拖慢 dev 启动 | contentSynced：build await、dev 后台，完成后失效产物模块 |
| 2 | 插件产出不得扰动 routes 目录 | 只准 plugin-data + 虚拟模块；路由文件仅生成期出现 |
| 3 | search / rss 的 render 不得双份渲染 | ctx.render = 共享渲染实例（digest 缓存复用） |
| 4 | 增量不可能没有变更集 | contentSynced 第二参数 ContentChange（undefined = 全量） |
| 5 | transform 后缓存不得毒化 | 有效 digest = digest(entry.digest + 变换链标识) |
| 6 | watcher 抖动 | setData / plugin-data 一律 write-if-changed；owner 差集清理随 generateRoutes 跑，删插件后不再残留 |
| 7 | sitemap URL 与实际路由不得漂移 | urlOf 从 gen-routes 的 routeFor 抽出共用 |
| 8 | 含扩展名路由双路可用 | 路径段 `%2E` 编码点号；包装 = `import * as h` + 逐动词 `export const GET = h.GET`（§8 #1/#2） |
| 9 | Vite 路插件路由可 build | markopress-plugin 的 resolveId 垫片常驻（§8 修复 2） |
| 10 | 插件包组件可被消费 | 包声明为依赖 + marko.json `"tags-dir"`（§8 #4）——插件文档的安装说明义务 |
| 11 | sitemap URL 集不得与路由表漂移 | 收集型消费走 routesGenerated（定稿路由表），不自行从 store 推导（E1 教训：并行推导会漂） |

---

推进顺序（对齐 plugin-plan R2）：~~本文件定稿（含 spike 验证）→ 实现装配 → sitemap / rss / search
三插件各一 PR → dogfood 本站 → 冻结 v0~~ —— **已全部完成**：装配层与三内置件在
`packages/engine/src/`，dogfood = `packages/site`（`.markopress/config.ts` 的 plugins 数组）。
