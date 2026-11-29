// rss 的清单语义（下游反馈 E1 附带）：/404 是站点 chrome 页不是内容，不进 feed；
// 其余条目（含无日期条目）照常聚合。
import { describe, expect, it } from "vitest";
import { rss } from "../src/builtins/rss.ts";

function makeCtx(values: Record<string, Array<Record<string, unknown>>>) {
  const written: Array<{ name: string; value: unknown }> = [];
  return {
    written,
    ctx: {
      config: { collections: Object.fromEntries(Object.keys(values).map((k) => [k, {}])) },
      store: { values: (name: string) => values[name] ?? [] },
      urlOf: (_c: string, id: string) => (id === "index" ? "/" : `/${id}`),
      setData: async (name: string, value: unknown) => { written.push({ name, value }); },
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
  });
});
