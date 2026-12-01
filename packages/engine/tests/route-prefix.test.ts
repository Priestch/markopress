// 集合路由前缀（route.prefix）测试：routeIdFor 校验/拼接 + routeFor/pageFileFor
// 的尾段 index 折叠（带前缀集合的 index = 集合着陆页 /<prefix>）+ 路由表投影
// （侧边栏 / prev-next / 标题补写对前缀的跟随——2026-11-29 实测它们曾各按裸 store id
// 派生：带前缀集合的侧边栏链到不存在的裸 id URL、prev-next 为空、标题补写对不上）。
// 侧边栏的分工：结构按 store id（跟内容目录）、链接按路由——前缀只改链接不改分组。
import { describe, expect, it } from "vitest";
import type { CollectionConfig, ContentConfig, DataEntry } from "../src/content/index.ts";
import { pageFileFor, projectPage, sidebarEntries } from "../src/gen-routes.ts";
import { titleIndex } from "../src/patch-titles.ts";
import { normalizeLang, routeFor, routeIdFor } from "../src/plugins.ts";
import { buildSidebar, type SidebarGroupNode, type SidebarNode } from "../src/sidebar.ts";

describe("config.lang（单语言站 <html lang>）", () => {
  it("未声明 ⇒ undefined（site.json 不出 lang 键）；声明 ⇒ 去首尾空白", () => {
    expect(normalizeLang(undefined)).toBeUndefined();
    expect(normalizeLang("zh-CN")).toBe("zh-CN");
    expect(normalizeLang("  en ")).toBe("en");
  });

  it.each(["", "   ", 42, null, {}])("非法值 fail fast：%j", (lang) => {
    expect(() => normalizeLang(lang)).toThrow(/config\.lang/s);
  });
});

describe("routeIdFor 集合路由前缀", () => {
  it("prefix 拼在 entry id 前；无 prefix 原样透传", () => {
    expect(routeIdFor(undefined, "intro")).toBe("intro");
    expect(routeIdFor("guide", "intro")).toBe("guide/intro");
    expect(routeIdFor("docs/guide", "intro")).toBe("docs/guide/intro");
  });

  it("entry 404 禁带前缀（根特例文件名是 special 身位的全部）", () => {
    expect(() => routeIdFor("guide", "404")).toThrow(/404.*无前缀/s);
  });

  it.each(["", "/guide", "guide/", "gui.de", "[slug]", "a//b"])(
    "非法前缀 fail fast：%s",
    (prefix) => {
      expect(() => routeIdFor(prefix, "intro")).toThrow(/\[markopress\]/);
    },
  );
});

describe("尾段 index 折叠（带前缀集合的着陆页）", () => {
  it("routeFor：guide/index → /guide；index → /；普通路径不变", () => {
    expect(routeFor("index")).toBe("/");
    expect(routeFor("guide/index")).toBe("/guide");
    expect(routeFor("guide/intro")).toBe("/guide/intro");
    expect(routeFor("a/b")).toBe("/a/b");
  });

  it("pageFileFor：guide/index → guide+page.marko（URL /guide 的扁平名）", () => {
    expect(pageFileFor("index")).toBe("+page.marko");
    expect(pageFileFor("guide/index")).toBe("guide+page.marko");
    expect(pageFileFor("guide/intro")).toBe("guide.intro+page.marko");
    expect(pageFileFor("404")).toBe("+404.marko");
  });
});

const entry = (id: string, title: string): DataEntry => ({ id, slug: id, data: { title } });
const collection = (route?: CollectionConfig["route"]): CollectionConfig => ({
  loader: { name: "glob", load: async () => {} },
  route,
});

describe("路由表投影（projectPage）", () => {
  it("route.prefix 拼成 route id：文件名/URL 由它派生，store id 原样保留", () => {
    expect(projectPage("docs", { prefix: "guide" }, entry("intro", "Intro"))).toMatchObject({
      collection: "docs",
      id: "intro",
      file: "guide.intro+page.marko",
      route: "/guide/intro",
      title: "Intro",
    });
  });

  it("带前缀集合的 index 折叠为着陆页 /<prefix>；无前缀集合原样透传", () => {
    expect(projectPage("docs", { prefix: "guide" }, entry("index", "Guide"))).toMatchObject({
      file: "guide+page.marko",
      route: "/guide",
    });
    expect(projectPage("docs", undefined, entry("a/b", "B"))).toMatchObject({ id: "a/b", route: "/a/b" });
  });

  it("route: false 的集合不产路由", () => {
    expect(projectPage("meta", false, entry("tags", "Tags"))).toBeNull();
  });
});

describe("侧边栏 / 标题补写跟随 route.prefix", () => {
  // i18n 集合展开的形状：docs（默认语言）与 docs@zh（前缀 zh）有同 id 条目——
  // 根 index、目录 index、普通页三种都撞 id
  const store: Record<string, Array<DataEntry>> = {
    docs: [entry("index", "Home"), entry("guide/index", "Guide EN"), entry("guide/intro", "Intro EN")],
    "docs@zh": [entry("index", "Home ZH"), entry("guide/index", "Guide ZH"), entry("guide/intro", "Intro ZH")],
    meta: [entry("tags", "Tags")],
  };
  const config: ContentConfig = {
    collections: {
      docs: collection(),
      "docs@zh": collection({ prefix: "zh" }),
      meta: collection(false),
    },
  };
  const entriesOf = (name: string) => store[name] ?? [];
  const project = () =>
    Object.entries(config.collections).flatMap(([name, { route }]) =>
      entriesOf(name).flatMap((e) => {
        const page = projectPage(name, route, e);
        return page ? [page] : [];
      }),
    );

  it("侧边栏结构按 store id、href 按路由：带前缀条目链到 /<prefix>/…，不多出分组层", () => {
    const sidebar = buildSidebar(sidebarEntries(project()));
    // 同 id 的两个集合落在同一棵树的同位置（Guide 分组下并列），各链各的 URL。
    // 排序是既有语义：首页置顶，其余无 order 时按标题字母序
    expect(sidebar.flat.map((p) => [p.title, p.href])).toEqual([
      ["Home", "/"],
      ["Guide EN", "/guide"],
      ["Guide ZH", "/zh/guide"],
      ["Intro EN", "/guide/intro"],
      ["Intro ZH", "/zh/guide/intro"],
      ["Home ZH", "/zh"],
    ]);
    expect(sidebar.tree).toMatchObject([
      { type: "page", title: "Home", href: "/" },
      {
        type: "group",
        title: "Guide EN",
        href: "/guide",
        children: [
          { type: "page", title: "Guide ZH", href: "/zh/guide" },
          { type: "page", title: "Intro EN", href: "/guide/intro" },
          { type: "page", title: "Intro ZH", href: "/zh/guide/intro" },
        ],
      },
      { type: "page", title: "Home ZH", href: "/zh" },
    ]);
  });

  it("入口位按集合区分：同 id 的 index 不互相覆盖，混合树里没有页面从导航里消失", () => {
    const pages = project();
    const { tree, flat } = buildSidebar(sidebarEntries(pages));
    // 根：route "/" 的是站点首页，另一个集合的根 index 是它自己的着陆页（顶层普通页）
    expect(tree[0]).toMatchObject({ type: "page", href: "/" });
    expect(tree.at(-1)).toMatchObject({ type: "page", title: "Home ZH", href: "/zh" });
    // 目录：先到的集合占入口位，后来者的 index 降为组内普通页
    const guide = tree[1] as SidebarGroupNode;
    expect(guide).toMatchObject({ type: "group", title: "Guide EN", href: "/guide" });
    expect(guide.children[0]).toMatchObject({ type: "page", title: "Guide ZH", href: "/zh/guide" });
    // 修复前：两个 guide/index 后者覆盖前者，/guide 从 flat 里消失 ⇒ 该页没有 prev/next
    const hrefs = flat.map((p) => p.href);
    for (const page of pages) expect(hrefs).toContain(page.route);
  });

  it("分语言各建一棵树：形状与默认语言一致，根 index 是该语言的着陆页", () => {
    const pages = project();
    const of = (name: string) => buildSidebar(sidebarEntries(pages.filter((p) => p.collection === name)));
    const shape = (nodes: Array<SidebarNode>): unknown =>
      nodes.map((n) => (n.type === "page" ? "page" : ["group", shape(n.children)]));
    const en = of("docs");
    const zh = of("docs@zh");
    // 整棵树只有它一个根 index ⇒ 它就是这棵树的首页（不是待降级的第二首页）；
    // 各自的 guide/index 是各自 Guide 分组的入口
    expect(en.flat.map((p) => p.href)).toEqual(["/", "/guide", "/guide/intro"]);
    expect(zh.flat.map((p) => [p.title, p.href])).toEqual([
      ["Home ZH", "/zh"],
      ["Guide ZH", "/zh/guide"],
      ["Intro ZH", "/zh/guide/intro"],
    ]);
    expect(shape(en.tree)).toEqual(["page", ["group", ["page"]]]);
    expect(shape(zh.tree)).toEqual(shape(en.tree));
  });

  it("date 模式：日期表按 route 键，带前缀的页同样按日期倒序", () => {
    const sidebar = buildSidebar(
      [
        { collection: "posts@zh", id: "older", route: "/zh/older", title: "Older", date: "2024-01-01" },
        { collection: "posts@zh", id: "newer", route: "/zh/newer", title: "Newer", date: "2025-01-01" },
      ],
      { sortBy: "date" },
    );
    expect(sidebar.flat.map((p) => p.href)).toEqual(["/zh/newer", "/zh/older"]);
  });

  it("标题补写按路由键查找：同 id 的两个集合互不覆盖，route: false 的集合不进表", () => {
    const index = titleIndex(config, entriesOf);
    expect(index.get("/")).toEqual({ title: "Home" });
    expect(index.get("/guide/intro")).toEqual({ title: "Intro EN" });
    expect(index.get("/zh")).toEqual({ title: "Home ZH" });
    expect(index.get("/zh/guide/intro")).toEqual({ title: "Intro ZH" });
    expect(index.has("/tags")).toBe(false);
  });

  it("标题补写的键 = 路由表投影的 route（dist 文件路径按同一路由反查）", () => {
    const index = titleIndex(config, entriesOf);
    for (const page of project()) expect(index.get(page.route)?.title).toBe(page.title);
  });
});
