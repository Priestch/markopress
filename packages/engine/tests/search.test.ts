// search 插件单测：节切分（纯函数）+ MiniSearch 序列化往返（服务端建 → 浏览器 loadJSON）。
// 往返是双端契约：loadJSON 需要与服务端相同的 options（含 tokenize 函数，不经 JSON 传递）。
import { describe, expect, it } from "vitest";
import MiniSearch from "minisearch";
import type { DataEntry } from "../src/content/index.ts";
import type { MarkdownRenderer } from "../src/markdown/index.ts";
import { renderEntry } from "../src/entry-render.ts";
import { buildSearchDocs, fieldValues, htmlToText, search } from "../src/builtins/search.ts";
import { SEARCH_OPTIONS, tokenize, type SearchDoc } from "../src/builtins/search-options.ts";

describe("htmlToText", () => {
  it("strips tags and decodes basic entities", () => {
    expect(htmlToText('<p>a &amp; b &lt;c&gt; &quot;d&quot; &#39;e&#39;</p>')).toBe('a & b <c> "d" \'e\'');
  });

  it("drops script/style content entirely", () => {
    expect(htmlToText("keep<script>drop()</script>keep<style>.x{}</style>")).toBe("keep keep");
  });

  it("collapses whitespace", () => {
    expect(htmlToText("<p>a\n\t  b</p>")).toBe("a b");
  });

  it("keeps code block text searchable", () => {
    expect(htmlToText("<pre><code>pnpm dev</code></pre>")).toBe("pnpm dev");
  });
});

describe("buildSearchDocs", () => {
  const page = { collection: "docs", id: "guide/start", title: "起步", url: "/guide/start" };

  it("splits sections at h2/h3 with ids and deep-links", () => {
    const html = [
      "引言文字",
      '<h2 id="install">安装</h2>',
      "<p>先装依赖</p>",
      '<h3 id="pnpm">用 pnpm</h3>',
      "<p>pnpm install</p>",
    ].join("");
    const docs = buildSearchDocs(html, page);
    expect(docs.map((d) => d.id)).toEqual([
      "docs/guide/start",
      "docs/guide/start#install",
      "docs/guide/start#pnpm",
    ]);
    expect(docs[1]).toMatchObject({ url: "/guide/start#install", heading: "安装", text: "先装依赖" });
    expect(docs[2]).toMatchObject({ heading: "用 pnpm", text: "pnpm install" });
  });

  it("records the enclosing h2 as the breadcrumb path of h3 sections", () => {
    const html = [
      '<h3 id="orphan">孤儿小节</h3>', // h2 之前：没有祖先
      "<p>a</p>",
      '<h2 id="top">上位节</h2>',
      "<p>b</p>",
      '<h3 id="child-a">子节甲</h3>',
      "<p>c</p>",
      '<h3 id="child-b">子节乙</h3>',
      "<p>d</p>",
      '<h2 id="next">下一节</h2>',
      "<p>e</p>",
    ].join("");
    const docs = buildSearchDocs(html, page);
    expect(docs.map((d) => [d.heading, d.path])).toEqual([
      ["孤儿小节", []],
      ["上位节", []],
      ["子节甲", ["上位节"]],
      ["子节乙", ["上位节"]],
      ["下一节", []],
    ]);
  });

  it("whole page is one doc when no h2/h3", () => {
    const docs = buildSearchDocs("<p>只有一段</p>", page);
    expect(docs).toHaveLength(1);
    expect(docs[0]).toMatchObject({ id: "docs/guide/start", heading: "" });
  });

  it("ignores deeper headings (stay inside their section) and h1", () => {
    const html = '<h1 id="top">标题</h1><p>a</p><h4 id="deep">小节</h4><p>b</p>';
    const docs = buildSearchDocs(html, page);
    expect(docs).toHaveLength(1);
    expect(docs[0].text).toContain("小节");
  });

  it("discards empty sections", () => {
    const html = '<h2 id="a">A</h2><h2 id="b">B</h2><p>内容</p>';
    const docs = buildSearchDocs(html, page);
    expect(docs.map((d) => d.id)).toEqual(["docs/guide/start#b"]);
  });
});

describe("MiniSearch roundtrip (server build → browser loadJSON)", () => {
  it("serializes and searches identically after loadJSON", () => {
    const docs = buildSearchDocs(
      '引言：配置文件 <code>markopress.config.ts</code><h2 id="theme">主题配置</h2><p>theme 字段选择主题包</p>',
      { collection: "docs", id: "index", title: "配置", url: "/" },
    );
    const server = new MiniSearch<SearchDoc>(SEARCH_OPTIONS);
    server.addAll(docs);

    // setData 落盘 → 浏览器侧 loadJSON（options 双端同源 = src/search-options.ts）
    const client = MiniSearch.loadJSON<SearchDoc>(JSON.stringify(server.toJSON()), SEARCH_OPTIONS);

    const latin = client.search("markopress", { limit: 5 });
    expect(latin.length).toBeGreaterThan(0);
    expect(latin[0].url).toBe("/");

    // CJK：默认分词下整句是单 token，前缀只能命中句首——自定义 tokenize 逐字后任意位置可搜
    const cjk = client.search("主题");
    expect(cjk.length).toBeGreaterThan(0);
    expect(cjk[0].heading).toBe("主题配置");
  });

  it("keeps the breadcrumb path on stored results after loadJSON", () => {
    const docs = buildSearchDocs('<h2 id="a">安装</h2><p>x</p><h3 id="b">pnpm</h3><p>pnpm install</p>', {
      collection: "docs",
      id: "start",
      title: "起步",
      url: "/start",
    });
    const server = new MiniSearch<SearchDoc>(SEARCH_OPTIONS);
    server.addAll(docs);
    const client = MiniSearch.loadJSON<SearchDoc>(JSON.stringify(server.toJSON()), SEARCH_OPTIONS);
    const hit = client.search("pnpm install")[0];
    expect(hit).toMatchObject({ id: "docs/start#b", heading: "pnpm", path: ["安装"] });
  });

  it("tokenize keeps latin words whole and CJK per character", () => {
    expect(tokenize("markopress 配置指南 vite")).toEqual(["markopress", "配", "置", "指", "南", "vite"]);
  });
});

describe("search() plugin", () => {
  function makeCtx() {
    const values: Record<string, Array<Record<string, unknown>>> = {};
    const written: Array<{ name: string; value: unknown }> = [];
    return {
      ctx: {
        config: { collections: { docs: {}, news: {} } },
        store: {
          values: (name: string) => values[name] ?? [],
          get: (name: string, id: string) => (values[name] ?? []).find((e) => e.id === id),
        },
        urlOf: (_c: string, id: string) => (id === "index" ? "/" : `/${id}`),
        render: async (entry: Record<string, unknown>) => ({
          segments: [{ type: "html", html: `<h2 id="s">${entry.title as string}</h2><p>${entry.body as string}</p>` }],
        }),
        setData: async (name: string, value: unknown) => {
          written.push({ name, value });
        },
      },
      values,
      written,
    };
  }

  it("full round indexes all entries of configured collections and writes data module", async () => {
    const { ctx, values, written } = makeCtx();
    values.docs = [
      { id: "a", slug: "a", data: { title: "Alpha" }, body: "alpha body", title: "Alpha", contentType: "text/markdown" },
    ];
    values.news = [{ id: "n", slug: "n", data: { title: "News" }, body: "news body", title: "News" }];
    const plugin = search({ collections: ["docs"] });
    await plugin.contentSynced(ctx, undefined);
    expect(written).toHaveLength(1);
    expect(written[0].name).toBe("search");
  });

  it("incremental round updates only changed pages", async () => {
    const { ctx, values, written } = makeCtx();
    values.docs = [{ id: "a", slug: "a", data: { title: "Alpha" }, body: "old text", title: "Alpha" }];
    const plugin = search({ collections: ["docs"] });
    await plugin.contentSynced(ctx, undefined);

    // 改 a 页正文 + 删 b 页（b 从未入过索引——幂等 discard 不炸）
    values.docs[0].body = "brand new text";
    await plugin.contentSynced(ctx, {
      changed: [{ collection: "docs", id: "a" }],
      removed: [{ collection: "docs", id: "b" }],
    });

    expect(written).toHaveLength(2);
    const last = written[1].value as { index: { documentCount: number } };
    expect(last.index.documentCount).toBe(1); // a 的一节，b 无残留

    // 增量后的索引可搜到新文本
    const payload = written[1].value as { index: ReturnType<MiniSearch<SearchDoc>["toJSON"]> };
    const client = MiniSearch.loadJSON<SearchDoc>(JSON.stringify(payload.index), SEARCH_OPTIONS);
    expect(client.search("brand")[0]?.title).toBe("Alpha");
  });

  it("UI labels ship as static data: zh default, lang picks a pack, labels override per key", () => {
    const labelsOf = (options?: Parameters<typeof search>[0]) =>
      (search(options).staticData?.["search-ui"] as { labels: Record<string, string> }).labels;
    const zh = labelsOf();
    expect(zh.button).toBe("搜索");
    expect(zh.empty).toContain("{query}");

    // lang 按主子标签命中内置词典（BCP-47："en-US" → en）
    expect(labelsOf({ lang: "en" }).button).toBe("Search");
    expect(labelsOf({ lang: "en-US" }).empty).toBe('No results for "{query}"');
    expect(labelsOf({ lang: "zh-Hant" }).button).toBe("搜索");

    // 无词典的语言回落中文（装配期另有警告）；labels 在词典之上逐键覆盖
    expect(labelsOf({ lang: "ja" })).toEqual(zh);
    expect(labelsOf({ lang: "en", labels: { empty: "Nothing found" } })).toMatchObject({
      button: "Search",
      empty: "Nothing found",
    });
  });

  // —— 下游反馈 C1（2026-11-30）：带路由的 data-only 集合让索引整轮失败 ——

  it("data-only entry（无 body）不中止索引：走真实 ctx.render 语义，空正文切不出节文档", async () => {
    // makeCtx 的假 render 永远成功，测不出这条——换成 ctx.render 的真实实现 + 渲染器替身
    const { ctx, values, written } = makeCtx();
    const renderer: MarkdownRenderer = {
      async render({ body }) {
        return { segments: [{ type: "html", html: `<h2 id="s">section</h2><p>${body}</p>` }], headings: [] };
      },
      cacheHits: 0,
    };
    ctx.render = (entry) => renderEntry(entry as DataEntry, renderer);
    values.docs = [
      { id: "a", slug: "a", data: { title: "Alpha" }, body: "alpha body", title: "Alpha", contentType: "text/markdown" },
      { id: "meta", slug: "meta", data: { title: "Meta only" } }, // 纯数据 entry（集合带路由）
    ];
    const plugin = search({ collections: ["docs"] });

    await plugin.contentSynced(ctx, undefined);

    expect(written).toHaveLength(1);
    expect(written[0].name).toBe("search");
    const payload = written[0].value as { index: { documentCount: number } };
    // C1 修复后（0.7.1）：a 的一节 + meta 的标题兜底——data-only 条目也进索引
    expect(payload.index.documentCount).toBe(2);
  });

  it("全量轮中途失败不留半成品索引：之后的增量轮重走全量，而不是只加被改的页", async () => {
    const { ctx, values, written } = makeCtx();
    values.docs = ["a", "b", "c"].map((id) => ({
      id,
      slug: id,
      data: { title: id },
      body: `${id} body`,
      title: id,
      contentType: "text/markdown",
    }));
    const render = ctx.render;
    let broken: string | undefined = "b"; // 这一条渲染失败（任何原因）
    ctx.render = async (entry) => {
      if (entry.id === broken) throw new Error(`render failed for ${String(entry.id)}`);
      return render(entry);
    };
    const plugin = search({ collections: ["docs"] });
    const editA = { changed: [{ collection: "docs", id: "a" }], removed: [] };
    const documentCount = (value: unknown) =>
      (value as { index: { documentCount: number } }).index.documentCount;

    // 全量轮失败：不写盘
    await expect(plugin.contentSynced(ctx, undefined)).rejects.toThrow("render failed for b");
    expect(written).toHaveLength(0);

    // 原因未消除时来了改动：同样失败、同样不写盘（不会出现「看似恢复」的残缺索引）
    await expect(plugin.contentSynced(ctx, editA)).rejects.toThrow("render failed for b");
    expect(written).toHaveLength(0);

    // 原因消除后的下一次改动：完整重建（a/b/c 各一节），不是只有 a
    broken = undefined;
    await plugin.contentSynced(ctx, editA);
    expect(written).toHaveLength(1);
    expect(documentCount(written[0].value)).toBe(3);
  });

  // —— C1 修复(2026-12-06):标题兜底 + fields 声明面 ——
  it("body-less entry yields one title doc (fallback) — no render call", async () => {
    const { ctx, values, written } = makeCtx();
    let rendered = 0;
    ctx.render = async () => {
      rendered++;
      return { segments: [] };
    };
    values.docs = [{ id: "dongjing", slug: "dongjing", data: { title: "动静" } }];
    const plugin = search({ collections: ["docs"] });
    await plugin.contentSynced(ctx, undefined);
    expect(rendered).toBe(0); // 期望 #1：无 body 不走 ctx.render
    const payload = written.find((w) => w.name === "search")!.value as {
      index: { documentCount: number };
    };
    expect(payload.index.documentCount).toBe(1); // 0.5.1 时为 0——C1 的原始症状
    // 搜标题能命中，结果链到条目页（0.5.1 时 documentCount: 0，搜什么都空）
    const client = MiniSearch.loadJSON<SearchDoc>(JSON.stringify(payload.index), SEARCH_OPTIONS);
    const [hit] = client.search("动静");
    expect(hit).toMatchObject({ id: "docs/dongjing", url: "/dongjing", title: "动静" });
  });

  it("fields: one doc per value, heading carries the value, base-name hits i18n expansions", async () => {
    const { ctx, values, written } = makeCtx();
    ctx.config = { collections: { albums: {}, "albums@zh": {} } };
    values.albums = [
      {
        id: "kanjian",
        slug: "kanjian",
        data: { title: "看见", tracks: [{ name: "动静" }, { name: "看见" }], artist: "李志" },
      },
    ];
    values["albums@zh"] = [{ id: "nj2015", slug: "nj2015", data: { title: "看见·南京", tracks: [{ name: "天空之门" }] } }];
    const plugin = search({ collections: ["albums", "albums@zh"], fields: { albums: ["tracks.name", "artist"] } });
    // 基名命中依赖 i18n 语义（albums@zh → albums）——同 i18n.test.ts 的既有模式补上
    const i18n = { defaultLocale: "en", locales: [{ code: "en" }, { code: "zh" }] };
    await plugin.contentSynced({ ...ctx, i18n }, undefined);
    const payload = written.find((w) => w.name === "search")!.value as {
      index: { documentCount: number };
    };
    // 标题兜底 ×2 + albums 的 3 个字段值 + 展开名经基名命中的 1 个
    expect(payload.index.documentCount).toBe(6);
    const client = MiniSearch.loadJSON<SearchDoc>(JSON.stringify(payload.index), SEARCH_OPTIONS);
    const idsOf = (query: string) => client.search(query).map((r) => r.id);
    // 搜专辑标题「看见」→ 标题兜底文档命中（data-only 条目的标题可搜面）
    expect(idsOf("看见")).toContain("albums/kanjian");
    // 搜歌名「动静」→ 字段文档命中（每值一条）；heading 带值（结果行「看见 · 动静」）、url 链专辑页
    const song = client.search("动静").find((r) => r.id.endsWith("tracks.name:0"))!;
    expect(song).toMatchObject({ url: "/kanjian", title: "看见", heading: "动静" });
    // 搜艺人
    expect(idsOf("李志")).toContain("albums/kanjian#field:artist:0");
    // 展开名经基名命中 fields.albums——zh 的歌名也可搜，链到 /zh 页
    const zh = client.search("天空之门")[0]!;
    expect(zh.id).toBe("albums@zh/nj2015#field:tracks.name:0");
    expect(zh).toMatchObject({ url: "/nj2015", title: "看见·南京" });
  });

  it("body + fields coexist: sections from the render plus field docs", async () => {
    const { ctx, values, written } = makeCtx();
    values.docs = [
      { id: "a", slug: "a", data: { title: "Alpha", tags: ["x", "y"] }, body: "alpha body", title: "Alpha", contentType: "text/markdown" },
    ];
    const plugin = search({ collections: ["docs"], fields: { docs: ["tags"] } });
    await plugin.contentSynced(ctx, undefined);
    const payload = written.find((w) => w.name === "search")!.value as {
      index: { documentCount: number };
    };
    expect(payload.index.documentCount).toBe(3); // 正文 1 节 + tags 两条字段文档
    const client = MiniSearch.loadJSON<SearchDoc>(JSON.stringify(payload.index), SEARCH_OPTIONS);
    expect(client.search("alpha").map((r) => r.id)).toContain("docs/a#s"); // 正文节照旧（makeCtx 的 h2 id="s" ⇒ 锚 id）
    expect(client.search("x").map((r) => r.id)).toContain("docs/a#field:tags:0");
    expect(client.search("y").map((r) => r.id)).toContain("docs/a#field:tags:1");
  });
});

describe("fieldValues (fields 选项的点路径取值,纯函数)", () => {
  it("descends dot-paths, flattens arrays, keeps only string/number/boolean leaves", () => {
    const data = {
      artist: "李志",
      year: 2015,
      tracks: [{ name: "动静", len: 301 }, { name: "看见", len: 245 }],
      cover: { url: "https://x/c.png" },
      empty: [],
      nil: undefined,
      tags: ["现场", "录音室"],
    };
    expect(fieldValues(data, "artist")).toEqual(["李志"]);
    expect(fieldValues(data, "year")).toEqual(["2015"]);
    expect(fieldValues(data, "tracks.name")).toEqual(["动静", "看见"]);
    expect(fieldValues(data, "cover.url")).toEqual(["https://x/c.png"]);
    expect(fieldValues(data, "empty")).toEqual([]);
    expect(fieldValues(data, "missing")).toEqual([]);
    expect(fieldValues(data, "tracks.len")).toEqual(["301", "245"]);
    // 对象叶子不收（不猜拼接）、undefined 不收
    expect(fieldValues(data, "cover")).toEqual([]);
    expect(fieldValues(data, "nil")).toEqual([]);
    // 叶子本身是字符串数组（tags: ["x","y"]——无下钻段）逐项摊平
    expect(fieldValues(data, "tags")).toEqual(["现场", "录音室"]);
  });
});
