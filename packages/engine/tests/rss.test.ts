// rss 的清单语义（下游反馈 E1 附带）：/404 是站点 chrome 页不是内容，不进 feed；
// 其余条目（含无日期条目）照常聚合。子路径部署：条目 path 带 base 前缀（urlOf 产出），
// base 随载荷透传给 handler 拼 channel link。
import { describe, expect, it } from "vitest";
import { rss } from "../src/builtins/rss.ts";

function makeCtx(values: Record<string, Array<Record<string, unknown>>>, base = "/", prefix = (u: string) => u) {
  const written: Array<{ name: string; value: unknown }> = [];
  return {
    written,
    ctx: {
      config: { collections: Object.fromEntries(Object.keys(values).map((k) => [k, {}])) },
      store: { values: (name: string) => values[name] ?? [] },
      // urlOf 模拟真实语义：返回值带 base 前缀
      urlOf: (_c: string, id: string) => prefix(id === "index" ? "/" : `/${id}`),
      setData: async (name: string, value: unknown) => { written.push({ name, value }); },
      base,
    },
  };
}

describe("rss 清单语义", () => {
  it("/404 不进 feed，其余条目照常", async () => {
    const { ctx, written } = makeCtx({
      docs: [
        { id: "404", slug: "404", data: { title: "Not Found" } },
        { id: "a", slug: "a", data: { title: "Alpha" } },
        { id: "b", slug: "b", data: { title: "Bravo" } },
      ],
    });
    await rss({ site: "https://x.test" }).contentSynced!(ctx as never, undefined);
    const items = (written[0]?.value as { items: Array<{ path: string; title: string }> }).items;
    expect(items.map((i) => i.path)).toEqual(["/a", "/b"]);
    expect(items.map((i) => i.title)).toEqual(["Alpha", "Bravo"]);
    // 无 base 站点：载荷不带 base 键（channel link 用 site，逐字节不变）
    expect("base" in (written[0]?.value as object)).toBe(false);
  });

  it("子路径站点：path 带 base 前缀（404 仍被排除），base 随载荷透传", async () => {
    const { ctx, written } = makeCtx(
      {
        docs: [
          { id: "404", slug: "404", data: { title: "Not Found" } },
          { id: "a", slug: "a", data: { title: "Alpha" } },
        ],
      },
      "/docs/",
      (u) => (u === "/" ? "/docs/" : `/docs${u}`),
    );
    await rss({ site: "https://x.test" }).contentSynced!(ctx as never, undefined);
    expect(written[0]?.value).toMatchObject({
      site: "https://x.test",
      base: "/docs/",
      items: [{ path: "/docs/a", title: "Alpha" }],
    });
  });
});
