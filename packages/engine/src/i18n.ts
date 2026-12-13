// i18n 构建期模式的装配层（docs/i18n-design.md）。
//
// 归属：配置归一化在 plugins.ts（I18nSettings，同 images 的既有模式）；这里是三个消费点
// 共用的无状态逻辑——
//   ① 集合展开（content.ts setup）：按目录约定把 glob 集合重建为 N 份 per-locale 变体（决策 H）
//   ② 配对表 alternates（gen-routes）：跨语言同相对路径/id = 互为翻译（hreflang 与切换器的数据源）
//   ③ 静态助手 .markopress/i18n.js 的源码：生成的布局 / 404 包装渲染期从 $global.url 推导
//      语言（决策 G——dev 真实请求与 SSG 逐 URL 渲染同一条代码路径）
// 内容层（src/content/）不认 i18n：展开只是换 base/pattern 重建 glob loader，
// store/digest/untouched 全套机制零改动。
import { existsSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CollectionConfig } from "./content/index.ts";
import { glob, globOptions } from "./content/loaders/glob.ts";
import type { I18nSettings } from "./plugins.ts";
import { ROOT } from "./paths.ts";

/** 集合的语言归属（SyncedContent.collectionLocales 的值） */
export interface CollectionLocale {
  /** 用户声明的集合名（展开名 docs@zh 的基名 docs；默认语言 = 自己的名字） */
  baseName: string;
  /** 该集合内容的语言 code */
  locale: string;
  /** loader base（绝对路径） */
  base: string;
}

export interface ExpandedCollections {
  collections: Record<string, CollectionConfig>;
  /** 集合名 → 语言归属；未声明 i18n = 空表 */
  locales: Map<string, CollectionLocale>;
}

/** 展开集合名：docs + zh → docs@zh（"@" 对文件系统与两路虚拟模块解析都是安全字符） */
export function localeCollectionName(base: string, locale: string): string {
  return `${base}@${locale}`;
}

/** glob 的 base/root 选项 → 绝对路径（与 loader 自身的解析规则一致：相对路径按 cwd） */
function toPath(value: string | URL | undefined): string {
  return value instanceof URL ? fileURLToPath(value) : resolve(value ?? ".");
}

/**
 * 集合展开（i18n-design §4.1）。声明了 i18n 时对每个集合：
 *   默认语言——名字、base 不变，pattern 追加其余 locale 目录的负向（`!zh/**`）：locale
 *     目录中途出现也不会被默认集合误收，行为与无 i18n 站一致；
 *   其余语言 <l>——名字 `<name>@<l>`，base = <base>/<l>（locale 目录内的相对路径 = id，
 *     与默认语言同形 ⇒ 配对免费成立），route.prefix 组合为 `<l>/<用户 prefix>`。
 * locale 目录不存在 ⇒ 跳过 + 一行 info（会话中途新建需重启 dev）。非 glob loader ⇒ fail fast。
 * 未声明 i18n ⇒ 原样返回（零配置路径不受任何影响）。
 */
export function expandCollections(
  declared: Record<string, CollectionConfig>,
  i18n: I18nSettings | undefined,
): ExpandedCollections {
  if (!i18n) return { collections: declared, locales: new Map() };
  const others = i18n.locales.filter((locale) => locale.code !== i18n.defaultLocale);
  const collections: Record<string, CollectionConfig> = {};
  const locales = new Map<string, CollectionLocale>();
  for (const [name, collection] of Object.entries(declared)) {
    const options = globOptions(collection.loader);
    if (!options) {
      throw new Error(
        `[markopress] i18n 暂只支持 glob 集合：集合 "${name}" 的 loader 是 "${collection.loader.name}"（strapi/自定义 loader 的多语言见 docs/i18n-design.md R3）`,
      );
    }
    if (name.includes("@")) {
      throw new Error(
        `[markopress] i18n 下集合名不能含 "@"（展开名 ${name}@<locale> 的保留分隔符）：重命名集合 "${name}"`,
      );
    }
    const base = toPath(options.base);
    collections[name] = {
      ...collection,
      loader:
        others.length > 0
          ? glob({
              ...options,
              pattern: [
                ...(Array.isArray(options.pattern) ? options.pattern : [options.pattern]),
                ...others.map((locale) => `!${locale.code}/**`),
              ],
            })
          : collection.loader,
    };
    locales.set(name, { baseName: name, locale: i18n.defaultLocale, base });

    for (const { code } of others) {
      const localeBase = resolve(base, code);
      const expanded = localeCollectionName(name, code);
      if (declared[expanded]) {
        throw new Error(
          `[markopress] 集合名撞车："${expanded}" 已被声明，但它也是 i18n 为集合 "${name}" 的 ${code} 语言保留的展开名——重命名其一`,
        );
      }
      if (!existsSync(localeBase)) {
        console.info(
          `[markopress] i18n：${relative(ROOT, localeBase) || localeBase} 不存在——集合 "${name}" 暂无 ${code} 内容（新建该目录后需重启 dev）`,
        );
        continue;
      }
      collections[expanded] = {
        ...collection,
        loader: glob({
          ...options,
          base: localeBase,
          // root 默认 = base：locale 变体的 filePath 相对 locale 目录（资产归属层按集合自己的
          // base 解析，root === base 的不变式保持）；用户显式给了 root 才跟着下探一层
          ...(options.root === undefined ? {} : { root: resolve(toPath(options.root), code) }),
        }),
        ...(collection.route === false
          ? {}
          : { route: { prefix: [code, ...(collection.route ? [collection.route.prefix] : [])].join("/") } }),
      };
      locales.set(expanded, { baseName: name, locale: code, base: localeBase });
    }
  }
  return { collections, locales };
}

// ── 配对表 ──────────────────────────────────────────────────────────────────

/** 一页在某语言下的归属：key = 跨语言可比的内容键（集合侧 = 基名 + entry id；用户页 = 剥掉 locale 首段的路径） */
export interface AlternatePair {
  key: string;
  locale: string;
  route: string;
}

/**
 * route → { locale → route }。只在两种以上语言都存在时进表——缺译页没有条目
 * （缺译 = 该语言的 URL 不存在，不顶替渲染，决策 C），切换器据此回退到目标语言根。
 */
export function alternatesFor(pairs: Array<AlternatePair>): Record<string, Record<string, string>> {
  const groups = new Map<string, Map<string, string>>();
  for (const { key, locale, route } of pairs) {
    let group = groups.get(key);
    if (!group) groups.set(key, (group = new Map()));
    group.set(locale, route);
  }
  const alternates: Record<string, Record<string, string>> = {};
  for (const group of groups.values()) {
    if (group.size < 2) continue;
    const entry = Object.fromEntries(group);
    for (const route of group.values()) alternates[route] = entry;
  }
  return alternates;
}

/**
 * 用户页的语言归属（i18n-design §4.2）：pages/zh/showcase.marko → { locale: zh, id: showcase }；
 * 首段不是非默认 locale ⇒ 默认语言、id 原样。只用于配对表——路由本身不需要它
 * （pages/zh/… 本来就落 /zh/…，user-pages 现有规则零改动）。
 */
export function userPageLocale(rel: string, i18n: I18nSettings): { locale: string; id: string } {
  const id = rel.replace(/\.marko$/, "");
  const [first, ...rest] = id.split("/");
  const isLocale = first !== undefined && first !== i18n.defaultLocale && i18n.locales.some((l) => l.code === first);
  return isLocale ? { locale: first, id: rest.join("/") } : { locale: i18n.defaultLocale, id };
}

// ── 静态助手 .markopress/i18n.js ─────────────────────────────────────────────

/**
 * 渲染期语言推导（决策 G）。布局文件保持静态（文件内容不变 = 死锁纪律不破），语言在
 * 每次渲染时从 $global.url.pathname 算出；数据经 ./site.json 模块 import。同 page-nav.js
 * 模式：write-if-changed，内容永不变化。
 */
export const I18N_HELPER_SOURCE = `// 静态生成（markopress gen-routes）：i18n 助手（docs/i18n-design.md §4.4）。
// 本文件永不变化；站点数据经 ./site.json 模块 import 取（变更走模块图失效，同 page-nav.js）。
// 只在声明了 i18n 的站点生成——生成的布局 / 404 包装在渲染期从 $global.url.pathname
// 推导语言（dev 真实请求与 SSG 逐 URL 渲染同一条代码路径）。
import site from "./site.json"

// 子路径部署（config.base）：$global.url.pathname 是完整路径（markopack 只在路由
// 匹配处剥 base，invoke 收到的 url 未剥），语言推导前先剥。URL 对象的 pathname 是
// 百分号编码形态（非 ASCII base 如 "/文档/" → "/%E6%96%87%E6%A1%A3/"），两种都试；
// 无 base 站点零改写
var BASE = site.base || "/"
var WIRE_BASE = encodeURI(BASE)
function stripBase(pathname) {
  var p = String(pathname ?? "/")
  if (BASE === "/") return p
  if (p === BASE.slice(0, -1) || p === WIRE_BASE.slice(0, -1)) return "/"
  if (p.startsWith(WIRE_BASE)) return p.slice(WIRE_BASE.length - 1)
  if (p.startsWith(BASE)) return p.slice(BASE.length - 1)
  return p
}

/** URL → locale code：首个路径段命中 locales 即该语言；无匹配（含未知前缀）= defaultLocale */
export function localeOf(pathname) {
  const first = stripBase(pathname).split("/")[1]
  return Object.hasOwn(site.locales, first) ? first : site.defaultLocale
}

/** 切换器数据（主题顶栏）：当前页在目标语言有配对 → 配对页；无配对 → 目标语言根。
 *  输入是带 base 的完整 pathname；alternates 的值 / 语言根在 site.json 侧已带前缀 */
export function switchTargets(pathname) {
  const current = localeOf(pathname)
  const route = stripBase(pathname).replace(/\\/+$/, "") || "/"
  const paired = site.alternates[route]
  return Object.entries(site.locales).map(([code, locale]) => ({
    code,
    label: locale.label,
    current: code === current,
    href: (paired && paired[code]) || locale.root,
  }))
}
`;
