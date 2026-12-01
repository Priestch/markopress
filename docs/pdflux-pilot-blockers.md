# pdflux 试点：上游阻塞清单（markopress / markopack）

> 2026-11-09 晚整理自 pai-websites 复刻试点（源：paoding-officialweb/sites/pdflux，9 路由；
> 逐页工作原理与技术选型见 `pai-websites/docs/pdflux-analysis.md`）。单文件汇总当前**全部**
> 上游阻塞，按归属仓库分节，每项状态以当日代码核实为准；进展直接更新本文件。
> markopack 侧条目与 `markopack/docs/rspack-capability-exposure.md`（2026-11-09 反馈）呼应。

## 速览

| # | 阻塞 | 归属 | 影响 | 状态（2026-11-11 复核） |
|---|---|---|---|---|
| 1 | i18n 双模式设计（pdflux 运行时切换 / nanodoc 构建期双产物） | markopress | 高——卡着陆页文案抽取与 /en | **构建期半边 R1 已实现并合入 main**（2026-11-29，PR #4；docs/i18n-design.md：集合展开 + 渲染期 $global 推 locale；R2 SEO/体验补全、R3 留门项未做）。运行时半边维持 app 层路线 |
| 2 | dev proxy：实现 + 透传 + 本地链路 | markopack → markopress | 高——卡 /blog 本地开发 | **已解决并发版**：markopack 侧 0.5.0（2026-11-13）带 dev proxy 上 npm，markopress 已把 `link:` 切回 npm 依赖（当时 `^0.5.0`，commit cab6395；2026-12-01 起随 markopack 0.6.0 升到 `^0.6.0`；`config.dev.proxy` 仅 Rspack 主链路消费）。下文「不发版、先用本地代码」是当时的过渡决定，已失效 |
| 3 | Strapi loader `contentPath` 默认值 | markopress | 低——试点已用选项绕过 | **已修（2026-11-11 入库）**：默认改扁平形状 `content` / `medias`（生产实例 102 条实测）；组件包装形态显式传参——设计稿 §3 已记默认值修正 |
| 4 | CSS 管线配方（less 双侧 + bootstrap modifyVars + postcss） | markopress 文档（依赖 #2 本地链路） | 中——卡样式平移 | 对象形 server 合并已在 markopack 工作区可用 |
| 5 | 多环境矩阵配方（SITE_ENV × locale + assetPrefix CDN） | markopress 配方 | 中——卡上线对齐 | 大部分 app 层可解，求官方配方 |
| 6 | 用户自定义页 404 特例（pages/404.marko → 根 +404） | markopress | 中——卡源站「404=客户端跳首页」复刻 | **已入库（2026-11-10 修复、11-11 提交）**：userPageFileFor 404 特例 + 包装落 routes 根 + MergeResult.hasNotFoundPage → 根级差集清理；engine 测试覆盖。custom-pages-design.md §4.2 已补记 |
| 7 | 旁挂资产 digest 扫描不递归子目录（img/ 形态不级联失效） | markopress | 低——FAQ 图片基本不变，重启即愈 | **已修（2026-11-11 入库）**：entryDirsFor 改 subtreeDirs 递归（点前缀目录跳过），digest 折叠面与 watcher 归属同步放大（两处同面，防漏映射）；subtreeDirs 单测覆盖 |
| 8 | 用户自定义页嵌套 index 路由（pages/guide/index.marko → /guide） | markopress | 中——卡 /guide 重定向页 | **已入库（2026-11-11）**：userPageFileFor/scanUserPages 补 `/\/index$/` 剥离，与集合通道 routeIdFor 对齐；撞车（目录 index vs 显式同名页）merge 期 fail fast；专测 scan/merge 两面覆盖 |
| 9 | 内容配置指纹：schema 变更不失效 store（deltas #9 app 侧欠账） | markopress | 中——schema 加字段后旧数据带旧的剥离存活 | **已随 46bc488 提交（dev.proxy 批次，msg 未提 digest——2026-11-11 上游复核确认；content.ts 工作区无 diff）**。曾误记为 92ce4bc，已勘误 |
| 10 | md `![]()` 接管缺默认值配置面（width/quality/densities 只有管线常量） | markopress | 高——卡 pdflux guide 15 页切接管（源站是全局配置驱动普通 md 的机制） | **已入库（2026-11-11）+ pdflux 已切换**：`images.markdown` 对象形（boolean 兼容），见 §6 |
| 11 | 「点开原图」无等价物，接管后消费方无补救钩子 | markopress | 中——行为差异（gatsby-remark-images 默认包 `<a href=原图>`） | **已入库（同批）**：`<mp-image link>` 属性 + 接管默认进 #10 配置对象，见 §6 |
| 12 | srcset 不含原始宽度档（densities 封顶） | markopress | 低——与 gatsby 产物对齐时的噪音项 | **已入库（同批）**：densities 模式恒补 sourceWidth 档，见 §6 |
| 13 | 非 md 内容通路的图片解析 API（strapi html 字符串内嵌图） | markopress | 中——pdflux /log 形态；即 v2 设计留的 real-CMS touchstone | 见 §6 |
| 14 | adapter-static 爬虫把资源 `<a>` 当页面爬：404 噪音 + `xxx.png.html` 垃圾 404 文档 | markopack | 中——#11 link 落地后暴露（资产链接进页面 HTML 即触发） | **已修复（2026-11-11，markopack 工作区未提交）**：scheduleVisit 资源扩展名跳过 + 404 分支不写 404 文档 |
| 15 | 浏览器产物无跨 entry 共享 chunk：每路由自包含 entry，共享模块（marko runtime/theme/公共组件）逐 entry 复制 | markopack | 中——首访仍占优（2~3×），但站内二次导航每页全量重下、CDN 产物重复（pdflux 3.4MB vs 源站 ~1MB） | **已反馈（2026-11-11）**：`markopack/docs/cross-entry-shared-chunks.md`——实测数据（16 个 guide 页 CSS 同 contenthash 4beae23f）+ 源码定位（config.ts:229 只配 runtimeChunk 无 splitChunks；rspack 默认 chunks:'async' 不拆同步 entry）+ ready() 单实例不变量（cacheGroup 钉 runtime-tags）+ 验收标准 |

## 1. i18n：双模式设计缺口（markopress）

消费侧两种真实形态（同一源仓库产出，都得支持）：

- **pdflux（运行时模式）**：单构建产物。SSG 首帧中文 → 客户端 `navigator.language === 'zh-CN' ? 'zh' : 'en'` 切换（源用 react-intl）；另设独立静态英文页 `/en`（硬编码 locale）；`/` 的 SEO head 客户端按浏览器语言切换组件。要求：首帧即有译文（不闪）、切换不整页刷新。
- **nanodoc（构建期模式）**：`GATSBY_LOCALE=zh/en` 各构建一次，两套产物、两域名（nanodoc.ai / nanodoc.paodingai.com）；e2e 测试锁死构建期选语言（禁 navigator.language）；SEO 首帧即正确语言。

已定技术方向（2026-11-10 修订，pdflux-analysis §3.1）：**两模式分开定**。pdflux 运行时半边改为 **app 层先做**（`fluent-bundle` 的 FluentBundle/FluentResource + bundle 回退链 + 自定义函数，模型与 pdf.js genericl10n 同构；**不搬 fluent-dom 的 DOM overlay**——MutationObserver 改 DOM 与 Marko 6 resumability 抢节点），做完再评估上收；SSR 期按默认中文格式化（首帧有译文、零客户端 JS），切语言走 Marko 客户端组件 `<let>` locale 信号。nanodoc 构建期双产物半边仍待 markopress 设计（禁 navigator、首帧需译文）。消息内 HTML 按「拆条」先例处理，标记结构留模板。

缺口事实：engine 全量 grep 无 i18n/locale 能力（仅 localeCompare 排序用途，2026-11-09 核实）。

需要 markopress 给的：

1. 设计文档（catalog 装配位置——config.ts？构建期 locale 维度怎么进 dev/build；双产物输出布局与路由/deploy 的衔接）；
2. 运行时切换在 Marko resumability 下的形态（locale 信号 + 组件级重渲染边界，避免整页 reload / hydration 冲突）；
3. SEO head 联动（`<html lang>`、title/description 按 locale）。

排期建议：pdflux 运行时半边优先（试点着陆页可先中文硬编码不被卡死）；nanodoc 构建期半边在第二站开工前落地即可。

## 2. dev proxy 交付链（markopack → markopress）

反馈文档：`markopack/docs/rspack-capability-exposure.md`（四项 ask：`dev({proxy})`、对象形 server 侧合并、不变量护栏文档化、`dev({headers})`/define 配方）。

进展事实（2026-11-09 晚核实于 markopack 工作区，**未提交**改动）：

- `packages/rspack/src/dev.ts`：`dev({ proxy, headers })` 完整实现——http-proxy-middleware（package.json 已见 `^3.0.10`）；段边界前缀匹配（`/api/v1` 不误伤 `/api/v10`）；`bypass` 三态（false 跳过 / 字符串改写为本地处理 / undefined 放行代理）；ws；与 SSE reload 包装组合（代理响应不注入 reload 脚本）。
- `packages/rspack/src/user-config.ts` + `index.ts`：对象形 rspack.config 的 **server 侧安全子集合并**（`SERVER_MERGE_KEYS = module/resolve/builtins/devtool/stats`；css 规则自动改写 `asset/source` 适配 SSR——less-loader 双侧正是试点要的）+ `resolve.alias` 深合并 / extensions 去重 + `assertManagedInvariants` 护栏（customize() 末尾校验，越界 fail fast）。

四项 ask 已一一对应实现；markopack 另有 changeset（`@markopack/rspack: minor`）、`test:dev-proxy` 回归脚本、README Managed invariants / DefinePlugin 配方。

**2026-11-10 更新：markopress 透传已落地，本地源码链路跑通**——`MarkoPressConfig.dev.proxy`（类型复用 markopack `DevProxyConfig`）→ `SyncedContent.dev` → `rspack-dev.ts` 的 `dev({ proxy })`；engine 依赖 `link:` 指向 `/home/gp/Enter/markopack/packages/rspack`（绝对路径绕 pnpm 12 悬空链接坑）；pdflux `.markopress/config.ts` 声明 `/api/v1`、`/crm`、`/webtool` 三条挂载。实跑验收：`/api/v1/user/info` 经 dev server → 后端 401 JSON 与直连一致、`/api/v10/*` 落本地 404（段边界）、代理响应无 reload 注入、`build:pdflux` 通过（dev 配置不进产物）。

**当前决定（用户 2026-11-10 拍板）：不提交、不发版，先用本地代码，升级后面再说**。（已失效：
markopack 0.5.0 发版后 markopress 已切回 npm 依赖，见速览 #2。）两仓库改动保留在工作区；markopack 源码改动后须先在其内 `pnpm build` 重编 dist（markopress 侧无需重装）。

**升级触发条件（已全部执行）**：markopack 提交 + 消费 changeset 发版（当时 npm 0.4.0；0.5.0 于 2026-11-13 发布）、markopress 把 `link:` 切回 npm 新版本（cab6395）、远端推送。

影响：试点 `/blog` 本地开发已可写真 API 组件（test 后端 `/api/v1/blog` 本身返回 404，组件需容错空态）；生产同源不受影响。

## 3. Strapi loader `contentPath` 默认值（markopress）

事实：loader 默认 `contentPath: 'content.content'`（取自 graphql 组件形状的推断）；真实 REST v4（pdflux-changelog）的 `content` 是扁平 Rich Text 字符串。试点以 `contentPath: 'content'` 选项绕过，工作正常（生产实例 102 条全量拉取验证）。

Ask：默认值改为 `'content'`，或在 `strapi-loader-design.md` 显著标注两种形状与选择方法。

## 4. CSS 管线配方（markopress 文档；依赖 #2 发版）

源站样式体系：bootstrap 5 LESS（`theme.js` modifyVars 注入品牌变量）+ 站点 `index.less` + postcss-preset-env；SVG 经 gatsby-plugin-react-svg 转 React 组件。

试点选型（pdflux-analysis §3）：保留 bootstrap 纯 CSS（类名是 HTML 约定）+ rspack `less-loader` 双侧。#2 的 SERVER_MERGE_KEYS 合并现已在本地 `link:` 链路可用（发版后同样成立），对象形 rspack.config 挂 less-loader 即可双侧生效（server 侧 css 规则自动改写 asset/source，SSR 不再无样式）；实际配方待在 pdflux 样式平移时验证。

Ask（markopress）：官方配方文档——`.markopress` 站点怎么接 less（loader 挂载点：站点根 `rspack.config.ts`？）、modifyVars 怎么传（less-loader options）、postcss 怎么串。若做成一等 config 键更佳。

## 5. 多环境矩阵配方（markopress）

源站矩阵：`SITE_ENV ∈ {test, staging, prod}` × `{默认 en, -cn}`（pdflux 无 cn 变体，nanodoc 有）；`.env.<env>` 注入 `GATSBY_*`（产品 URL / GTM / SKILL_URL）；产物 assetPrefix → `https://cdn.paodingai.com/<site>`；CI gzipper gzip+zstd 双压缩。

现状事实：markopress engine 无 publicPath/assetPrefix 处理；markopack `packages/rspack/src/config.ts:255` 硬编码 `publicPath: "/"`（2026-11-09 核实）。

试点判断：大部分 app 层可解——env 注入（scripts 已用 `--env-file-if-exists`）+ `builtins.define`（函数形通道已有）+ `output.publicPath` 覆盖（对象形可替换）+ 部署层压缩。但求 markopress 官方配方一节（「环境变量与多环境构建」），避免每站重复摸索；若有内置 assetPrefix/asset 基址能力则优先用内置。

## 6. images v2 反馈（2026-11-11，pdflux 图片通路评估，#10–#13）

背景：pdflux 复刻评估「guide md 图能否从静态收获（线上 CDN URL 冻结）切到 mp-image 接管」。
机制对位结论：v2 与 gatsby-remark-images 机制同构（构建期衍生 + 站点级一次性配置 +
普通 `![]()`），wrapper 观感（650 封顶/边框/居中）可由站点 CSS 平移；真正缺的是下面四件。

### #10 md 接管缺默认值配置面（高）——**已入库（2026-11-11）**

实现：`ImagesMarkdownDefaults`（plugins.ts）——`images.markdown` 接受对象（boolean 向后
兼容），并入接管 attrs 作缺省（md 自带 src/alt/title 与显式 `<mp-image>` tag 永远优先）；
进 attrs ⇒ resolveCache 键随配置换键，不命中旧产物。**pdflux 已按此切换**（guide 15 页 +
FAQ）：width 650 / quality 100 / densities `0.25,0.5,1,1.5,2` / link true → srcset
163/325/650/975/1300 + 源宽档，与线上 gatsby fluid 断点一致（原验收标准达成）；测试 +4
（images.test.ts 27/27）。附带修正（同批）：md 独立图片段的 `<p>` 包装整段替换——产物是
块级 `<div>`，嵌 p 非法（浏览器劈开 p、遗留空段双份边距）；gatsby-remark-images 在
mdast 层同款行为。原反馈存档：

- 现状：`images.markdown` 仅 boolean（images.ts:343）；接管 attrs 只有 `{src, alt, title?}`
  （images.ts:384-389），layout/quality/width/densities 全落管线常量
  （responsive/80/blur，images.ts:34,561,566）——设计文档自述「要调参写 `<mp-image>` tag」。
- 为什么不够：源站机制 = gatsby-remark-images **全局配置一次**（quality:100 + wrapperStyle +
  maxWidth 650），md 保持普通 `![]()`。接管常量下 displayWidth=原图宽（如 1328）→ 渲染宽度
  直接错（线上 650 封顶）；把 md 改写成 `<mp-image width=650>` 则内容文件与源仓库持续漂移
  （每次内容同步重改一遍）。

### #11 「点开原图」无等价物（中）——**已入库（同批）**

实现：`<mp-image link>` 属性（`link="false"` 显式关）+ 接管默认 `link: true`（进 #10 配置
对象）；产物在容器内包 `<a class="mp-image-link" href={原图} style="display:block"
target="_blank" rel="noopener">`——原图即管线拷贝的原名文件，URL 现成；gif/svg 直通分支
同包。连带暴露 markopack 爬虫问题 → **#14**（资产 `<a>` 被当页面爬，产 `xxx.png.html`
404 文档；已在 markopack 工作区修复）。原反馈存档：

- 现状：gatsby-remark-images 默认把图包进 `<a href=原图 target=_blank rel=noopener>`；
  mp-image 无对应属性。关键：**接管注入的 DOM 在消费方模板里没有注入点**，站点想自行包
  `<a>` 也做不到——只能上游做。

### #12 srcset 不含原始宽度档（低）——**已入库（同批）**

实现：densities 模式 `widths.add(sourceWidth)`（Set 去重）——gatsby fluid 的
presentationWidth 同款。pdflux 验收：login 尾档 1328w、translate 1920w、FAQ 图 1540w，
与线上一致。原反馈存档：

- 现状：densities 模式封顶 sourceWidth（images.ts:431-438），原图只作 src 兜底不进 srcset；
  gatsby fluid 恒含 presentationWidth。
- 场景：原图 1328 > 2×650=1300 → 高 DPR 屏拿 1300 变体而非 1328 原图（亚百分点差，视觉
  无感；但与 gatsby 产物逐项对齐时是噪音）。

### #13 非 md 内容通路的图片解析 API（中；即 v2 留的 real-CMS touchstone）

- 现状：pdflux /log 内容 = strapi 取回的 html 字符串，图片（远程 strapi URL）嵌在段落中段
  ——md 接管不经过；页面侧 `<mp-image>` 组件无法插进 `$!{html}` 字符串中段。
- 问题：`resolveImageTagHtml` 目前是 engine 内部导出（mp-image.marko 的 server import 在用），
  站点层纯 ts 变换（log-html.ts 形态）调它算不算受支持面，无文档口径。
- 建议二选一：公开为 app 可调 API（异步 html→html，远程图走 domains 授权 + HTTP 缓存，
  正好一次验完 T1 remote 管线）；或文档明确「仅组件/tag 通道受支持」，/log 形态记为边界。
  v2 设计文档留的「pdflux /log real-CMS touchstone」即此项。

## 附：app 层已定、无需上游的项（备忘）

- guide 派生页外壳 = **站点内主题包**（.markopress/theme/ + config.theme 指过去；link: 相对路径挂 site deps）。mp-layout/mp-page 两槽位即 Operation 外壳；主题包内模板对 site 组件用相对 import（taglib 发现不跨包，lasso-package-root 就近主题包自己的 package.json——`<mp-head-entries>` 靠主题包声明 theme-base 依赖）。2026-11-11 已验证：16 页字节级 + 几何全对；
- guide/FAQ 图片通路（2026-11-11 切换）：静态收获（guide-images.ts 线上 CDN URL 冻结）已废，
  改 config.images.markdown 对象形接管（#10/#11/#12 落地后）；md 与源仓库保持字节一致。
  观感平移在 guide-content.scss / plugin.scss 的 `.mp-image` 作用域（**含
  `max-width:100%!important`**——源 gatsby wrapperStyle 同款覆盖，实际显示宽 = 列宽）。
  已知偏差：线上宽高比 = gatsby 163 最小变体高度的整数取整（±0.5px@163 放大 ~5.7×），
  本地恒用原图真比例（图不变形），单图盒高差 ±2.5px——按「渲染级」标准接受；
- nginx 尾斜杠：源 301 裸→斜杠、marko-run 302 斜杠→裸，上线 nginx 不得沿用源规则（环）；

- /m 双路由 → 响应式单页（media query + matchMedia；上线时源站 nginx UA 302 规则移除/改 301，部署层处理）；
- XGPlayer 保留：Marko 组件 onMount poster 门控 + IntersectionObserver(0.8) + destroy 清理；`xgplayer/dist/index.min.css` import 链待验证，失败兜底 head link；
- axios → fetch 薄封装（envelope `{status:'ok', data}` 语义照搬）；
- react-bootstrap 组件 → bootstrap 纯 CSS + Marko 手写等价结构；react-highlight → md 管线 shiki；
- GTM/Clarity → markopress 站点级 head 注入（4b2604d 已有）；
- /404 客户端 redirect → `+404` 页 onMount 处理（小坑：markopress 404 是渲染型）。

## 2026-11-11：guide 集合数据烤进 client chunk（585.js，体积 ask 非功能 blocker）

现象（rsdoctor 1.6.5 归因 + 产物字节核查，pdflux 试点）：guide 各页共享的
`585.js`（36K raw/13K gz）磁盘内容 **89% 是 15 个 guide 页的 vcontent html 段**
（27,362 chars，`id:"basic",slug:…,data:{…},segments:[{type:"html",html:'…'}]`
形态；源码归因 = `operation-nav.marko` 编译产物 46.2K src + 15×vcontent 模块）。
该 chunk 被**每个 guide 页的 entry 引用**，即每次进 guide（含从别的 guide 页二跳）
都重新下载这 13K gz——而 resumability 下同样的内容已经内联在 SSR HTML 里，
client 在用户不触发交互时根本不需要它。

推断链路：collection/vcontent 数据模块（站点 `.markopress/vcontent/guide/*.js`
或其 virtual module）没有区分 server-only 与 client 通道，浏览器构建把全部
html 段打进了共享 chunk。#15（entry 去重）已消 entry 级 JS 重复，这是同一
主题的残留：**数据应只进 server bundle，client 只需要组件模板**。

ask：markopress/markopack 的 browser 构建侧不打包（或 tree-shake 掉）
collection 数据模块的 html segments——可能的做法是 vcontent 虚拟模块按
`side === "browser"` 拆分导出，或把 html 段从共享 chunk 挪到仅 SSR 引用。
pdflux 侧 16 页 guide 二跳可各省 13K gz。数字与归因细节：
`pai-websites/docs/pdflux-analysis.md` §3.7。

## 2026-11-13：content 契约作者面 + 纯数据 entry（chatdoc blog 首例，已修未提交）

> **2026-11-30 复核**：下文三批（契约作者面 / `config.ssg.urls` / strapi `fields`）当时标的
> 「已修未提交」「已落地未提交」均已入库（2026-11-12 的 d78a6f9、64ac1a2 等提交）并随
> markopress 0.1.1 起发布；文中测试计数为当日值（复核当日全量 241）。另一条 as-built 边界：
> `config.ssg.urls` 只接在 Rspack 主链路（`rspack-build.ts`），Vite 对照路径的
> `vite.config.ts` 仍裸调 `staticAdapter()`，参数路由在对照路径上不产页面。

chatdoc 系 blog 迁移（CRM REST 源）牵出的两个上游项，当日已在 markopress
工作区落地（**未提交**，与 dev-proxy 批次同策略）：

1. **契约作者面**（原 §5-1 预测"generic REST loader"的方向修正）：契约层本就是
   插件设计，缺的是公开承诺——`defineLoader`（identity+形状校验，defineCollection
   共用）、根出口导出 Loader/LoaderContext/DataStore/MetaStore/EntryType 类型、
   补写欠账的 `packages/engine/CONTRACT.md`（注释一直在引用、文件不存在）、
   用户向指南 `docs/custom-loaders.md`。不做 generic REST loader（产品端点形状
   特化，Loader 契约才是正确扩展点，Astro 同构决策）。首个消费者 =
   `pai-websites/packages/chatdoc-crm`（chatdoc 主站 source=15 / studio source=28）。
2. **纯数据 entry 拒收 bug**：契约 body 可选，但 content-modules 的
   renderContentModule 对无 body entry 抛 `no renderer for contentType undefined`
   ——分类表（无正文集合）暴露；已修（body-less → segments/headings 空数组、
   pageData 链照跑；有 body 但 contentType 无渲染器仍 fail fast）+ 2 回归用例。
   引擎 178 测试全绿。站点侧实测：CRM md 图被 images 管线完整接管（365/730/1460
   webp q50），digest 二次构建 0 重写。

## 2026-11-13（第二批）：config.ssg.urls——参数路由的静态枚举（已落地未提交）

chatdoc blog 详情路由 stub 实测（`pages/blog/$slug.marko` 用户页）牵出的上游
缺口，当日已在 markopress 工作区落地（**未提交**，同批策略）：

- **缺口**：marko-run 原生参数段（`$slug`/`$$rest`）经用户页通道本身全通——
  validateSegment 不禁 `$`、wrapper 正常生成、dev 实时匹配、`$global.params`
  取参（Marko 6 约定，薄包装不拦截）——但 **build 侧产物为空**：adapter-static
  爬虫只跟 `<a>` 链接，链接可达性 ≠ 全量内容，25 篇文章一个页面都不产。
  adapter-static 早有 `Options.urls`（数组/收 routes 的函数），markopress 的
  rspack-build.ts `staticAdapter()` 裸调没接线。
- **落地**：`config.ssg.urls`（数组直传 / 函数收 `{ routes, collections }`——
  collections 是 **sync 后的集合条目快照**，route:false 集合派生详情路径不用
  二次拉远端；快照只含 id/slug/data，body 不进）。落点：`src/ssg.ts`（纯函数
  snapshotCollections + ssgAdapterOptions，routes 形状归一）、
  MarkoPressConfig.ssg（plugins.ts）、SyncedContent.ssg（content.ts）、
  rspack-build.ts 接 `staticAdapter(options)`。6 个单测，引擎 184 全绿。
  首个消费者 = chatdoc 主站（`/blog/${slug}` 25 条），实测 build 爬取
  27 = index + 25 blog + 404，`dist/server/public/blog/*.html` 全出、SSR 期
  params 注入正确。
- **顺带发现的 adapter-static 边角（未修，仅记录）**：末段为 `200` 的 URL
  （本文源恰好有一篇测试文章 slugify 后是 "200"）与兜底页文件名 `200.html`
  同名——实测文章页赢（后写覆盖），兜底丢失未观察到功能损害；`404` 同理。
  test 数据怪癖，真实内容不会踩；若要修应在 adapter-static 侧（兜底改名或
  冲突告警）。

## 2026-11-13（第三批）：strapi loader `fields` 额外字段投影（已落地未提交）

chatdoc 主站 guide 迁移牵出：loader 的 data 映射写死 pdflux-changelog 形状
（title/publishAt/medias/frontmatter），chatdoc-guide 的 type/order/parents/seo
全部进不了 store（站点 schema 声明了也没用——loader 侧就没传）。

- **落地**：`StrapiOptions.fields?: string[]`——REST row 顶层字段名清单，摊平
  v4 包装（unwrapAttributes∘unwrapData，关系 {data:{id,attributes}} → {id,…}，
  与 gatsby-source-strapi 节点形状同构）后原样进 data；形状由站点 zod schema
  把关（z.object 默认 strip）。默认集不变（pdflux 零影响）。首个消费者 =
  chatdoc guide（fields: type/order/parents/seo，URL 派生依赖 parents 链 +
  order 排序）。
- 测试 +2（投影摊平/strip、未传 fields 默认集不变），引擎 186 全绿。

## 2026-11-30：下游反馈第二批（C1–H1）

下游转来的六条反馈，当日逐项在隔离夹具实跑核实（HEAD 7d19630 = markopress@0.3.0）：
**六项全部存在**。一项一议（方案对齐 → 评估 → 修复），状态随修随更。

| # | 反馈 | 根因 | 状态 |
|---|---|---|---|
| C1 | `search()` 对 data-only 集合报错，阻塞 ⌘K | `ctx.render` 对无 body entry 抛错（11-13 只修了页面模块那处），search 整轮中止且 build 仍 exit 0；全量轮失败后 `index` 留下空壳，后续增量把残缺索引当完整产物写出去 | **已修**：`ctx.render` 无 body 返回空结果（判定抽到 `src/entry-render.ts`，两处共用）+ search 全量轮「建完再提交」；dogfood 改回 `search()` |
| D1 | 插件失败不阻断 build | `runContentSynced` 逐插件吞错；与本文档 §4「build 硬失败」相反 | **已修**：按 MARKOPRESS_PHASE 分流——build 首个失败即硬失败（报错带插件名 + cause），dev 维持日志降级；串行链存活（下一轮照常） |
| E1 | sitemap 不含自定义页 | 只遍历集合 × urlOf；`/404` 反而被收进去 | **已修**：新增 `routesGenerated` 钩子（generateRoutes 末尾带三来源定稿路由表通知插件），sitemap 改收集型消费（挡 plugin handler/参数模式串/`/404`）；rss 的 `/404` 一并挡掉 |
| F1 | 自定义页拿不到插件槽位 | 槽位接线只在 `_content/+layout.marko`；404 包装同样没接 | **已修（临时方案，站级默认/组件形态另议）**：页面 `export const mpLayout = true / "./shell.marko"` opt-in 外壳——gen 期静态读源码（注释/模板串感知，非字面量 fail fast；`mp` 导出前缀为引擎保留），dev 编辑即批末重生成包装；Layout 调用形状收敛 `src/layout-shape.ts` 唯一事实源（组 layout / 404 / 用户包装三处消费 + 一致性测试），404 槽位遗漏一并修，契约变更须在 changeset 单列（release.md） |
| G1 | 撤掉插件后 `plugin-data/` 不清理 | `writePluginData` 只写不删（是 D1「静默上旧数据」的前提）；改为首行 owner 标记 + generateRoutes 末尾差集清理（无标记老文件也删） | 已修 |
| H1 | 两处文档对 taglib 发现机制描述相反 | 探测只认模板就近 package 的 deps/peer/dev，不跨包；已统一 5 处错误说法（AGENTS-themes.md / background.md ×2 / plugin-design.md / gen-routes.ts），以「内置主题在 engine 包内直接可见、外部主题须自行声明依赖或显式 import」为准 | 已修 |

清单外、同批发现（发布面，**已修——`6c96973` 并入本批 PR**）：npm `markopress@0.3.0` 的
`tags/mp-search.marko` 动态 import `../src/builtins/search-options.ts`、
`tags/mp-image.marko` server import `../src/images.ts`，而发布包 `files` 不含 `src`
（tarball 已确认）。发布形态下搜索面板永远「索引尚未就绪」（build 绿——rspack 把解析
失败的动态 import 换成抛错桩，被 `loadEngine` 的 catch 吃掉）；动态 src 的 `<mp-image>`
直接 Module not found。`docs/release.md` 的冒烟配置不带插件/图片，测不出。
修法 = tags 经 `virtual:mp/engine/<rel>` 前缀引用引擎模块，`engineFile()`（src/paths.ts）
按运行形态解析（workspace = src/*.ts，npm = dist/*.js），双后端各自解析该前缀；
守护测试 `tests/engine-modules.test.ts`（模拟安装形态打包 + 死桩 grep）。
