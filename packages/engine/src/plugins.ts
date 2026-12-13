// markopress 插件层 —— 接口契约 + 生成/数据产出的纯助手（docs/plugin-design.md 的实现）。
//
// 归属纪律：本文件是双路共享层（Vite = markopress-plugin.ts，Rspack = rspack-*.ts 都从这里
// 取类型与助手）；打包器特定代码只允许出现在虚拟模块解析与 watcher 层。四条硬纪律
// （确定性 / 死锁 / 双路 / 增量）的落点见 plugin-design.md §6。
//
// 装配点唯一：content.ts setup()（加载 .markopress/config.ts → 实例化 → 注册面合并 →
// 全量 contentSynced）。本文件不 import content.ts（避免环），store/config/render 由
// setup() 经参数注入。
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import type {
  ContentConfig,
  DataEntry,
  EntryType,
  MutableStore,
} from "./content/index.ts";
import type {
  MarkdownRendererOptions,
  RenderedMarkdown,
} from "./markdown/index.ts";
// type-only（运行时零依赖）：dev.proxy 的形状直接复用 markopack 导出的类型，
// 与 dev({ proxy }) 的消费端保持单一事实源
import type { DevProxyConfig } from "@markopack/rspack";
import type { SsgOptions } from "./ssg.ts";
import { ROOT } from "./paths.ts";

/** 插件数据模块的虚拟前缀：virtual:mp/plugin/<name>（与 content 模块同机制，双后端各自解析） */
export const PLUGIN_VIRTUAL_PREFIX = "virtual:mp/plugin/";
export const PLUGIN_DATA_DIR = join(ROOT, ".markopress", "plugin-data");

/**
 * 路由段规则：集合路由前缀的段（routeIdFor）与 i18n locale code 共用同一来源——字母数字/
 * 连字符/下划线（支持 zh-CN）。locale code 同时用作 URL 首段、<html lang> 与 hreflang 值
 * （BCP-47 形状由用户自负，引擎只管它能安全地当路由段）。
 */
const ROUTE_SEGMENT_RE = /^[A-Za-z0-9_-]+$/;

/** locale code 兼作 site.json 里 locales[<code>] 的键：Object 原型上的名字会顶掉/读不到条目 */
const RESERVED_LOCALE_CODES = new Set(["__proto__", "prototype", "constructor"]);

export interface HandlerRoute {
  /** 如 "/sitemap.xml"；v0 须为无参数路由（不含 $ 段） */
  path: string;
  /** 插件包内模块说明符；其导出须含 verbs 列出的全部动词 */
  handlerModule: string;
  /** 动词显式声明（spike 定稿：两路发现机制不同，不依赖任何一路的自动发现） */
  verbs: Array<"GET" | "POST" | "PUT" | "DELETE" | "PATCH" | "HEAD" | "OPTIONS">;
}

/** routesGenerated 收到的路由表条目（三来源；URL 撞车在通知前已 fail fast） */
export interface RouteInfo {
  /** 页面 URL（"/guide/install"）；参数路由是模式串（"/blog/$slug"）——消费方按需跳过 */
  path: string;
  origin: "collection" | "user" | "plugin";
  /** origin = collection 时的集合名 */
  collection?: string;
}

/** 单文件增量的事件集（undefined = 全量；与 writeContentModules 的 scope 同形） */
export interface ContentChange {
  changed: Array<{ collection: string; id: string }>;
  removed: Array<{ collection: string; id: string }>;
}

export interface PluginCtx {
  /** 只读消费（values / get）；写路径归 loader 管线，插件不写 store */
  store: MutableStore;
  config: ContentConfig;
  /**
   * 站点 base（归一化形态，如 "/docs/"；未配置 = "/"）。插件产出 URL 的事实来源：
   * urlOf 已带前缀（href 直用）；自己拼绝对 URL 时用 `site + base + path`。
   */
  base: string;
  /**
   * 共享渲染实例（与页面渲染共用 digest 缓存——不得各建管线）。纯数据 entry（无 body）
   * 返回空 segments/headings（与页面模块同语义，src/entry-render.ts）；有 body 但没有
   * 渲染器的 contentType 才抛错
   */
  render(entry: DataEntry): Promise<RenderedMarkdown>;
  /** entry id → URL，与 gen-routes 的路由派生同源（不得各自实现，会漂移）。
   *  route: false 的集合返回 null——调用方（内置三件等）跳过 null（无 URL 的
   *  订阅项/搜索结果/sitemap 条目没有意义）。404 不在此拦（entry 的 URL 是真实的）
   *  ——rss/search/sitemap 按消费方语义各自排除，与 gen-routes 把它排除出
   *  sidebar/prev-next 同源。 */
  urlOf(collection: string, id: string): string | null;
  /** 产出数据模块 → .markopress/plugin-data/<name>.js + virtual:mp/plugin/<name> */
  setData(name: string, value: unknown): Promise<void>;
  /**
   * 多语言设置（未声明 i18n = undefined）。声明后 config.collections 含展开名：默认语言
   * 保持原名（docs），其余语言带后缀（docs@zh）。按语言的产出按这个约定 + 本字段识别
   * （内置 rss/search 的做法见 builtins/locale.ts，第三方插件同路）。
   */
  i18n?: I18nSettings;
}

export interface MarkoPressPlugin {
  name: string;

  // —— 注册面（装配期求值一次，纯声明）——
  entryTypes?: Array<EntryType>;
  /**
   * 本包 taglib 实现的保留槽位名（如 ["mp-search"]）。装配期撞名 fail fast——
   * Marko taglib 同名注册是静默 last-wins，不可依赖；且槽位名必须 `mp-*` 开头
   * （保留命名空间）。无 UI 的插件省略。槽位 = 固定 tag 名，实现方任意：
   * 换搜索方案 = 换实现同一槽位的另一个插件包，主题/生成器零改动。
   */
  slots?: Array<string>;

  /**
   * 装配期静态数据模块（纯声明；键 = 模块名，值 = default export）：装配时落盘
   * plugin-data/<name>.js，编译前必存在——本包的 UI tag 可**静态** import
   * `virtual:mp/plugin/<name>`。与 setData 的分工：setData 产出依赖内容，dev 下走
   * contentSynced 后台链，编译时可能尚未落盘，只能动态 import（索引这类大件正合适）；
   * 首帧就要的小件（UI 文案等配置）走这里。
   */
  staticData?: Record<string, unknown>;

  // —— 读路径（store 就绪后；dev 后台执行，不阻塞 ready）——
  contentSynced?(ctx: PluginCtx, changed?: ContentChange): Promise<void>;

  // —— 产出面（生成期一次；产物 = 路由声明）——
  routes?(ctx: PluginCtx): Array<HandlerRoute>;

  /**
   * 生成期通知（generateRoutes 末尾，路由表定稿后）：三来源（集合投影 + 用户页 + 插件
   * handler）的完整路由表。收集型消费（如 sitemap 的 URL 集）读这里，不要自行从 store
   * 推导——并行推导会漂（下游反馈 E1：自定义页来源加进 gen-routes 时插件视野没有）。
   * store 内容变化不触发本钩子（那是 contentSynced 的职责）；dev 下 generateRoutes
   * 重跑的每一批都会触发（无变化的轮次由 write-if-changed 吸收）。
   */
  routesGenerated?(ctx: PluginCtx, routes: Array<RouteInfo>): Promise<void>;

  // —— 页面级（内容模块渲染时；按 entry digest 缓存）——
  /** 纯函数（body, entry) → body：改「文」。要时间戳等外部数据走 pageData */
  transformBody?(body: string, entry: DataEntry, ctx: PluginCtx): Promise<string>;
  /** 纯函数 (entry) → 附加 data 字段：加「据」。结果浅合并进模块的 data 导出 */
  pageData?(entry: DataEntry, ctx: PluginCtx): Promise<Record<string, unknown>>;
}

/**
 * 站点级 head 注入条目（VitePress head 同形）：GA/Clarity 等统计、字体、SEO 验证 meta。
 * 主题契约义务：mp-layout 在 <head> 渲染 <mp-head-entries entries=input.head/>。
 * content 原样输出（不进浏览器 bundle）——统计脚本必须字面进 HTML 首帧。
 */
export interface HeadEntry {
  tag: string;
  attrs?: Record<string, string | boolean>;
  /** 内联内容（script/style 文本）。config 是信任面（本就可执行代码），不做消毒 */
  content?: string;
}

/** 远程图 URL 模式（Astro remotePatterns 子集：protocol/hostname 通配，v2 不做 pathname/port） */
export interface RemotePattern {
  protocol?: string;
  /** 通配 `*.example.com`（匹配任意子域，不含裸域）；无通配 = 精确匹配 */
  hostname?: string;
}

/**
 * md ![]() 接管的站点级默认属性（images.markdown 对象形，pdflux 反馈 #10）：
 * 并入接管 attrs 作缺省——md 保持普通 `![]()` 写法（与 gatsby-remark-images 全局
 * 配置一次的机制对位），md 内显式 `<mp-image>` tag 不受影响（自带属性优先）。
 * 值经 String() 归一为 attr 形态（数字数组 densities 逗号连接）。
 */
export interface ImagesMarkdownDefaults {
  width?: number;
  height?: number;
  quality?: number;
  /** attr 形态字符串（"0.25,0.5,1,1.5,2"）或数字数组 */
  densities?: string | Array<number>;
  layout?: "responsive" | "fixed" | "fluid";
  placeholder?: "blur" | "color" | "none";
  sizes?: string;
  formats?: Array<"webp" | "avif">;
  /**
   * 原图链接包装（#11）：产物包进 `<a href=原图 target=_blank rel=noopener>`
   * （gatsby-remark-images 缺省行为——迁移方默认此交互存在）。tag 上同名属性可覆盖。
   */
  link?: boolean;
}

/** 图片管线 v2 配置（config.images；详见 docs/images-v2-design.md §2） */
export interface ImagesConfig {
  /** 远程图处理授权域名（精确 host）。默认 [] = 一切远程图直通不优化 */
  domains?: Array<string>;
  /** 远程图授权模式（与 domains 取并集） */
  remotePatterns?: Array<RemotePattern>;
  /**
   * md 正文 ![]() 接管（默认 false——只接管独立段落的图片语法，行内不接管）。
   * true = 接管且属性走管线常量；对象形 = 接管 + 站点级默认属性（ImagesMarkdownDefaults）。
   */
  markdown?: boolean | ImagesMarkdownDefaults;
  /** 输出格式梯（默认 ["webp"] = v1 单格式 <img srcset>；含 "avif" = <picture> 多格式） */
  formats?: Array<"webp" | "avif">;
}

/** images.ts 消费的归一化形状（ensureSynced 期定形，下游不再判空） */
export interface ImagesSettings {
  domains: Set<string>;
  remotePatterns: Array<RemotePattern>;
  markdown: boolean | ImagesMarkdownDefaults;
  formats: Array<"webp" | "avif">;
}

/** config.images → ImagesSettings（纯函数；住 plugins.ts 与 content.ts 无导入环） */
export function normalizeImagesConfig(config?: ImagesConfig): ImagesSettings {
  const formats = (config?.formats?.length ? config.formats : ["webp"])
    .filter((f): f is "webp" | "avif" => f === "webp" || f === "avif");
  return {
    domains: new Set(config?.domains ?? []),
    remotePatterns: config?.remotePatterns ?? [],
    markdown: config?.markdown ?? false,
    formats: formats.length ? formats : ["webp"],
  };
}

/**
 * i18n 配置（config.i18n；docs/i18n-design.md §1.1）。站点级：声明后引擎按目录约定把每个
 * glob 集合展开成 N 份 per-locale 集合——默认语言读 base 根（URL 无前缀），其余语言读
 * base/<locale>/（URL 带 /<locale> 前缀）；侧边栏 / prev-next 按语言各建一棵树。
 * 不声明 i18n = 现状逐字节不变。
 */
export interface I18nConfig {
  /** 根路径语言 */
  defaultLocale: string;
  /** 全部语言（须含 defaultLocale）：字符串 = code（label 同值）；对象可带 label（切换器显示名）/ site（该语言的站名覆盖） */
  locales: Array<string | { code: string; label?: string; site?: string }>;
}

/** ensureSynced 期定形（下游不再判空；undefined = 未声明 i18n） */
export interface I18nSettings {
  defaultLocale: string;
  /** 声明序；label 缺省 = code */
  locales: Array<{ code: string; label: string; site?: string }>;
}

/** config.i18n → I18nSettings（纯函数；装配期 fail fast：code 过段规则 / code 重复 / defaultLocale 缺失）。未声明 ⇒ undefined。 */
export function normalizeI18nConfig(config: I18nConfig | undefined): I18nSettings | undefined {
  if (config === undefined) return undefined;
  if (typeof config !== "object" || config === null) {
    throw new Error(`[markopress] config.i18n must be an object ({ defaultLocale, locales })`);
  }
  const { defaultLocale, locales } = config;
  if (typeof defaultLocale !== "string" || !ROUTE_SEGMENT_RE.test(defaultLocale) || RESERVED_LOCALE_CODES.has(defaultLocale)) {
    throw new Error(
      `[markopress] config.i18n.defaultLocale 非法："${String(defaultLocale)}"（只允许字母数字/连字符/下划线，如 "en"、"zh-CN"）`,
    );
  }
  if (!Array.isArray(locales) || locales.length === 0) {
    throw new Error(
      `[markopress] config.i18n.locales 必须是非空数组，且包含 defaultLocale "${defaultLocale}"`,
    );
  }
  const codes = new Set<string>();
  const normalized: I18nSettings["locales"] = locales.map((entry) => {
    const item =
      typeof entry === "string"
        ? ({ code: entry } as { code: string; label?: string; site?: string })
        : entry;
    const { code } = item ?? {};
    if (typeof code !== "string" || !ROUTE_SEGMENT_RE.test(code) || RESERVED_LOCALE_CODES.has(code)) {
      throw new Error(
        `[markopress] config.i18n.locales 里的 code 非法："${String(code)}"（只允许字母数字/连字符/下划线）`,
      );
    }
    if (codes.has(code)) throw new Error(`[markopress] config.i18n.locales 里 code 重复："${code}"`);
    codes.add(code);
    const label = typeof item.label === "string" && item.label ? item.label : code;
    return typeof item.site === "string" && item.site ? { code, label, site: item.site } : { code, label };
  });
  if (!codes.has(defaultLocale)) {
    throw new Error(
      `[markopress] config.i18n.defaultLocale "${defaultLocale}" 不在 locales 里（${[...codes].join(", ")}）`,
    );
  }
  return { defaultLocale, locales: normalized };
}

export interface MarkoPressConfig {
  /**
   * 站点部署子路径（构建期，如 "/docs/"——GitHub Pages 项目站、内网子目录部署用）。
   * 归一化为首尾带 "/" 的 pathname；完整 URL / 查询串 / hash 拒收（fail fast）。
   * 影响面（全部 build 期烘焙，改动 config 即全量重建）：site.json 导航/侧边栏/
   * prev-next/语言切换 href、head 条目与 theme options.css 的 href/src、图片管线
   * `/_markopress/image/…`、markdown 站内链接、搜索结果、sitemap/rss 的绝对 URL、
   * markopack 路由匹配与 dev/preview 挂载。边界：md 里裸 HTML 的 href/src 不改写
   * （rehype 看不见 raw HTML，与既有管线一致——站内链接请用 md 语法）；head 条目
   * 只改写 attrs 的 href/src（og:url 等绝对语义字段不动）；`assetPrefix`（CDN 资产
   * 前缀）不在此暴露——head 直链的 public/ 文件不走 bundler，无法统一改写。
   */
  base?: string;
  /** 站点级 head 条目（与主题无关——换主题不丢统计/字体；经 site.json → 生成器 → 主题） */
  head?: Array<HeadEntry>;
  /**
   * 内容集合（内容层契约：loader + schema）。与管线共居
   * .markopress/config.ts 一个文件（用户面合一）；装配层（content.ts）按键
   * 分发——collections 子树单独算 store digest，与内容层包的契约零耦合。
   */
  collections?: Record<string, unknown>;
  /**
   * Markdown 零配置目录（D4 pages 模式的装配层落地）：合成名为 `content` 的集合
   * （glob base = 本目录，无 schema——frontmatter 不校验）。合成规则：
   *   · collections 未声明 ⇒ 自动合成（真零配置：theme 一行起站）；
   *   · collections 声明了 ⇒ 本字段缺省不合成（现有站行为不变），显式声明则共存
   *     ——「content/ 的 md + strapi 数据集合」不必手写 glob（决策 B）。
   * 毕业路径：想要类型时手写**同名** collections.content 加 schema——URL/id/模块
   * 路径零变化，frontmatter 从此过 zod。合成时集合名 `content` 被预留：同名手写
   * = 两个事实源，fail fast。
   */
  contentDir?: string;
  /**
   * 多语言（docs/i18n-design.md）：声明后每个 glob 集合按目录约定展开——默认语言读
   * base 根，其余语言读 base/<locale>/（URL 带 /<locale> 前缀）。i18n 声明经 config 文件
   * digest 进配置指纹：改 locales 即全量重建，零新增失效代码。
   */
  i18n?: I18nConfig;
  /**
   * 站点语言（BCP 47 标签，如 "en"、"zh-CN"）→ <html lang>。单语言站用：声明 i18n
   * 的站每页 lang = 该语言的 code，本字段被忽略。省略 = 不输出 lang 属性（浏览器按
   * 自己的默认语言断字/读屏/翻译提示——SEO 与无障碍都吃亏，公开站点应显式声明）。
   * 经 site.json 的 lang 字段进布局（模板保持静态，硬约束 #1）。
   */
  lang?: string;
  /**
   * 插件（sitemap / rss / search 等内置 + 第三方）。缺省 = 无插件——零配置路径不该
   * 被迫写 `plugins: []`（文档的快速上手都省略它；曾经类型必填、运行时宽容，照文档
   * 抄的配置过不了 tsc）。装配层归一化为数组（content.ts setup），下游不再判空。
   */
  plugins?: Array<MarkoPressPlugin>;
  /**
   * markdown 管线配置（R1）：unified 直通 + shiki。核心配置而非插件——
   * 变更本文件（含此字段）即触发两路 watcher 的 resetSynced 全量重建，
   * renderer 实例随 setup() 重建，缓存天然新鲜（无跨配置缓存投毒）。
   */
  markdown?: MarkdownRendererOptions;
  /**
   * dev 服务器关切（仅 markopack/Rspack 主链路消费——rspack-dev.ts 透传给
   * markopack dev()；Vite 对照路径不需要：vite.config.ts 自带 server.proxy）。
   * proxy 形状 = Vite server.proxy：键为路径前缀，值是 http-proxy-middleware
   * options（target/changeOrigin/ws/pathRewrite…）+ 可选 bypass。dev 期把
   * /api 等前缀反代到远端（如 Strapi）绕开浏览器 CORS——build 不受影响。
   */
  dev?: { proxy?: DevProxyConfig };
  /**
   * 图片管线 v2（docs/images-v2-design.md）：远程图授权（SSRF 防线——未列名的远程
   * 源不 fetch 不优化）、md ![]() 接管开关（默认关 = v1 行为逐字节不变）、输出格式
   * 梯（含 avif 即 <picture> 多格式）。per-tag 属性（quality/layout/formats…）
   * 可覆盖站点默认。
   */
  images?: ImagesConfig;
  /**
   * 主题（省略 = 内置 docs）。纯对象形态（发布面 v0.1.0 定案）：
   *   name   "docs" | "blog"（内置，随 markopress 分发，零额外安装）
   *          | npm 包名（外部主题包，槽位契约见 engine/AGENTS-themes.md）
   *          | "./本地路径"（相对站点根——外部主题开发/私有主题）
   *   options 数据面配置（site/nav/sidebar/style/titleTemplate/css）
   * 槽位契约 <mp-layout>/<mp-page> 不变（themes.md §9）——生成器只认槽位名，
   * 内置实现在 engine themes/，外部包自备同槽位实现，换主题零改生成器。
   */
  theme?: ThemeConfig;
  /**
   * SSG 显式页面清单（仅 build 消费——rspack-build.ts 接到 adapter-static 的
   * Options.urls）。参数路由（marko-run 原生 $slug/$$rest 用户页——如 /blog/$slug
   * 详情）无法被 adapter-static 爬虫枚举（爬虫只跟 <a> 链接，链接可达性 ≠ 全量
   * 内容），需显式给 URL 清单：数组形原样透传；函数形收 { routes, collections }
   * （**sync 后的集合条目快照**——route:false 集合派生详情路径不用二次拉远端，
   * 快照只有 id/slug/data，无 body）。dev 不消费（dev 路由实时匹配参数段）。
   */
  ssg?: SsgOptions;
}

export interface ThemeConfig {
  /** 内置字面量收敛（IDE 补全）；外部主题 = 包名或 "./相对路径" */
  name: "docs" | "blog" | (string & {});
  /** 数据面配置（装配期校验后经 SyncedContent 透传） */
  options?: ThemeOptions;
}

export interface ThemeOptions {
  /** 站名（顶栏 / <title> 兜底 / site.json 的 site 字段） */
  site?: string;
  /** 顶栏导航链接（theme-blog 等无侧边栏主题用；theme-docs 忽略——侧边栏即导航） */
  nav?: Array<{ href: string; label: string }>;
  /**
   * 页 <title> 模板（%s = 页标题；postbuild HTML 补写，docs/plugin-design §7 预留位
   * 的首个用户；dev 期显示站名——已知边界）。默认 "%s"（纯页标题）。
   */
  titleTemplate?: string;
  /**
   * 侧边栏来源集合。默认全部集合——注意 perf 夹具这类万页集合必须显式排除，
   * 否则整树内嵌每页 HTML（写放大，themes.md §8）。sortBy: "date" = 时间倒序
   * （flat 随之变时间序 ⇒ prev/next = 上一篇/下一篇），默认 "alpha"。
   */
  sidebar?: { collections?: Array<string>; sortBy?: "alpha" | "date" };
  /**
   * 风格预设（纯样式层，四家文档站的视觉近似）：default（GitHub 中性）/
   * vitepress / starlight / nextra / docusaurus。色值取自各家源码（见
   * theme-docs 的 mp-layout 预设块注释）。经 site.json → <html data-style> 驱动。
   */
  style?: ThemeStyle;
  /**
   * 手写 CSS 覆盖（tokens 微调层）：站点 public/ 下的 .css 路径或数组（约定——
   * dev sirv 链 / build adapter 拷贝直接静态服务，head 注入 <link> 指原文件，
   * 无快照：改文件即生效）。装配期校验位置与存在性。同特异性下与主题样式的
   * 顺序不保证；要稳定覆盖建议抬特异性（如 html 前缀选择器）。
   */
  css?: string | Array<string>;
}

export type ThemeStyle = "default" | "vitepress" | "starlight" | "nextra" | "docusaurus";

export function defineMarkoPressConfig(config: MarkoPressConfig): MarkoPressConfig {
  return config;
}

// ── 路由派生（gen-routes 与 ctx.urlOf 的唯一来源）──────────────────────────

/** entry id → 路由：index 特殊化为根；a/b → /a/b；尾段 index 折叠（guide/index →
 *  /guide——带前缀集合的 index 即集合着陆页；与 pageFileFor 同规则） */
export function routeFor(id: string): string {
  const routeId = id === "index" ? "" : id.replace(/\/index$/, "");
  return routeId === "" ? "/" : `/${routeId}`;
}

/** 集合路由前缀 → route id（gen-routes 与 ctx.urlOf 共用；prefix 拼在 entry id 前，
 *  下游 routeFor/pageFileFor 消费）。校验 fail fast：段为空 / 含点（扁平路由分隔符）/
 *  违禁字符（[]+$% 等动态段与保留语义）。id "404" 禁带前缀——根目录无前缀 +404
 *  文件名是其 special 身位的全部（404+404.marko 踩过）。 */
export function routeIdFor(prefix: string | undefined, id: string): string {
  if (prefix === undefined) return id; // 空串是配置错误，落进下方段校验 fail fast
  if (id === "404") {
    throw new Error(
      `[markopress] 集合路由前缀内的 404：entry "404" 靠根目录无前缀文件名生效，不能落 /${prefix}/404——把 404 entry 放进无前缀的集合`,
    );
  }
  for (const segment of prefix.split("/")) {
    if (!ROUTE_SEGMENT_RE.test(segment)) {
      throw new Error(
        `[markopress] 集合路由前缀非法："${prefix}"（段 "${segment}"——只允许字母数字/连字符/下划线，段间单斜杠分隔）`,
      );
    }
  }
  return `${prefix}/${id}`;
}

/**
 * config.lang → <html lang>（装配期 fail fast：必须是非空字符串）。未声明 ⇒ undefined。
 * 不校验 BCP-47 语法——引擎不消费这个值，只是把它交给浏览器。
 */
export function normalizeLang(lang: unknown): string | undefined {
  if (lang === undefined) return undefined;
  if (typeof lang !== "string" || !lang.trim()) {
    throw new Error(
      `[markopress] config.lang 必须是非空字符串（BCP 47 标签，如 "en"、"zh-CN"）——收到 ${JSON.stringify(lang)}`,
    );
  }
  return lang.trim();
}

/**
 * HandlerRoute.path → 路由文件名（扁平约定）。路径段内的字面 `.` 编码为 `%2E`
 * （marko-run 的 `.` 是扁平路由分隔符；`normalizeSegment` 的 decodeURIComponent
 * 解码回字面段名）。段间以字面 `.` 连接 = 目录层级。spike 定稿，见 plugin-design.md §8 #1。
 */
export function handlerRouteFileFor(path: string): string {
  if (!path.startsWith("/")) {
    throw new Error(`[markopress] HandlerRoute.path must start with "/": "${path}"`);
  }
  if (path.includes("$")) {
    throw new Error(`[markopress] HandlerRoute.path must not contain params (v0): "${path}"`);
  }
  const segments = path
    .slice(1)
    .split("/")
    .map((segment) => segment.replaceAll(".", "%2E"));
  if (segments.some((segment) => !segment)) {
    throw new Error(`[markopress] HandlerRoute.path has empty segment: "${path}"`);
  }
  return `${segments.join(".")}+handler.mjs`;
}

/**
 * 路由包装文件源码。动词发现两路的交集形式（Vite=AST、markopack=源码正则，spike §8 #2）：
 * `export const GET = handler.GET` 两边都认；`export { GET } from` / `export *` 只有一边认。
 */
export function handlerWrapperSource(route: HandlerRoute): string {
  return [
    `import * as handler from ${JSON.stringify(route.handlerModule)};`,
    ...route.verbs.map((verb) => `export const ${verb} = handler.${verb};`),
    ``,
  ].join("\n");
}

// ── 数据模块产出（setData 的落盘端）───────────────────────────────────────

/** 本轮进程内 setData 实际写过的模块名（Vite 路失效用；Rspack 走原生 watcher 无需） */
const writtenPluginData = new Set<string>();

export function takeWrittenPluginData(): Set<string> {
  const taken = new Set(writtenPluginData);
  writtenPluginData.clear();
  return taken;
}

/** 数据模块名/owner 名的安全字符集（同时用于文件名与 owner 标记校验）。禁止 `..` 单独成段。 */
const DATA_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
function assertDataName(label: string, name: string): void {
  if (!DATA_NAME_RE.test(name) || name.includes("..")) {
    throw new Error(`[markopress] invalid plugin data ${label}: "${name}"`);
  }
}

/** owner 标记——写入与解析共用同一格式（首行注释，第二行起保持原 JSON 载荷）。 */
const OWNER_PREFIX = "// markopress-plugin-data owner:";
function ownerOf(source: string): string | undefined {
  const first = source.slice(0, source.indexOf("\n"));
  if (!first.startsWith(OWNER_PREFIX)) return undefined;
  const name = first.slice(OWNER_PREFIX.length).trim();
  return DATA_NAME_RE.test(name) && !name.includes("..") ? name : undefined;
}

/** write-if-changed 落盘数据模块（首行 owner 标记 + default export JSON）。返回是否实际写入。 */
export async function writePluginData(name: string, value: unknown, owner: string): Promise<boolean> {
  assertDataName("module name", name);
  assertDataName("owner", owner);
  const source = `${OWNER_PREFIX}${owner}\nexport default ${JSON.stringify(value, null, 2)}\n`;
  const file = join(PLUGIN_DATA_DIR, `${name}.js`);
  mkdirSync(PLUGIN_DATA_DIR, { recursive: true });
  if (existsSync(file) && readFileSync(file, "utf-8") === source) return false;
  writeFileSync(file, source);
  writtenPluginData.add(name);
  return true;
}

/**
 * 删除不再归属当前插件的数据模块（下游反馈 G1）：无 owner 标记 / owner 不在存活
 * 插件列表 = 无主 → 删。升级前的老文件没有标记，按下游要求同样删除（产物可再生）。
 * 调用点 = generateRoutes 末尾（本轮写入之后），build/全量重建/dev 的每次 gen 都覆盖。
 */
export function prunePluginData(plugins: Array<MarkoPressPlugin>): Array<string> {
  if (!existsSync(PLUGIN_DATA_DIR)) return [];
  const live = new Set(plugins.map((p) => p.name));
  const removed: Array<string> = [];
  for (const entry of readdirSync(PLUGIN_DATA_DIR)) {
    if (!entry.endsWith(".js")) continue;
    const file = join(PLUGIN_DATA_DIR, entry);
    const owner = ownerOf(readFileSync(file, "utf-8"));
    if (owner && live.has(owner)) continue;
    rmSync(file);
    removed.push(entry);
  }
  return removed;
}

/**
 * 插件专属 ctx 视图：setData 在闭包里捕获 owner，不依赖「当前插件」共享状态——
 * contentSynced/routesGenerated 串行跑、pageData/transformBody 并发渲染也不会串味。
 */
export function pluginCtxFor(ctx: PluginCtx, plugin: MarkoPressPlugin): PluginCtx {
  return {
    ...ctx,
    setData: (name: string, value: unknown) => writePluginData(name, value, plugin.name).then(() => {}),
  };
}

// ── 槽位声明校验（UI 槽位契约，docs/plugin-design.md §5.3）──────────────────

/**
 * 一个槽位只允许一个实现（Marko taglib 同名注册是静默 last-wins，两个搜索插件
 * 同装会得到无声的错误那个）；槽位名必须在保留命名空间 `mp-*` 内。
 * 装配期调用（content.ts setup），fail fast。
 */
/**
 * mp-* 命名空间治理（装配期 fail fast，content.ts setup 调用）：
 *  - 插件槽位名必须 mp-* 且全站唯一（原有）
 *  - 插件槽位不得与 ACTIVE 主题的 tag 同名——生成器 gating 写出的 <mp-xxx/> 走
 *    taglib 发现，主题包同名 tag 会顶包（多主题撞名的同款机制）
 *  - 用户组件目录（.markopress/components）禁止 mp-* 前缀——与插件 tag 在
 *    taglib 发现层撞名，且段提取顺序在前会遮蔽管线的 <mp-image>
 */
export function validateNamespace(
  plugins: Array<MarkoPressPlugin>,
  theme?: { name: string; dir: string; tagsDir: string },
  componentsDir?: string,
): void {
  validatePluginSlots(plugins);
  const slots = plugins.flatMap((p) => p.slots ?? []);

  if (theme) {
    const themeTags = listMarkoTags(theme);
    for (const slot of slots) {
      if (themeTags.has(slot)) {
        throw new Error(
          `[markopress] plugin slot <${slot}> collides with a tag shipped by theme "${theme.name}" — a plugin slot and a theme tag may not share a name`,
        );
      }
    }
  }

  if (componentsDir && existsSync(componentsDir)) {
    const offenders = readdirSync(componentsDir)
      .filter((f) => f.endsWith(".marko") && f.startsWith("mp-"))
      .map((f) => f.replace(/\.marko$/, ""));
    if (offenders.length) {
      throw new Error(
        `[markopress] user components may not use the reserved "mp-*" prefix: ${offenders.join(", ")} (in ${relative(ROOT, componentsDir)}) — rename them; mp-* is reserved for framework/plugin/theme tags`,
      );
    }
  }
}

function listMarkoTags(theme: { dir: string; tagsDir: string }): Set<string> {
  const tags: Array<string> = [];
  const dir = join(theme.dir, theme.tagsDir);
  if (existsSync(dir)) {
    for (const f of readdirSync(dir)) if (f.endsWith(".marko")) tags.push(f.replace(/\.marko$/, ""));
  }
  return new Set(tags);
}

/**
 * 装配期字面量密钥扫描（strapi-loader-design §7）：config 源文本里
 * `token:`/`secret:`/`password:`/`apiKey:` 后跟字符串字面量 ⇒ fail fast。
 * 运行时无法区分字面量与 process.env 求值结果（config 模块求值后都是 string），
 * 源码扫描是启发式——只扫主 config 文本，从其他模块导入的值扫不到（纵深防御，
 * 非安全边界）。前车之鉴：pdflux 源仓库把 prod token 明文提交在 gatsby-config.js。
 */
export function assertNoLiteralSecrets(configPath: string): void {
  if (!existsSync(configPath)) return;
  const source = readFileSync(configPath, "utf-8");
  const pattern = /\b(token|secret|password|apiKey)\s*:\s*(["'`])(?:(?!\2).)+\2/;
  const match = source.match(pattern);
  if (match) {
    throw new Error(
      `[markopress] ${relative(ROOT, configPath)} 检测到字面量密钥（${match[1]}: "…"）——密钥只从环境变量读（如 ${match[1]}: process.env.MY_TOKEN）；字面量提交进 git 是真实事故来源（pdflux 前车之鉴）`,
    );
  }
}

export function validatePluginSlots(plugins: Array<MarkoPressPlugin>): void {
  const owners = new Map<string, string>();
  for (const plugin of plugins) {
    for (const slot of plugin.slots ?? []) {
      if (!/^mp-[a-z][a-z0-9-]*$/.test(slot)) {
        throw new Error(
          `[markopress] plugin "${plugin.name}" declares slot "${slot}" — slot names must be in the reserved "mp-*" namespace`,
        );
      }
      const owner = owners.get(slot);
      if (owner) {
        throw new Error(
          `[markopress] slot <${slot}> is claimed by both "${owner}" and "${plugin.name}" — one slot, one implementation (swap = swap the plugin)`,
        );
      }
      owners.set(slot, plugin.name);
    }
  }
}

// ── contentSynced 编排（全局单链：同插件串行、跨插件按声明序）──────────────

/**
 * 插件钩子的失败分流（contentSynced / routesGenerated 共用；plugin-design §4，下游反馈 D1）：
 *   build = 硬失败——返回待抛错误（报错带插件名、原始错误挂 cause）。此前逐插件吞错只打
 *   日志，坏插件的数据照样缺席/沿用旧文件，build 还 exit 0；
 *   dev   = 日志降级——带插件名打日志并返回 undefined，调用方继续跑下一个插件。
 * build / dev 由 MARKOPRESS_PHASE 区分（与图片管线同一个开关）。dev 启动首轮在
 * rspack-dev 置 phase 之前执行（prepare 内）——env 未设时按 dev 语义处理，恰是想要的。
 */
function pluginHookFailure(plugin: MarkoPressPlugin, hook: string, error: unknown): Error | undefined {
  const message = error instanceof Error ? error.message : String(error);
  if (process.env.MARKOPRESS_PHASE === "build") {
    return new Error(
      `[markopress] plugin "${plugin.name}" ${hook} failed — build aborted: ${message}`,
      { cause: error },
    );
  }
  console.error(`[markopress] plugin "${plugin.name}" ${hook} failed: ${message}`);
  return undefined;
}

/** 串行执行插件的 contentSynced（读路径：store 就绪后；同插件串行、跨插件按声明序）。 */
export async function runContentSynced(
  plugins: Array<MarkoPressPlugin>,
  ctx: PluginCtx,
  changed: ContentChange | undefined,
): Promise<void> {
  for (const plugin of plugins) {
    if (!plugin.contentSynced) continue;
    try {
      await plugin.contentSynced(pluginCtxFor(ctx, plugin), changed);
    } catch (error) {
      const hard = pluginHookFailure(plugin, "contentSynced", error);
      if (hard) throw hard;
    }
  }
}

/**
 * 串行执行插件的 routesGenerated（生成期：generateRoutes 末尾、路由表定稿后）。
 * 失败语义与 contentSynced 同款（pluginHookFailure）：build 硬失败、dev 日志降级。
 */
export async function runRoutesGenerated(
  plugins: Array<MarkoPressPlugin>,
  ctx: PluginCtx,
  routes: Array<RouteInfo>,
): Promise<void> {
  for (const plugin of plugins) {
    if (!plugin.routesGenerated) continue;
    try {
      await plugin.routesGenerated(pluginCtxFor(ctx, plugin), routes);
    } catch (error) {
      const hard = pluginHookFailure(plugin, "routesGenerated", error);
      if (hard) throw hard;
    }
  }
}

/** 进程级单飞链：保证同插件的 contentSynced 绝不并发（全量/增量共用一条队列）。 */
let syncChain: Promise<void> = Promise.resolve();

/**
 * 入队一次 contentSynced。返回的 promise 在本轮跑完时 resolve；build 语义下失败
 * reject（await pluginsReady 的调用方上抛，rspack-shared prepare / vite config 钩子）。
 * 链自身吞错以存活：上一轮拒绝不断链，下一轮照常入队执行。
 */
export function enqueueContentSynced(
  plugins: Array<MarkoPressPlugin>,
  ctx: PluginCtx,
  changed: ContentChange | undefined,
): Promise<void> {
  const run = syncChain.then(() => runContentSynced(plugins, ctx, changed));
  syncChain = run.catch(() => {});
  return run;
}
