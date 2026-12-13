// markopress 路由生成器 —— 数据源是 content store（不再扫文件）。
//
// 生成物（@marko/run 经 routesDir 原样消费；树形 = custom-pages-design §4.2：
// 根目录不放 layout——主题外壳住 _content/ 只包派生页，用户页住 _pages/ 默认裸）：
//   .markopress/routes/_content/+layout.marko      主题外壳：<mp-layout> 槽位（import site.json）
//   .markopress/routes/_content/<name>+page.marko  极小包装：<mp-page> 槽位（虚拟模块 + page-nav）
//   .markopress/routes/+404.marko          内容驱动 404（根特例；根无 layout ⇒ 包装内显式包 Layout）
//   .markopress/routes/_pages/<user>+page.marko    用户页薄包装（user-pages.ts，显式 import pages/ 真身）
//   .markopress/site.json                 站点数据模块（site/style/nav/head/tree/flat；变化走模块图）
//                                            单语言站配了 config.lang 多一个 lang；i18n 站点多
//                                            defaultLocale/locales[<code>]/alternates
//   .markopress/page-nav.js               静态邻居助手（生成一次，永不变化）
//   .markopress/i18n.js                   静态语言助手（仅 i18n 站点；渲染期从 $global.url 推导语言）
//   .markopress/urls.json                 SSG 显式 URL 清单（未来带参数路由用）
//
// 主题槽位契约（docs/research/themes.md §9）：生成器只写死 <mp-layout>/<mp-page> tag 名，
// 实现由主题包提供（内置主题在 engine 包内直接可见；外部主题走显式 import 绑定，
// 见 AGENTS-themes.md）——数据面与实现面解耦。
// md 内容编辑 ⇒ 模板不变（write-if-changed 全跳过）⇒ routes 目录零文件事件；
// slug 增/删 ⇒ 单个 +page.marko 事件 + site.json 重写（模块图失效，非 routes 目录文件事件）。
// prev/next 走 site.json 的 flat 序（跨文件数据不能进 per-entry digest 缓存的虚拟模块，
// 否则重排后邻居过期；真实文件 + 模块图失效是零新机制的正确解）。
// i18n（docs/i18n-design.md §4.3）：路由/文件名经既有 routeIdFor/pageFileFor 自动出语言前缀，
// 生成器主循环零特殊分支；分语言建树在 buildSiteData——一棵树只装一种语言的页面。
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { prependBase } from "@markopack/core/utils/base";
import { dirname, join, relative } from "node:path";
import type { CollectionConfig, DataEntry } from "./content/index.ts";
import { ensureSynced } from "./content.ts";
import { slotBodyLines, themeLayoutParts } from "./layout-shape.ts";
import {
  alternatesFor,
  type AlternatePair,
  type CollectionLocale,
  I18N_HELPER_SOURCE,
  userPageLocale,
} from "./i18n.ts";
import { PAGES_DIR, ROOT } from "./paths.ts";
import {
  handlerRouteFileFor,
  handlerWrapperSource,
  type HeadEntry,
  type I18nSettings,
  prunePluginData,
  routeFor,
  routeIdFor,
  runRoutesGenerated,
  type RouteInfo,
  type ThemeOptions,
} from "./plugins.ts";
import { buildSidebar, type Sidebar, type SidebarEntryInput, type SidebarNode } from "./sidebar.ts";
import { mergeUserPages, scanUserPages, type TakenRoutes } from "./user-pages.ts";

export const ROUTES_DIR = join(ROOT, ".markopress", "routes");
export const SITE_FILE = join(ROOT, ".markopress", "site.json");
/** @deprecated 兼容旧名：曾叫 sidebar.json（名不副实后改名——site/style/nav/head 都住这） */
export const SIDEBAR_FILE = SITE_FILE;
const PAGE_NAV_FILE = join(ROOT, ".markopress", "page-nav.js");
const I18N_FILE = join(ROOT, ".markopress", "i18n.js");
const URLS_FILE = join(ROOT, ".markopress", "urls.json");

/** entry id（可含 route.prefix 前缀）→ 扁平路由文件名：index → +page.marko；
 *  a/b → a.b+page.marko；尾段 index 折叠（guide/index → guide+page.marko = /guide，
 *  带前缀集合的着陆页；与 routeFor 同规则）。导出供测试。 */
export function pageFileFor(id: string): string {
  // id "404" → 特殊路由文件（marko-run 约定：根目录 +404 后缀 = NotFound 页，
  // 未知路由由 router 渲染它并回 404 状态；adapter 爬取经 notFoundPath 落 404.html）
  if (id === "404") return "+404.marko";
  const routeId = id === "index" ? "" : id.replace(/\/index$/, "");
  return routeId === "" ? "+page.marko" : `${routeId.replaceAll("/", ".")}+page.marko`;
}

/** 路由表投影（store 条目 → 页面）：侧边栏 / prev-next / urls.json / 标题补写 / 配对表的共同输入 */
export interface PageProjection {
  collection: string;
  /** store id（相对集合 base 的路径，不含 route.prefix）：虚拟模块 import + 侧边栏分组 */
  id: string;
  /** 用户声明的集合名（i18n 展开名 docs@zh 的基名 docs；无 i18n = collection）——侧边栏成员判定与跨语言配对的键 */
  base: string;
  /** 语言 code（i18n 集合展开；无 i18n = undefined）——分语言建树 / prev-next 的分组键 */
  locale?: string;
  /** 派生路由文件名（_content/ 下） */
  file: string;
  /** 页面 URL（含 route.prefix，i18n 下语言前缀也是它的一部分）：侧边栏 href / prev-next / urls.json / 标题补写同源 */
  route: string;
  title: string;
  order?: number;
  date?: string;
  description?: string;
}

/**
 * 集合条目 → 路由表投影（导出供测试）。
 *   route: false（strapi 等远端列表集合）⇒ null：不产 per-entry 路由——消费走集合级
 *   数据模块 virtual:mp/collection/<name>；sidebar/urls/prev-next 由 pages 派生 ⇒ 自动排除。
 *   route.prefix（集合级路由前缀）拼在 entry id 前成为 route id——只有文件名/URL
 *   （file/route）由它派生；store id 原样保留（虚拟模块 import、侧边栏分组用它）。
 *   404+前缀在 routeIdFor fail fast（根特例文件名）。
 *   locale：i18n 集合展开的语言归属（SyncedContent.collectionLocales）；展开集合的
 *   route.prefix 已含语言前缀，这里对路由零特殊处理。
 */
export function projectPage(
  collection: string,
  route: CollectionConfig["route"],
  entry: DataEntry,
  locale?: CollectionLocale,
): PageProjection | null {
  if (route === false) return null;
  const routeId = routeIdFor(route?.prefix, entry.id);
  // 惯例字段视图：title/order/date/description 是各集合 zod schema 的可选面
  // （data 静态类型随具体 schema 推导，这里按约定读取——rss/侧边栏/标题补写共用）
  const data = entry.data as {
    title: string;
    order?: number;
    date?: unknown;
    description?: string;
  };
  return {
    collection,
    id: entry.id,
    base: locale?.baseName ?? collection,
    ...(locale ? { locale: locale.locale } : {}),
    file: pageFileFor(routeId),
    route: routeFor(routeId),
    title: data.title,
    order: data.order,
    date: data.date instanceof Date ? data.date.toISOString() : typeof data.date === "string" ? data.date : undefined,
    description: data.description,
  };
}

/**
 * 路由表投影 → 侧边栏输入：**结构按 store id、链接按 route**。侧边栏是内容目录的投影，
 * route.prefix 只改链接不改结构——喂 route id 会让带前缀的集合多出一层分组（分语言
 * 集合的侧边栏就不再与默认语言同形）；只喂 store id 则链接丢前缀、prev-next 查不到邻居。
 */
export function sidebarEntries(pages: Array<PageProjection>): Array<SidebarEntryInput> {
  return pages.map(({ collection, id, route, title, order, date, description }) => ({
    collection,
    id,
    route,
    title,
    order,
    date,
    description,
  }));
}

/** dir = 包装所在目录（"_content" = 派生内容组，"" = routes 根）：相对 import 深度随之处变。
 *  locale：i18n 下该页的语言——prev-next 邻居限制在本语言的 flat 序内；单语言站保持
 *  neighbors(route) / site.flat 的原形（生成物逐字节不变）。导出供测试。 */
export function pageTemplate(
  theme: { dir: string; tagsDir: string },
  collection: string,
  id: string,
  route: string,
  locale?: string,
  dir = "_content",
): string {
  // 主题组件显式 import（确定性绑定）：多主题共存安装时 taglib 全局发现会撞名
  // （site 同时装 theme-docs/theme-blog 即触发），import 是唯一消歧手段
  const pageTag = relative(join(ROUTES_DIR, dir), join(theme.dir, theme.tagsDir, "mp-page.marko")).replaceAll("\\", "/");
  const up = dir === "" ? ".." : "../..";
  const flat = locale ? `site.locales[${JSON.stringify(locale)}].flat` : "site.flat";
  const nav = locale ? `neighbors("${route}", ${flat})` : `neighbors("${route}")`;
  return [
    `import { data, segments, headings } from "virtual:mp/content/${collection}/${id}"`,
    `import { neighbors } from "${up}/page-nav.js"`,
    `import site from "${up}/site.json"`,
    `import Page from "${pageTag}"`,
    ``,
    `<Page page={ data, segments, headings } nav=${nav} flat=${flat}/>`,
    ``,
  ].join("\n");
}

/** 内容驱动 404（根特例）：marko-run 约定根目录无前缀 +404 才是 NotFound 页（带前缀
 *  会被解析成路径段失去 special 身份）。根目录不放 layout（§4.2）⇒ 外壳在包装内
 *  显式包——调用形状同 layoutTemplate，Page 作为 Layout 的直接 body 子节点即
 *  input.content（@marko/compiler ≥5.43 拒绝 <@content> 属性标签：content 与
 *  body content 语义冲突，只能写成 body）。
 *  i18n：404 正文只有默认语言一份，外壳（侧边栏/语言/站名）跟随请求 URL——未知 URL
 *  /zh/xxx 经 router 渲染时 $global.url 含 /zh 前缀，与布局同一条推导。导出供测试。 */
export function notFoundTemplate(
  theme: { dir: string; tagsDir: string },
  collection: string,
  i18n?: I18nSettings,
  slots: Array<string> = [],
): string {
  // Layout 调用形状（props/槽位）走 layout-shape 唯一事实源——与 _content 组 layout、
  // mpPage 用户页包装三处一致（tests 兜底）。F1 修复补上槽位：404 此前是唯一
  // 没接插件 UI 的外壳页。
  const parts = themeLayoutParts(theme, ROUTES_DIR, dirname(ROUTES_DIR), i18n, "body");
  const base = relative(ROUTES_DIR, join(theme.dir, theme.tagsDir)).replaceAll("\\", "/");
  return [
    `import { data, segments, headings } from "virtual:mp/content/${collection}/404"`,
    `import { neighbors } from "../page-nav.js"`,
    parts.siteImport,
    ...(parts.i18nImport ? [parts.i18nImport] : []),
    `import Page from "${base}/mp-page.marko"`,
    parts.layoutImport,
    ``,
    ...parts.prelude,
    parts.open,
    `  <Page page={ data, segments, headings } nav=neighbors("/404"${i18n ? ", site.locales[locale].flat" : ""}) flat=${i18n ? "site.locales[locale].flat" : "site.flat"}/>`,
    ...slotBodyLines(slots),
    parts.close,
    ``,
  ].join("\n");
}

// 布局刻意静态：站点数据走 ../site.json 模块 import（非 routes 目录文件事件）。
// 「新增 page + 修改 layout 同一 watcher 批次」会触发 marko-run dev server 竞态
// 死锁（docs/spike-notes.md）——布局内容恒定 + write-if-changed ⇒ 永不重写。
// 唯一变量是功能槽位接线（slots 集变化 ⇔ config 变化 ⇔ resetSynced 全量重建路径，
// 与 md 编辑批次无关，死锁纪律不受影响）。
//
// 槽位接线：插件声明 slots: ["mp-search"] ⇒ 生成 <@search><mp-search/></@search> 属性体。
// 必须由生成器 gating——Marko 对未知 tag 是硬错误（无「空元素透传」），且 taglib 依赖探测
// 从模板就近 package.json 出发（lasso-package-root），主题包内看不到 app 依赖里的插件 taglib；
// 生成物在 .markopress/ 下，就近 root = app 根 ⇒ 探测命中（与 <mp-layout> 的发现同机制）。
//
// i18n（决策 G）：语言在**渲染期**从 $global.url.pathname 推导（<const/locale = localeOf(…)>），
// 布局文件本身仍然静态——marko-run 无 head 通道，页面数据上不去布局，但布局能自己算；
// dev（真实请求）与 SSG（逐 URL 渲染）同一条代码路径。传给主题的 site/tree/lang/home/
// languages 都是「当前语言的数据」（mp-layout 契约扩展，AGENTS-themes.md）。导出供测试。
export function layoutTemplate(
  theme: { dir: string; tagsDir: string },
  slots: Array<string>,
  i18n?: I18nSettings,
): string {
  // 同 pageTemplate：显式 import 主题布局（多主题共存消歧）。插件功能槽位（mp-search
  // 等）仍走 taglib 发现——插件名唯一、且从生成物（app 根就近）解析，无撞名面。
  // options.css 不在此注入——Marko 编译器丢弃模板内未引用的 side-effect import，
  // 载体是 .markopress/entry.ts（content.ts writeConventions）
  //
  // 调用形状（props + 槽位）走 layout-shape 唯一事实源，与 404 / mpPage 用户页
  // 包装共用；content 用属性传法（marko-run 组 layout 的 input.content 转发）。
  const parts = themeLayoutParts(theme, join(ROUTES_DIR, "_content"), dirname(ROUTES_DIR), i18n, "attr");
  return [
    parts.siteImport,
    ...(parts.i18nImport ? [parts.i18nImport] : []),
    parts.layoutImport,
    ``,
    ...parts.prelude,
    parts.open,
    ...slotBodyLines(slots),
    parts.close,
    ``,
  ].join("\n");
}

// 静态助手（生成一次）：flat 序 → prev/next。site.json 变更经模块图自动失效本模块的
// 引用者（+page.marko 们）——重排/增删后邻居全站刷新，无新增失效机制。
// flat 缺省 = site.flat（单语言站）；多语言站的页面包装传本语言的 flat——邻居不跨语言。
export const PAGE_NAV_SOURCE = `// 静态生成（markopress gen-routes）：site.json 的 flat 序 → prev/next 邻居。
// 本文件永不变化；site.json 变更走模块图失效（nav.json 时代的同款路径）。
// flat 缺省 = site.flat（单语言站）；多语言站的页面包装传本语言的 flat（site.locales[<code>].flat）。
import site from "./site.json"

export function neighbors(href, flat = site.flat) {
  const i = flat.findIndex((page) => page.href === href)
  return i < 0
    ? { prev: null, next: null }
    : { prev: flat[i - 1] ?? null, next: flat[i + 1] ?? null }
}
`;

/** Write only when content differs, so no-op regenerations don't churn the watcher. */
function writeIfChanged(file: string, content: string): boolean {
  if (existsSync(file) && readFileSync(file, "utf-8") === content) return false;
  writeFileSync(file, content);
  return true;
}

export interface GenerateResult {
  routes: Array<string>;
  written: Array<string>;
}

/**
 * 按来源差集清理（custom-pages-design §4.2）。根级期望 = 两个组目录 + 根特例文件
 * （+404 / 插件 handler）；_content/ 按派生清单。旧树残留（顶层 +layout.marko 与
 * 平铺派生页）在根级清理自愈消失——一次性迁移，gen 在 dev 启动期（serve 前）跑，
 * 无在线请求可死锁。目录递归删（组目录整体自管）。导出供测试。
 */
export function pruneGeneratedTree(
  routesDir: string,
  expectedRoot: Set<string>,
  expectedContent: Set<string>,
): Array<string> {
  const removed: Array<string> = [];
  if (existsSync(join(routesDir, "_pages"))) expectedRoot.add("_pages");
  for (const entry of readdirSync(routesDir)) {
    if (!expectedRoot.has(entry)) {
      rmSync(join(routesDir, entry), { recursive: true });
      removed.push(`(removed) ${entry}`);
    }
  }
  const contentDir = join(routesDir, "_content");
  for (const entry of readdirSync(contentDir)) {
    if (!expectedContent.has(entry)) {
      rmSync(join(contentDir, entry), { recursive: true });
      removed.push(`(removed) _content/${entry}`);
    }
  }
  return removed;
}

/** site.json 的形状。未声明 i18n = 前六个键（逐字节不变；单语言站配了 config.lang 多一个
 *  lang 键）；i18n 站点多三个键——顶层 tree/flat 仍是默认语言（单语言消费者零改动），
 *  每种语言各有一棵树（§4.3） */
export interface SiteData {
  site: string;
  /**
   * 站点 base（config.base 归一化，"/docs/" 形态）。仅子路径站点带这个键——
   * 无 base 站点 site.json 逐字节不变（与 lang 键同款纪律）。i18n 助手剥
   * $global.url.pathname、单语言布局的顶栏 home 链接读它
   */
  base?: string;
  /** <html lang>（config.lang）。仅单语言站且配置了才有这个键——布局静态地写 lang=site.lang */
  lang?: string;
  style: ThemeOptions["style"];
  nav: NonNullable<ThemeOptions["nav"]>;
  head: Array<HeadEntry>;
  tree: Array<SidebarNode>;
  flat: Sidebar["flat"];
  defaultLocale?: string;
  locales?: Record<
    string,
    {
      /** <html lang> / hreflang 值（= code；BCP-47 形状由用户自负） */
      lang: string;
      /** 切换器显示名（config.i18n.locales[].label，缺省 = code） */
      label: string;
      /** 该语言的着陆 URL：默认语言 "/"，其余 "/<code>"（切换器无配对时的回退目标、顶栏 logo 链接） */
      root: string;
      /** 该语言的站名（config.i18n.locales[].site 覆盖，缺省 = 顶层 site） */
      site: string;
      tree: Array<SidebarNode>;
      flat: Sidebar["flat"];
    }
  >;
  /** route → { locale → route }：跨语言同相对路径/id 的页面互为翻译；缺译页没有条目 */
  alternates?: Record<string, Record<string, string>>;
}

/**
 * 路由表投影 → site.json 数据（纯函数，导出供测试）。
 * 侧边栏：配置声明的集合（默认全部——万页夹具须显式排除，themes.md §8）；404 是站点
 * chrome 页，不进侧边栏/归档/prev-next 邻居。
 * i18n（i18n-design §4.3）：成员判定按**基名**（sidebar.collections: ["docs"] 命中展开名
 * docs@zh）；**分语言建树**——一棵树只装一种语言的页面，结构按 store id 与默认语言同形
 * （route.prefix 只改链接），根 index 是该语言的着陆页。配对表：集合侧按 基名 + entry id，
 * 用户页按剥掉 locale 首段的路径。
 */
export function buildSiteData(input: {
  pages: Array<PageProjection>;
  /** 全部集合名（未配置 sidebar.collections 时的默认成员面） */
  collectionNames: Array<string>;
  theme: ThemeOptions;
  head: Array<HeadEntry>;
  /** 站点 base（归一化；缺省 "/"）——本函数是 site.json 全部 URL 字段的前缀单一出口 */
  base?: string;
  /** 单语言站的 <html lang>（config.lang）；声明 i18n 时调用方不传（每页 lang = locale code） */
  lang?: string;
  i18n?: I18nSettings;
  /** 用户页（pages/ 的扫描结果；只在 i18n 下参与配对表——用户页不进侧边栏树） */
  userPages?: Array<{ rel: string; route: string }>;
}): SiteData {
  const { pages, theme, head, i18n } = input;
  const siteBase = input.base ?? "/";
  // 站内根路径前缀（单一语义）：只动根路径（"/x"），外部 URL / 协议相对 / 锚点 /
  // 相对路径原样；base = "/" 时零改写。query/fragment 经 prependBase 拼接保留在尾部
  const prefix = (href: string): string =>
    siteBase === "/" || !href.startsWith("/") || href.startsWith("//")
      ? href
      : prependBase(href, siteBase);
  const members = new Set(theme.sidebar?.collections ?? input.collectionNames);
  const inSidebar = (p: PageProjection) => p.id !== "404" && (members.has(p.collection) || members.has(p.base));
  const sidebarFor = (of: Array<PageProjection>) =>
    buildSidebar(
      // route 在此统一带前缀——tree/flat/分组入口/首页链接全部由此派生（结构按 id
      // 不受影响，侧边栏跟内容目录的既有语义保持）
      sidebarEntries(of.filter(inSidebar)).map((e) => ({ ...e, route: prefix(e.route) })),
      { sortBy: theme.sidebar?.sortBy },
    );
  const site = theme.site ?? "markopress";
  const base = {
    site,
    // 键只在子路径站点出现：无 base 站点 site.json 逐字节不变（与 lang 键同款纪律）
    ...(siteBase !== "/" ? { base: siteBase } : {}),
    // 键只在单语言站配置了 lang 时出现：没配的站点 site.json 逐字节不变；i18n 站每页
    // lang = locale code（locales[<code>].lang），顶层不出 lang
    ...(!i18n && input.lang ? { lang: input.lang } : {}),
    style: theme.style ?? "default",
    // 顶栏导航（theme-blog 等无侧边栏主题用）：href 是站点根路径，统一带前缀
    nav: (theme.nav ?? []).map((item) => ({ ...item, href: prefix(item.href) })),
    // 站点级 head 条目（config.head + theme options.css 的 link）：attrs 的 href/src
    // 是站点根路径的带前缀；其余属性（og: content 等绝对语义字段）不动
    head: head.map((entry) => {
      if (!entry.attrs) return entry;
      const attrs = { ...entry.attrs };
      if (typeof attrs.href === "string") attrs.href = prefix(attrs.href);
      if (typeof attrs.src === "string") attrs.src = prefix(attrs.src);
      return { ...entry, attrs };
    }),
  };

  if (!i18n) {
    const sidebar = sidebarFor(pages);
    return { ...base, tree: sidebar.tree, flat: sidebar.flat };
  }

  const locales: NonNullable<SiteData["locales"]> = {};
  for (const { code, label, site: siteOverride } of i18n.locales) {
    const sidebar = sidebarFor(pages.filter((p) => p.locale === code));
    locales[code] = {
      lang: code,
      label,
      // 着陆 URL 带前缀：默认语言 = base，其余 = base + /<code>
      root: prefix(code === i18n.defaultLocale ? "/" : `/${code}`),
      site: siteOverride ?? site,
      tree: sidebar.tree,
      flat: sidebar.flat,
    };
  }
  const pairs: Array<AlternatePair> = pages
    .filter((p) => p.id !== "404")
    // route 保持 app 相对形态——配对表的键从它派生（switchTargets 用剥掉 base 的
    // pathname 查表）；href 前缀在下方 alternates 成表后统一加在值上
    .map((p) => ({ key: `collection:${p.base}/${p.id}`, locale: p.locale ?? i18n.defaultLocale, route: p.route }));
  for (const page of input.userPages ?? []) {
    const { locale, id } = userPageLocale(page.rel, i18n);
    pairs.push({ key: `page:${id}`, locale, route: page.route });
  }
  const defaultLocale = locales[i18n.defaultLocale];
  const prefixAlternates = (
    raw: Record<string, Record<string, string>>,
    siteBase: string,
  ): Record<string, Record<string, string>> => {
    if (siteBase === "/") return raw;
    const prefixed: Record<string, Record<string, string>> = {};
    for (const [route, byLocale] of Object.entries(raw)) {
      prefixed[route] = Object.fromEntries(
        Object.entries(byLocale).map(([code, target]) => [code, prefix(target)]),
      );
    }
    return prefixed;
  };
  return {
    ...base,
    tree: defaultLocale.tree,
    flat: defaultLocale.flat,
    defaultLocale: i18n.defaultLocale,
    locales,
    // 配对表成表后统一给**值**加 href 前缀（键保持 app 相对——switchTargets 查表用）
    alternates: prefixAlternates(alternatesFor(pairs), siteBase),
  };
}

export async function generateRoutes(): Promise<GenerateResult> {
  const { store, config, plugins, pluginCtx, theme, head, i18n, lang, collectionLocales, base } = await ensureSynced();
  mkdirSync(ROUTES_DIR, { recursive: true });
  // 树形（§4.2）：_content/ = 派生内容页 + 主题外壳；_pages/ = 用户页薄包装（镜像自管）
  const CONTENT_DIR = join(ROUTES_DIR, "_content");
  mkdirSync(CONTENT_DIR, { recursive: true });

  // 多集合 → 同一路由空间（id 撞车是配置错误，重复覆盖会在 store 层先撞 digest）
  const pages: Array<PageProjection> = [];
  for (const [name, collectionConfig] of Object.entries(config.collections)) {
    const locale = collectionLocales.get(name);
    for (const entry of store.values(name)) {
      const page = projectPage(name, collectionConfig.route, entry, locale);
      if (page) pages.push(page);
    }
  }
  pages.sort((a, b) => a.route.localeCompare(b.route));

  // 三来源路由表（routesGenerated 的载荷，逐来源累加）：集合投影在此、插件 handler
  // 在下方路由循环、用户页在 mergeUserPages 之后。表内即定稿——gen 期撞车已 fail fast
  const routeTable: Array<RouteInfo> = pages.map((p) => ({
    path: p.route,
    origin: "collection",
    collection: p.collection,
  }));

  // 用户页只在 i18n 下进配对表（pages/zh/x.marko ↔ pages/x.marko）；包装本身由 mergeUserPages 自管
  const userPages = i18n ? scanUserPages(PAGES_DIR) : [];
  for (const page of userPages) {
    const { locale, id } = userPageLocale(page.rel, i18n!);
    // 语言目录里的 404.marko 只会是 /<locale>/404 普通页：404 只有一份（根 +404），多语言
    // 外壳跟随请求 URL 自动切换——按普通页生成但提醒（多半是误解了约定）
    if (id === "404" && locale !== i18n!.defaultLocale) {
      console.warn(
        `[markopress] pages/${page.rel} 不是 404 页（会落成普通页 ${page.route}）：404 只有一份，放在 pages/404.marko，多语言外壳跟随请求 URL 自动切换——删除这个文件或改名`,
      );
    }
  }

  const siteJson = buildSiteData({
    pages,
    collectionNames: Object.keys(config.collections),
    theme: theme.options,
    head,
    base,
    lang,
    ...(i18n ? { i18n, userPages } : {}),
  });

  const expectedRoot = new Set<string>(["_content"]); // _pages 存在与否随 merge 结果
  const expectedContent = new Set<string>(["+layout.marko"]);
  // 占用表：派生路由先互相查重（route.prefix 让跨集合撞 URL 更易发生——原来两集合
  // 同 id 只是静默双写同文件，现按 §4.6 哲学 fail fast 报双方）；插件路由与用户页后到
  const taken: TakenRoutes = new Map();
  for (const p of pages) {
    const owner = taken.get(p.route);
    if (owner) {
      throw new Error(
        `[markopress] 路由撞车：集合 entry "${p.id}"（${p.collection}）出的 "${p.route}" 已被 ${owner} 占用——route.prefix 或 id 重复，调整其一`,
      );
    }
    taken.set(p.route, `集合 entry "${p.id}"（${p.collection}）`);
  }

  const written: Array<string> = [];
  // 插件功能槽位（三处消费：_content 组 layout / 根 404 / mpPage opt-in 的用户页
  // 包装）。slots 集变化 ⇔ config 变化 ⇔ resetSynced 全量重建路径，与 md 编辑批次
  // 无关，死锁纪律不受影响（组 layout 的既有论证对三个消费点同样成立）。
  const pluginSlots = [...new Set(plugins.flatMap((p) => p.slots ?? []))];
  for (const p of pages) {
    // 404 是根特例（marko-run 约定无路径前缀）；根无 layout ⇒ 外壳在包装内显式包
    const is404 = p.id === "404";
    const source = is404
      ? notFoundTemplate(theme, p.collection, i18n, pluginSlots)
      : pageTemplate(theme, p.collection, p.id, p.route, p.locale);
    (is404 ? expectedRoot : expectedContent).add(p.file);
    if (writeIfChanged(is404 ? join(ROUTES_DIR, p.file) : join(CONTENT_DIR, p.file), source)) {
      written.push(is404 ? p.file : `_content/${p.file}`);
    }
  }
  if (writeIfChanged(
    join(CONTENT_DIR, "+layout.marko"),
    layoutTemplate(theme, pluginSlots, i18n),
  )) written.push("_content/+layout.marko");
  if (writeIfChanged(SITE_FILE, `${JSON.stringify(siteJson, null, 2)}\n`)) written.push("../site.json");
  // 旧名残留清理（sidebar.json → site.json 改名期，一次自愈）
  const legacy = join(ROOT, ".markopress", "sidebar.json");
  if (existsSync(legacy)) { rmSync(legacy); console.log("[markopress] removed legacy sidebar.json (renamed to site.json)"); }
  if (writeIfChanged(PAGE_NAV_FILE, PAGE_NAV_SOURCE)) written.push("../page-nav.js");
  // i18n 助手只在声明了 i18n 的站点存在（布局 / 404 包装 import 它）；撤掉声明即清残留
  if (i18n) {
    if (writeIfChanged(I18N_FILE, I18N_HELPER_SOURCE)) written.push("../i18n.js");
  } else if (existsSync(I18N_FILE)) {
    rmSync(I18N_FILE);
  }
  if (writeIfChanged(URLS_FILE, `${JSON.stringify(pages.map((p) => p.route), null, 2)}\n`)) written.push("../urls.json");

  // 插件产出路由（routes 钩子，生成期一次；docs/plugin-design.md §3）。
  // 死锁审计：路由文件只在生成期出现/消失，内容编辑零事件；动词是静态导出。
  for (const plugin of plugins) {
    for (const route of plugin.routes?.(pluginCtx) ?? []) {
      const file = handlerRouteFileFor(route.path);
      expectedRoot.add(file);
      taken.set(route.path, `插件 handler（${file}）`);
      routeTable.push({ path: route.path, origin: "plugin" });
      if (writeIfChanged(join(ROUTES_DIR, file), handlerWrapperSource(route))) {
        written.push(file);
      }
    }
  }

  // 用户自定义页通道（§4.1）：撞车校验 + 薄包装落盘 + _pages/ 镜像差集自管。
  // 用户 404 的包装在 routes 根（mergeUserPages 已分流）——并入根级期望集，
  // 撤走时由根级差集清理接管；与集合 404 的共存冲突经 taken（"/404"）fail fast。
  // theme/slots/i18n 供 mpPage opt-in 的包装形态（layout-shape 唯一事实源）。
  const merged = mergeUserPages(PAGES_DIR, ROUTES_DIR, taken, {
    theme,
    slots: pluginSlots,
    genDir: dirname(ROUTES_DIR),
    ...(i18n ? { i18n } : {}),
  });
  if (merged.hasNotFoundPage) expectedRoot.add("+404.marko");
  for (const page of merged.pages) routeTable.push({ path: page.route, origin: "user" });
  written.push(...merged.written, ...merged.removed);

  // 差集清理（按来源）：根级期望 = 两个组目录 + 根特例文件（+404 / 插件 handler）
  written.push(...pruneGeneratedTree(ROUTES_DIR, expectedRoot, expectedContent));

  // 路由表定稿通知（plugin-design §2 routesGenerated）：收集型插件（sitemap）消费
  // 三来源的最终路由表——不再各自从 store 推导（下游反馈 E1：推导与 gen 漂移）
  await runRoutesGenerated(plugins, pluginCtx, routeTable);

  // 插件数据差集清理（G1）：owner 不在存活插件列表（含无标记的升级前老文件）→ 删。
  // 放在本轮写入之后——build 已 await pluginsReady，dev 下即使短暂窗口也由下轮自愈。
  for (const file of prunePluginData(plugins)) written.push(`../plugin-data/${file}`);

  return { routes: pages.map((p) => p.route), written };
}

/** CLI 主入口（bin `markopress gen` 与直跑 node 共用；dev/build 在进程内直接调 generateRoutes） */
export async function main(): Promise<void> {
  const { routes, written } = await generateRoutes();
  console.log(`[markopress] ${routes.length} route(s): ${routes.join(", ")}`);
  if (written.length) console.log(`[markopress] wrote: ${written.join(", ")}`);
  else console.log(`[markopress] everything up to date`);
}

// 直跑 node ./gen-routes.ts 时执行（bin 走 cli.ts 调 main——argv 守卫只覆盖直跑形态）
if (process.argv[1] && import.meta.url === `file://${process.argv[1]}`) {
  await main();
}
