// i18n 构建期模式 R1（docs/i18n-design.md）：配置归一化 / 集合展开（含真实 sync 与增量
// 事件归属）/ 配对表 / 用户页语言 / 分语言建树 / 生成模板与静态助手 / 内置三件的语言处理 /
// watcher 去嵌套。每块都带单语言对照断言——未声明 i18n = 原样，是整个模式的底线。
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { baseNameOf, localeSuffix } from "../src/builtins/locale.ts";
import { rss } from "../src/builtins/rss.ts";
import { search } from "../src/builtins/search.ts";
import type { CollectionConfig, ContentConfig, DataEntry } from "../src/content/index.ts";
import { glob, globOptions } from "../src/content/loaders/glob.ts";
import {
  alternatesFor,
  expandCollections,
  I18N_HELPER_SOURCE,
  localeCollectionName,
  userPageLocale,
} from "../src/i18n.ts";
import {
  buildSiteData,
  layoutTemplate,
  notFoundTemplate,
  PAGE_NAV_SOURCE,
  type PageProjection,
  pageTemplate,
  projectPage,
} from "../src/gen-routes.ts";
import { normalizeI18nConfig, type I18nSettings, type ThemeOptions } from "../src/plugins.ts";
import type { SidebarNode } from "../src/sidebar.ts";
import { nestsIn, outermostDirs } from "../src/watch-dirs.ts";
import { makeFixture } from "./content/helpers.ts";

const settings: I18nSettings = normalizeI18nConfig({
  defaultLocale: "en",
  locales: ["en", { code: "zh", label: "简体中文" }, "ja"],
})!;

describe("normalizeI18nConfig", () => {
  it("未声明 = undefined（单语言站零影响的根）", () => {
    expect(normalizeI18nConfig(undefined)).toBeUndefined();
  });

  it("字符串 locale → code，label 缺省 = code；对象保留 label / site", () => {
    expect(
      normalizeI18nConfig({
        defaultLocale: "en",
        locales: ["en", { code: "zh-CN", label: "简体中文", site: "马可" }],
      }),
    ).toEqual({
      defaultLocale: "en",
      locales: [
        { code: "en", label: "en" },
        { code: "zh-CN", label: "简体中文", site: "马可" },
      ],
    });
  });

  it.each([
    ["defaultLocale 非法", { defaultLocale: "zh/cn", locales: ["zh/cn"] }],
    ["locales 为空", { defaultLocale: "en", locales: [] }],
    ["code 非法", { defaultLocale: "en", locales: ["en", "zh cn"] }],
    ["code 是 Object 原型名", { defaultLocale: "en", locales: ["en", "constructor"] }],
    ["code 重复", { defaultLocale: "en", locales: ["en", "zh", "zh"] }],
    ["defaultLocale 不在 locales", { defaultLocale: "en", locales: ["zh"] }],
  ])("fail fast：%s", (_name, config) => {
    expect(() => normalizeI18nConfig(config as never)).toThrow(/\[markopress\] config\.i18n/);
  });
});

describe("expandCollections（集合展开，决策 H）", () => {
  let dir = "";
  let base = "";
  const declared = (route?: CollectionConfig["route"]) => ({
    docs: { loader: glob({ base, pattern: "**/*.tmd" }), ...(route ? { route } : {}) } satisfies CollectionConfig,
  });

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), "mp-i18n-"));
    base = join(dir, "content");
    // 只有 zh 目录存在（ja 不存在 ⇒ 展开时跳过）
    await mkdir(join(base, "zh"), { recursive: true });
  });
  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("展开名：<base>@<locale>", () => {
    expect(localeCollectionName("docs", "zh")).toBe("docs@zh");
  });

  it("未声明 i18n：原样返回（同一引用）", () => {
    const input = declared();
    const expanded = expandCollections(input, undefined);
    expect(expanded.collections).toBe(input);
    expect(expanded.locales.size).toBe(0);
  });

  it("默认语言：名字 / base 不变，pattern 追加其余语言目录的负向", () => {
    const expanded = expandCollections(declared(), settings);
    expect(globOptions(expanded.collections.docs.loader)).toMatchObject({
      base,
      pattern: ["**/*.tmd", "!zh/**", "!ja/**"],
    });
    expect(expanded.collections.docs.route).toBeUndefined();
    expect(expanded.locales.get("docs")).toEqual({ baseName: "docs", locale: "en", base });
  });

  it("其余语言：名字带后缀、base 下探一层、route.prefix 组合 <locale>/<用户 prefix>", () => {
    const expanded = expandCollections(declared({ prefix: "guide" }), settings);
    const zh = expanded.collections["docs@zh"];
    expect(globOptions(zh.loader)).toMatchObject({ base: join(base, "zh"), pattern: "**/*.tmd" });
    expect(zh.route).toEqual({ prefix: "zh/guide" });
    expect(zh.loader.watchDirs).toEqual([join(base, "zh")]);
    expect(expanded.locales.get("docs@zh")).toEqual({
      baseName: "docs",
      locale: "zh",
      base: join(base, "zh"),
    });
  });

  it("locale 目录不存在 ⇒ 跳过（ja 没有内容就没有 docs@ja）", () => {
    const expanded = expandCollections(declared(), settings);
    expect(Object.keys(expanded.collections)).toEqual(["docs", "docs@zh"]);
  });

  it("route:false 的集合：变体同样不产路由", () => {
    const expanded = expandCollections({ docs: { ...declared().docs, route: false } }, settings);
    expect(expanded.collections["docs@zh"].route).toBe(false);
  });

  it("只有默认语言：默认集合保持原 loader 实例（无负向 pattern 可加）", () => {
    const input = declared();
    const expanded = expandCollections(input, { defaultLocale: "en", locales: [{ code: "en", label: "en" }] });
    expect(expanded.collections.docs.loader).toBe(input.docs.loader);
  });

  it("非 glob loader fail fast；集合名含 @ fail fast；展开名撞车 fail fast", () => {
    const custom = { loader: { name: "custom", load: async () => {} } } as unknown as CollectionConfig;
    expect(() => expandCollections({ docs: custom }, settings)).toThrow(/暂只支持 glob 集合/);
    expect(() => expandCollections({ "a@b": declared().docs }, settings)).toThrow(/不能含 "@"/);
    expect(() =>
      expandCollections({ ...declared(), "docs@zh": declared().docs }, settings),
    ).toThrow(/撞车/);
  });
});

describe("展开后的 sync 与增量事件归属（真实 loader）", () => {
  it("默认集合不含语言目录、变体只含语言目录；文件事件各归各的集合", async () => {
    const fx = await makeFixture();
    await fx.write("index.tmd", { title: "Home" }, "home");
    await fx.write("guide/intro.tmd", { title: "Intro" }, "intro");
    await fx.write("zh/index.tmd", { title: "首页" }, "home zh");
    await fx.write("zh/guide/intro.tmd", { title: "简介" }, "intro zh");

    const expanded = expandCollections(
      { docs: { loader: glob({ base: fx.contentDir, pattern: "**/*.tmd" }) } },
      settings,
    );
    const config: ContentConfig = { collections: expanded.collections };
    await fx.syncer.sync(config);
    // id 同形（相对各自 base 的路径）⇒ 跨语言配对免费成立
    expect(fx.store.keys("docs").sort()).toEqual(["guide/intro", "index"]);
    expect(fx.store.keys("docs@zh").sort()).toEqual(["guide/intro", "index"]);

    // 语言目录里的文件事件只归变体（默认 loader 的负向 pattern 把它排除）
    await fx.write("zh/guide/intro.tmd", { title: "简介" }, "intro zh changed");
    const zhEvent = await fx.syncer.syncFile(config, {
      type: "change",
      path: join(fx.contentDir, "zh", "guide", "intro.tmd"),
    });
    expect(zhEvent).toEqual({ handled: true, changed: [{ collection: "docs@zh", id: "guide/intro" }], removed: [] });

    // 根目录的文件事件只归默认集合（变体的 base 相对路径以 .. 开头 ⇒ 不认领）
    await fx.write("index.tmd", { title: "Home" }, "home changed");
    const enEvent = await fx.syncer.syncFile(config, { type: "change", path: join(fx.contentDir, "index.tmd") });
    expect(enEvent).toEqual({ handled: true, changed: [{ collection: "docs", id: "index" }], removed: [] });

    await rm(fx.dir, { recursive: true, force: true });
  });
});

describe("projectPage + buildSiteData（分语言建树）", () => {
  const entry = (id: string, title: string): DataEntry => ({ id, slug: id, data: { title } }) as DataEntry;
  const en = (id: string, title: string) =>
    projectPage("docs", undefined, entry(id, title), { baseName: "docs", locale: "en", base: "" })!;
  const zh = (id: string, title: string) =>
    projectPage("docs@zh", { prefix: "zh" }, entry(id, title), { baseName: "docs", locale: "zh", base: "" })!;
  const plain = (id: string, title: string) => projectPage("docs", undefined, entry(id, title))!;
  const mirror = [en("index", "Home"), en("guide/index", "Guide"), en("guide/intro", "Intro"), zh("index", "首页"), zh("guide/index", "指南"), zh("guide/intro", "简介")];
  const withGap = [...mirror, en("changelog", "Changelog")];
  const names = ["docs", "docs@zh"];
  const build = (pages: Array<PageProjection>, i18n?: I18nSettings, theme: ThemeOptions = {}, userPages?: Array<{ rel: string; route: string }>, lang?: string, base?: string) =>
    buildSiteData({ pages, collectionNames: names, theme, head: [], ...(lang ? { lang } : {}), ...(base ? { base } : {}), ...(i18n ? { i18n, userPages } : {}) });
  /** 结构形状（不看标题/链接）：分语言的树必须同形 */
  const shape = (nodes: Array<SidebarNode>): unknown =>
    nodes.map((node) => (node.type === "page" ? "page" : ["group", shape((node as { children: Array<SidebarNode> }).children)]));
  const hrefs = (nodes: Array<{ href: string }>) => nodes.map((node) => node.href);

  it("projectPage：展开集合的 route 含语言前缀，base 是基名、locale 是语言", () => {
    expect(zh("guide/intro", "简介")).toMatchObject({
      collection: "docs@zh", id: "guide/intro", base: "docs", locale: "zh", route: "/zh/guide/intro", file: "zh.guide.intro+page.marko",
    });
    expect(en("index", "Home")).toMatchObject({ base: "docs", locale: "en", route: "/", file: "+page.marko" });
    // 单语言：base = collection，没有 locale 键
    const single = plain("index", "Home");
    expect(single.base).toBe("docs");
    expect("locale" in single).toBe(false);
  });

  it("未声明 i18n：仍是六个键（site.json 形状逐字节不变的根），全部页面一棵树", () => {
    const data = build([plain("index", "Home"), plain("guide/intro", "Intro")]);
    expect(Object.keys(data)).toEqual(["site", "style", "nav", "head", "tree", "flat"]);
    expect(hrefs(data.flat)).toEqual(["/", "/guide/intro"]);
  });

  it("单语言站 config.lang → site.json 的 lang 键（排在 site 后）；未配置不出键", () => {
    const pages = [plain("index", "Home")];
    expect(build(pages, undefined, {}, undefined, "zh-CN")).toMatchObject({ site: "markopress", lang: "zh-CN" });
    expect(Object.keys(build(pages, undefined, {}, undefined, "en"))).toEqual([
      "site", "lang", "style", "nav", "head", "tree", "flat",
    ]);
  });

  it("声明 i18n 时 lang 不进 site.json（每页 lang = locale code，在 locales[<code>].lang）", () => {
    const data = build(mirror, settings, {}, undefined, "en-GB");
    expect("lang" in data).toBe(false);
    expect(data.locales!.en.lang).toBe("en");
  });

  it("i18n：每种语言一棵树——结构同形、链接带语言前缀；顶层 tree/flat = 默认语言", () => {
    const data = build(mirror, settings);
    expect(shape(data.locales!.zh.tree)).toEqual(shape(data.locales!.en.tree));
    expect(hrefs(data.locales!.en.flat)).toEqual(["/", "/guide", "/guide/intro"]);
    expect(hrefs(data.locales!.zh.flat)).toEqual(["/zh", "/zh/guide", "/zh/guide/intro"]);
    expect(data.tree).toEqual(data.locales!.en.tree);
    expect(data.flat).toEqual(data.locales!.en.flat);
    expect(data.defaultLocale).toBe("en");
  });

  it("locales[<code>]：lang / label / root / site（站名覆盖）", () => {
    const data = build(mirror, {
      defaultLocale: "en",
      locales: [{ code: "en", label: "English" }, { code: "zh", label: "简体中文", site: "马可" }],
    }, { site: "markopress" });
    expect(data.locales!.zh).toMatchObject({ lang: "zh", label: "简体中文", root: "/zh", site: "马可" });
    expect(data.locales!.en).toMatchObject({ lang: "en", label: "English", root: "/", site: "markopress" });
  });

  it("sidebar.collections 按基名命中展开名；不在成员面的语言树为空", () => {
    expect(build(mirror, settings, { sidebar: { collections: ["docs"] } }).locales!.zh.flat).toHaveLength(3);
    expect(build(mirror, settings, { sidebar: { collections: ["blog"] } }).locales!.zh.flat).toEqual([]);
  });

  it("alternates：跨语言同 id 互为翻译；缺译页没有条目", () => {
    const data = build(withGap, settings);
    expect(data.alternates).toEqual({
      "/": { en: "/", zh: "/zh" },
      "/zh": { en: "/", zh: "/zh" },
      "/guide": { en: "/guide", zh: "/zh/guide" },
      "/zh/guide": { en: "/guide", zh: "/zh/guide" },
      "/guide/intro": { en: "/guide/intro", zh: "/zh/guide/intro" },
      "/zh/guide/intro": { en: "/guide/intro", zh: "/zh/guide/intro" },
    });
  });

  it("用户页按剥掉 locale 首段的路径配对（不进侧边栏树）", () => {
    const data = build(mirror, settings, {}, [
      { rel: "showcase.marko", route: "/showcase" },
      { rel: "zh/showcase.marko", route: "/zh/showcase" },
    ]);
    expect(data.alternates!["/showcase"]).toEqual({ en: "/showcase", zh: "/zh/showcase" });
    expect(data.locales!.zh.flat).toHaveLength(3);
  });

  it("子路径 base：键只出现在子路径站点（site 后），缺省站点形状不变", () => {
    const pages = [plain("index", "Home")];
    expect("base" in build(pages, undefined, {}, undefined, undefined, "/")).toBe(false);
    expect(Object.keys(build(pages, undefined, {}, undefined, undefined, "/docs/"))).toEqual([
      "site", "base", "style", "nav", "head", "tree", "flat",
    ]);
  });

  it("子路径 base：单语言 tree/flat/nav/head 全部 href 带前缀；外部 URL 不动", () => {
    const data = buildSiteData({
      pages: [plain("index", "Home"), plain("guide/intro", "Intro")],
      collectionNames: names,
      head: [
        { tag: "link", attrs: { rel: "stylesheet", href: "/landing.css" } },
        { tag: "meta", attrs: { property: "og:image", content: "https://cdn.example.com/og.png" } },
      ],
      theme: {
        nav: [{ href: "/guide", label: "Guide" }, { href: "https://github.com/x", label: "GitHub" }],
      },
      base: "/docs/",
    });
    expect(data.base).toBe("/docs/");
    expect(hrefs(data.flat)).toEqual(["/docs/", "/docs/guide/intro"]);
    expect(data.nav).toEqual([{ href: "/docs/guide", label: "Guide" }, { href: "https://github.com/x", label: "GitHub" }]);
    expect(data.head[0]?.attrs).toMatchObject({ href: "/docs/landing.css" });
    expect(data.head[1]?.attrs).toMatchObject({ content: "https://cdn.example.com/og.png" });
  });

  it("子路径 base + i18n：语言根/树/alternates 值带前缀；alternates 键保持 app 相对（剥 base 查表）", () => {
    const data = build(mirror, settings, {}, undefined, undefined, "/docs/");
    expect(data.locales!.en.root).toBe("/docs/");
    expect(data.locales!.zh.root).toBe("/docs/zh");
    expect(hrefs(data.locales!.zh.flat)).toEqual(["/docs/zh", "/docs/zh/guide", "/docs/zh/guide/intro"]);
    expect(data.alternates).toEqual({
      "/": { en: "/docs/", zh: "/docs/zh" },
      "/zh": { en: "/docs/", zh: "/docs/zh" },
      "/guide": { en: "/docs/guide", zh: "/docs/zh/guide" },
      "/zh/guide": { en: "/docs/guide", zh: "/docs/zh/guide" },
      "/guide/intro": { en: "/docs/guide/intro", zh: "/docs/zh/guide/intro" },
      "/zh/guide/intro": { en: "/docs/guide/intro", zh: "/docs/zh/guide/intro" },
    });
  });
});

describe("配对表 / 用户页语言", () => {
  it("alternatesFor：只在两种以上语言都存在时进表", () => {
    expect(
      alternatesFor([
        { key: "collection:docs/index", locale: "en", route: "/" },
        { key: "collection:docs/index", locale: "zh", route: "/zh" },
        { key: "collection:docs/changelog", locale: "en", route: "/changelog" },
      ]),
    ).toEqual({ "/": { en: "/", zh: "/zh" }, "/zh": { en: "/", zh: "/zh" } });
  });

  it("userPageLocale：首段是非默认 locale ⇒ 该语言；其余 = 默认语言、id 原样", () => {
    expect(userPageLocale("zh/showcase.marko", settings)).toEqual({ locale: "zh", id: "showcase" });
    expect(userPageLocale("zh/guide/index.marko", settings)).toEqual({ locale: "zh", id: "guide/index" });
    expect(userPageLocale("showcase.marko", settings)).toEqual({ locale: "en", id: "showcase" });
    // 默认语言的目录名不是语言标记（没有 en/ 这一层约定）
    expect(userPageLocale("en/showcase.marko", settings)).toEqual({ locale: "en", id: "en/showcase" });
    expect(userPageLocale("zh/404.marko", settings)).toEqual({ locale: "zh", id: "404" });
  });
});

describe("生成模板（i18n 分支 / 单语言原形）", () => {
  const theme = { dir: "/repo/packages/engine/themes/docs", tagsDir: "tags" };

  it("单语言：三份模板不含任何 i18n 痕迹；lang 静态取自 site.json（config.lang，未配置 = undefined）", () => {
    const layout = layoutTemplate(theme, [], undefined);
    expect(layout).not.toContain("i18n.js");
    expect(layout).toContain(
      `<Layout site=site.site nav=site.nav head=site.head tree=site.tree style=site.style lang=site.lang home=(site.base || "/") content=input.content>`,
    );
    expect(pageTemplate(theme, "docs", "intro", "/intro")).toContain(`nav=neighbors("/intro") flat=site.flat`);
    expect(notFoundTemplate(theme, "docs")).toContain(
      `<Layout site=site.site nav=site.nav head=site.head tree=site.tree style=site.style lang=site.lang home=(site.base || "/")>`,
    );
  });

  it("布局：渲染期从 $global.url 推导语言，传给主题的是当前语言的数据；功能槽位接线不变", () => {
    const layout = layoutTemplate(theme, ["mp-search"], settings);
    expect(layout).toContain(`import { localeOf, switchTargets } from "../../i18n.js"`);
    expect(layout).toContain(`<const/locale=(localeOf($global.url.pathname))>`);
    expect(layout).toContain(
      `<Layout site=site.locales[locale].site nav=site.nav head=site.head tree=site.locales[locale].tree style=site.style lang=locale home=site.locales[locale].root languages=switchTargets($global.url.pathname) content=input.content>`,
    );
    expect(layout).toContain("<@search>");
  });

  it("页面包装：虚拟模块 import 展开名，prev-next 限定在本语言的 flat 序", () => {
    const page = pageTemplate(theme, "docs@zh", "guide/intro", "/zh/guide/intro", "zh");
    expect(page).toContain(`from "virtual:mp/content/docs@zh/guide/intro"`);
    expect(page).toContain(`nav=neighbors("/zh/guide/intro", site.locales["zh"].flat) flat=site.locales["zh"].flat`);
  });

  it("404：正文一份、外壳跟随请求 URL（与布局同一条推导）", () => {
    const page = notFoundTemplate(theme, "docs", settings);
    expect(page).toContain(`<const/locale=(localeOf($global.url.pathname))>`);
    expect(page).toContain(
      `<Layout site=site.locales[locale].site nav=site.nav head=site.head tree=site.locales[locale].tree style=site.style lang=locale home=site.locales[locale].root languages=switchTargets($global.url.pathname)>`,
    );
    expect(page).toContain(`nav=neighbors("/404", site.locales[locale].flat) flat=site.locales[locale].flat`);
  });
});

/** 生成物是 ESM（`import site from "./site.json"` 由打包器解析）：单测里剥掉 import、注入 site 求值 */
function evaluate(source: string, names: string, site: unknown) {
  const body = source.replace(/^import .*$/m, "").replaceAll("export function", "function");
  return new Function("site", `${body}\nreturn { ${names} }`)(site) as Record<string, (...args: never[]) => unknown>;
}

describe("静态助手（i18n.js / page-nav.js）", () => {
  const site = {
    defaultLocale: "en",
    locales: {
      en: { label: "English", root: "/" },
      zh: { label: "简体中文", root: "/zh" },
      "zh-TW": { label: "繁體中文", root: "/zh-TW" },
    },
    alternates: {
      "/guide": { en: "/guide", zh: "/zh/guide" },
      "/zh/guide": { en: "/guide", zh: "/zh/guide" },
    },
    flat: [{ href: "/a" }, { href: "/b" }, { href: "/c" }],
  };
  const { localeOf, switchTargets } = evaluate(I18N_HELPER_SOURCE, "localeOf, switchTargets", site);
  const { neighbors } = evaluate(PAGE_NAV_SOURCE, "neighbors", site);

  it("localeOf：首个路径段命中 locales 即该语言；其余（含未知前缀 / 原型名 / 无值）= defaultLocale", () => {
    expect(localeOf("/")).toBe("en");
    expect(localeOf("/zh")).toBe("zh");
    expect(localeOf("/zh/guide/intro")).toBe("zh");
    expect(localeOf("/zh-TW/guide")).toBe("zh-TW");
    expect(localeOf("/fr/x")).toBe("en");
    expect(localeOf("/constructor")).toBe("en");
    expect(localeOf(undefined)).toBe("en");
  });

  it("switchTargets：配对页；无配对回退目标语言根；当前语言标 current", () => {
    expect(switchTargets("/zh/guide")).toEqual([
      { code: "en", label: "English", current: false, href: "/guide" },
      { code: "zh", label: "简体中文", current: true, href: "/zh/guide" },
      { code: "zh-TW", label: "繁體中文", current: false, href: "/zh-TW" },
    ]);
    expect(switchTargets("/changelog/")).toEqual([
      { code: "en", label: "English", current: true, href: "/" },
      { code: "zh", label: "简体中文", current: false, href: "/zh" },
      { code: "zh-TW", label: "繁體中文", current: false, href: "/zh-TW" },
    ]);
  });

  it("neighbors：flat 缺省 site.flat；多语言站传本语言的 flat（邻居不跨语言）", () => {
    expect(neighbors("/b")).toEqual({ prev: { href: "/a" }, next: { href: "/c" } });
    const zhFlat = [{ href: "/zh/b" }, { href: "/zh/c" }];
    // 默认语言的页在 zh 序里没有邻居，反之亦然
    expect(neighbors("/b", zhFlat)).toEqual({ prev: null, next: null });
    expect(neighbors("/zh/c", zhFlat)).toEqual({ prev: { href: "/zh/b" }, next: null });
  });
});

describe("内置三件的语言处理（只用 ctx.i18n + 集合名约定）", () => {
  const i18n = { defaultLocale: "en", locales: [{ code: "en" }, { code: "zh" }] };
  const entry = { id: "a", slug: "a", data: { title: "A", date: "2026-01-02" }, body: "a body" };
  /** 最小 PluginCtx 假体：docs（默认语言）+ docs@zh（展开集合） */
  function makeCtx() {
    const written: Record<string, unknown> = {};
    const render = vi.fn(async () => ({ segments: [{ type: "html", html: "<p>正文</p>" }] }));
    const ctx = {
      config: { collections: { docs: {}, "docs@zh": {} } },
      store: {
        values: (name: string) => (name === "docs" || name === "docs@zh" ? [entry] : []),
        get: (name: string, id: string) => (name === "docs" || name === "docs@zh" ? entry : undefined),
      },
      urlOf: (collection: string) => (collection === "docs@zh" ? "/zh/a" : "/a"),
      render,
      setData: async (name: string, value: unknown) => {
        written[name] = value;
      },
    };
    return { ctx, written, render };
  }
  const rssPaths = (written: Record<string, unknown>) =>
    (written.rss as { items: Array<{ path: string }> }).items.map((item) => item.path);

  it("localeSuffix / baseNameOf", () => {
    expect(localeSuffix("docs@zh", i18n)).toBe("zh");
    expect(localeSuffix("docs", i18n)).toBeUndefined();
    expect(localeSuffix("docs@fr", i18n)).toBeUndefined(); // 未声明的语言不算展开名
    expect(localeSuffix("docs@zh", undefined)).toBeUndefined();
    expect(baseNameOf("docs@zh", i18n)).toBe("docs");
    expect(baseNameOf("docs", i18n)).toBe("docs");
    expect(baseNameOf("docs@fr", i18n)).toBe("docs@fr");
  });

  it("rss：缺省只出默认语言；显式列展开名 = 要该语言", async () => {
    const { ctx, written } = makeCtx();
    await rss({ site: "https://x.test" }).contentSynced!({ ...ctx, i18n } as never);
    expect(rssPaths(written)).toEqual(["/a"]);
    await rss({ site: "https://x.test", collections: ["docs@zh"] }).contentSynced!({ ...ctx, i18n } as never);
    expect(rssPaths(written)).toEqual(["/zh/a"]);
  });

  it("rss：未声明 i18n 的站点行为不变（全部集合）", async () => {
    const { ctx, written } = makeCtx();
    await rss({ site: "https://x.test" }).contentSynced!(ctx as never);
    expect(rssPaths(written)).toEqual(["/a", "/zh/a"]);
  });

  it("search：collections 按基名命中展开名（索引全部语言）", async () => {
    const { ctx, written, render } = makeCtx();
    await search({ collections: ["docs"] }).contentSynced!({ ...ctx, i18n } as never);
    expect(render).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(written.search)).toContain('"docs@zh/a"');
  });

  it("search：未声明 i18n 的站点行为不变（只索引列出的集合）", async () => {
    const { ctx, written, render } = makeCtx();
    await search({ collections: ["docs"] }).contentSynced!(ctx as never);
    expect(render).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(written.search)).not.toContain("docs@zh");
  });
});

describe("watcher 去嵌套（outermostDirs）", () => {
  it("nestsIn：严格子孙才算；相等 / 兄弟 / 共享前缀的邻居都不算", () => {
    expect(nestsIn("/a/b/c", "/a/b")).toBe(true);
    expect(nestsIn("/a/b", "/a/b")).toBe(false);
    expect(nestsIn("/a/c", "/a/b")).toBe(false);
    expect(nestsIn("/a/bc", "/a/b")).toBe(false);
    // relative 已归一：真正的越界只会是 ".." 或 "../…"；"..bc" 是 /a 下的真实子目录名
    expect(nestsIn("/a/..bc", "/a")).toBe(true);
    expect(nestsIn("/a/../c", "/a")).toBe(false);
  });

  it("outermostDirs：i18n 展开的嵌套 base 只留最外层，顺序不变；非嵌套站点原样", () => {
    expect(outermostDirs(["/s/content", "/s/pages", "/s/content/zh", "/s/content/ja/nested"])).toEqual([
      "/s/content",
      "/s/pages",
    ]);
    expect(outermostDirs(["/s/content", "/s/pages"])).toEqual(["/s/content", "/s/pages"]);
    expect(outermostDirs(["/s/content/zh", "/s/content"])).toEqual(["/s/content"]);
  });
});
