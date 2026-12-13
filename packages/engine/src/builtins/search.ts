// search 插件 —— R3 试金石 #3：本地全文搜索（MiniSearch）+ 第一个带 UI 槽位的插件。
//
// 契约：docs/plugin-design.md §5.3。三层分工（换搜索方案 = 换插件包，槽位不变）：
//   索引生产（本文件，服务端）：contentSynced → store 直建 → setData 序列化。
//     渲染走 ctx.render 共享 digest 缓存（与页面渲染零重复）——这是 store 常驻服务端
//     的架构红利：dev 即可搜索（Pagefind 类产物索引方案做不到，见 plugin-design.md §7）。
//   索引交付：virtual:mp/plugin/search 数据模块（本插件内部形状，非公共 API）。
//   UI：tags/mp-search.marko 实现 <mp-search> 保留槽位（theme-docs 顶栏预留位）。
//
// 增量：changed 轮 O(变更)——变更/删除页 discard 其节文档，变更页重渲染后 add，
// 其余文档不动；随后整体序列化一次（write-if-changed，无变化零文件事件）。
import MiniSearch from "minisearch";
import { baseNameOf, type LocaleSettingsLike } from "./locale.ts";
import { SEARCH_OPTIONS, type SearchDoc } from "./search-options.ts";

export interface SearchOptions {
  /**
   * 纳入索引的集合名；缺省 = 全部集合（perf 夹具这类大集合应显式排除）。多语言站按
   * 基名命中：["docs"] 也含展开名 docs@zh（R1 索引全部语言；按语言分索引是 R2）
   */
  collections?: string[];
  /** entry.data 里当作页面标题的字段名；默认 "title" */
  titleField?: string;
  /**
   * UI 文案语言（BCP-47，按主子标签命中内置词典："en-US" → en 词典）；缺省 zh。
   * 内置词典见 SEARCH_LABEL_PACKS；没有词典的语言回落中文并给一条警告——用 labels 补差
   */
  lang?: string;
  /** 逐键覆盖（叠加在 lang 选中的词典之上）；`empty` 里的 `{query}` 占位符替换为当前查询 */
  labels?: Partial<SearchLabels>;
  /**
   * 把 entry.data 的字段值纳入索引（data-only 集合的可搜面，反馈 C1）：集合名（按
   * 基名命中 i18n 展开名）→ 点路径数组，如 { albums: ["tracks.name", "artist"] }。
   * 点路径逐段下钻，途中遇数组摊平（tracks.name → 每首曲目一条）；叶子值只收
   * string / number / boolean（对象、undefined 跳过）。**每个值一条文档**（不拼接）：
   * text = 值、heading = 值（结果行显示「页面标题 · 值」，如「看见 · 动静」）、
   * url = 条目页（无锚点）——搜歌名定位到专辑页正是这个形状
   */
  fields?: Record<string, string[]>;
}

/** <mp-search> 的 UI 文案面；`empty` 里的 `{query}` 占位符替换为当前查询 */
export interface SearchLabels {
  /** 触发按钮的可见文字 */
  button: string;
  /** 触发按钮与弹层的无障碍名称（aria-label） */
  dialog: string;
  placeholder: string;
  /** 索引首次加载中 */
  loading: string;
  /** 索引尚未产出（dev 冷启动） */
  unavailable: string;
  empty: string;
}

/** 内置 UI 文案词典（键 = BCP-47 主子标签，小写）；加语言 = 加一个键 */
export const SEARCH_LABEL_PACKS: Record<string, SearchLabels> = {
  zh: {
    button: "搜索",
    dialog: "搜索文档",
    placeholder: "搜索文档…",
    loading: "索引加载中…",
    unavailable: "索引尚未就绪，请稍后重试",
    empty: "没有匹配「{query}」的结果",
  },
  en: {
    button: "Search",
    dialog: "Search documentation",
    placeholder: "Search documentation…",
    loading: "Loading index…",
    unavailable: "Search is not ready yet, try again shortly",
    empty: 'No results for "{query}"',
  },
};

/** UI 文案静态数据模块的名字（plugin-data/<name>.js → virtual:mp/plugin/<name>） */
export const SEARCH_UI_MODULE = "search-ui";

// 与 markopress 的 MarkoPressPlugin / PluginCtx / ContentChange 结构兼容的最小面
// （同 rss：不 import app 类型——插件包不反向依赖 app 的 scripts/）。
interface SearchEntry {
  id: string;
  slug: string;
  contentType?: string;
  body?: string;
  data: Record<string, unknown>;
}

interface SearchCtx {
  config: { collections: Record<string, unknown> };
  store: {
    values(name: string): Array<SearchEntry>;
    get(name: string, id: string): SearchEntry | undefined;
  };
  /** route:false 的集合返回 null——跳过（搜索结果点了没地方去） */
  urlOf(collection: string, id: string): string | null;
  render(entry: SearchEntry): Promise<{ segments: Array<{ type: string; html: string }> }>;
  setData(name: string, value: unknown): Promise<void>;
  /** 多语言设置（未声明 i18n = undefined） */
  i18n?: LocaleSettingsLike;
}

interface SearchContentChange {
  changed: Array<{ collection: string; id: string }>;
  removed: Array<{ collection: string; id: string }>;
}

/** 渲染后 html → 纯文本（去标签 + 基本实体解码 + 折叠空白；代码块内容保留可搜） */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/g, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// h2/h3（与 TOC 同层级）且带 id 的标题为节边界：h1 是页标题已入 title 字段，
// h4+ 留在节内文本。rehype-slug 保证渲染产物的 heading 都有 id（属性序不定，id 非首位也命中）。
const SECTION_RE = /<h([23])[^>]*?\bid="([^"]+)"[^>]*>([\s\S]*?)<\/h\1>/g;

/**
 * 单页渲染 html → 节文档数组（纯函数，单测覆盖）。首个标题前的引言自成一节
 * （heading 空）；无 h2/h3 时整页一节。空节（纯空白文本）丢弃。h3 节的 path
 * = [所在 h2 的标题]（面包屑）；h2 节与引言的 path 为空。
 */
export function buildSearchDocs(
  html: string,
  page: { collection: string; id: string; title: string; url: string },
): SearchDoc[] {
  const base = `${page.collection}/${page.id}`;
  const docs: SearchDoc[] = [];
  let slug = "";
  let heading = "";
  let h2 = "";
  let path: string[] = [];
  let start = 0;
  const push = (end: number) => {
    const text = htmlToText(html.slice(start, end));
    if (text) {
      docs.push({
        id: slug ? `${base}#${slug}` : base,
        url: slug ? `${page.url}#${slug}` : page.url,
        title: page.title,
        heading,
        path,
        text,
      });
    }
  };
  for (const match of html.matchAll(SECTION_RE)) {
    push(match.index ?? 0); // 上一节到本标题前为止
    start = (match.index ?? 0) + match[0].length; // 节文本从标题之后开始（标题入 heading 字段）
    slug = match[2];
    heading = htmlToText(match[3]);
    if (match[1] === "2") {
      h2 = heading;
      path = [];
    } else {
      path = h2 ? [h2] : []; // h2 之前出现的 h3 没有祖先
    }
  }
  push(html.length);
  return docs;
}

/**
 * 点路径取 data 值（fields 选项的实现，纯函数）：逐段下钻，途中遇数组摊平后继续
 * （tracks.name → 每首曲目一条）；叶子值只收 string / number / boolean（对象、
 * undefined 跳过——不猜怎么拼）。路径里全部叶子值保序返回。导出供测试。
 */
export function fieldValues(data: Record<string, unknown>, fieldPath: string): string[] {
  let current: unknown[] = [data];
  for (const segment of fieldPath.split(".")) {
    const next: unknown[] = [];
    for (const value of current) {
      if (Array.isArray(value)) {
        // 摊平：数组每项各自下钻同一段（tracks.name → item.name）
        next.push(...value.map((item) => (item && typeof item === "object" ? (item as Record<string, unknown>)[segment] : undefined)));
      } else if (value && typeof value === "object") {
        next.push((value as Record<string, unknown>)[segment]);
      }
    }
    current = next;
  }
  // 叶子收集：类型枚举收值；**叶子本身是数组**（tags: ["x","y"]——路径没有更深的下钻段）
  // 逐项摊平——与中段数组同语义（每值一条）
  const out: string[] = [];
  const collect = (value: unknown): void => {
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      out.push(String(value));
    } else if (Array.isArray(value)) {
      for (const item of value) collect(item);
    }
  };
  for (const value of current) collect(value);
  return out;
}

export function search(options: SearchOptions = {}) {
  const titleField = options.titleField ?? "title";
  // fields 选项按基名命中（与 collections 同语义）：fields.albums 对 i18n 展开名
  // albums@zh 同样生效——文档按基名声明一次即可
  const fieldsOf = new Map(Object.entries(options.fields ?? {}));
  // 文案 = lang 选中的内置词典 + labels 逐键覆盖（装配期定死 → staticData）
  const primary = options.lang?.split("-")[0].toLowerCase();
  const pack = SEARCH_LABEL_PACKS[primary ?? "zh"] ?? SEARCH_LABEL_PACKS.zh;
  if (primary !== undefined && primary !== "zh" && pack === SEARCH_LABEL_PACKS.zh) {
    console.warn(
      `[markopress] search: 内置 UI 文案没有 "${options.lang}" 的词典，回落中文——其余语言用 labels 逐键自定义`,
    );
  }
  const labels: SearchLabels = { ...pack, ...options.labels };
  let index: MiniSearch<SearchDoc> | undefined;
  /** pageKey（collection/id）→ 该页节文档 id 列表（增量轮 discard 用） */
  let sectionsOf = new Map<string, string[]>();

  return {
    name: "search",
    slots: ["mp-search"],
    // UI 文案是配置的纯函数：装配期落盘（编译前必存在），<mp-search> 静态 import；
    // 索引依赖内容，只能走 contentSynced 的 setData（懒加载）
    staticData: {
      [SEARCH_UI_MODULE]: { labels },
    },

    async contentSynced(ctx: SearchCtx, changed?: SearchContentChange): Promise<void> {
      const declared = options.collections;
      const names = new Set(declared ?? Object.keys(ctx.config.collections));
      if (declared && ctx.i18n) {
        // 显式写集合名时按基名命中：["docs"] 也纳入展开集合 docs@zh
        for (const collection of Object.keys(ctx.config.collections)) {
          if (!names.has(collection) && names.has(baseNameOf(collection, ctx.i18n))) {
            names.add(collection);
          }
        }
      }

      const docsOf = async (collection: string, entry: SearchEntry): Promise<SearchDoc[]> => {
        const url = ctx.urlOf(collection, entry.id);
        // route:false 的集合无 per-entry URL——结果点了没地方去，跳过（渲染也省了）
        if (url === null) return [];
        // 404 是站点 chrome 页不是内容——不进索引（与 rss/sitemap/侧边栏同哲学）。
        // 按 entry id 判（urlOf 已带 base 前缀，比 path 免疫前缀）
        if (entry.id === "404") return [];
        const title =
          typeof entry.data[titleField] === "string"
            ? (entry.data[titleField] as string)
            : entry.slug || entry.id;
        const base = { collection, id: entry.id, title, url };
        // data-only 条目无 body 可渲染——跳过 ctx.render（0.4.0 起它对无 body 返回
        // 空 segments 不抛错，但渲染是白费）；有 body 的走共享 digest 缓存
        const docs = buildSearchDocs(
          entry.body === undefined ? "" : (await ctx.render(entry)).segments.map((s) => s.html).join("\n"),
          base,
        );
        // 标题级兜底（反馈 C1）：无正文条目的 buildSearchDocs 为 0 条——每条目至少
        // 一条标题文档，让「动静」能搜到 /album/动静。有正文的条目首节 text 已含
        // 标题（渲染 html 的 h1 进文本），不重复兜底
        if (docs.length === 0) {
          docs.push({ id: `${collection}/${entry.id}`, url, title, heading: "", path: [], text: title });
        }
        // fields 声明面（反馈 C1）：entry.data 的值进索引——data-only 条目的主可搜面。
        // 每个值一条文档；基名命中（fields.albums 对展开名 albums@zh 同样生效）
        const fieldPaths = fieldsOf.get(baseNameOf(collection, ctx.i18n)) ?? [];
        for (const fieldPath of fieldPaths) {
          let n = 0;
          for (const value of fieldValues(entry.data, fieldPath)) {
            docs.push({
              id: `${collection}/${entry.id}#field:${fieldPath}:${n++}`,
              url,
              title,
              heading: value,
              path: [],
              text: value,
            });
          }
        }
        return docs;
      };

      const discardPage = (pageKey: string) => {
        const ids = sectionsOf.get(pageKey);
        if (!ids) return;
        for (const id of ids) {
          // 不在索引里（重复事件/上一轮已丢）时 MiniSearch 会抛——幂等处理
          try {
            index?.discard(id);
          } catch {
            /* id already gone */
          }
        }
        sectionsOf.delete(pageKey);
      };

      if (!changed || !index) {
        // 全量轮：dev 启动 / config 变更后的重建（渲染缓存与页面共享，边际成本 = 分词+建索引）
        // 先在局部变量里建完、成功后再提交：中途抛错不留半成品。否则 index 已非空
        // （空实例），下一轮增量会在它上面只加被改的页，把残缺索引当完整产物写出去；
        // 不提交则下一轮 !index 仍成立，自动重走全量
        const nextIndex = new MiniSearch<SearchDoc>(SEARCH_OPTIONS);
        const nextSections = new Map<string, string[]>();
        const docs: SearchDoc[] = [];
        for (const collection of names) {
          for (const entry of ctx.store.values(collection)) {
            const page = await docsOf(collection, entry);
            nextSections.set(`${collection}/${entry.id}`, page.map((doc) => doc.id));
            docs.push(...page);
          }
        }
        nextIndex.addAll(docs);
        index = nextIndex;
        sectionsOf = nextSections;
      } else {
        // 增量轮：O(变更)——slug 改名天然覆盖（旧 id 进 removed、新 id 进 changed）
        for (const { collection, id } of [...changed.changed, ...changed.removed]) {
          discardPage(`${collection}/${id}`);
        }
        for (const { collection, id } of changed.changed) {
          if (!names.has(collection)) continue;
          const entry = ctx.store.get(collection, id);
          if (!entry) continue;
          const page = await docsOf(collection, entry);
          sectionsOf.set(`${collection}/${id}`, page.map((doc) => doc.id));
          index.addAll(page);
        }
      }
      await ctx.setData("search", { index: index.toJSON() });
    },
  };
}
