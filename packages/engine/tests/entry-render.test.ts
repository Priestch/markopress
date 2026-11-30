// entry-render：entry → markdown 渲染的单一入口（页面模块与插件 ctx.render 共用）。
// 下游反馈 C1（2026-11-30）：ctx.render 对无 body 的纯数据 entry 抛错，带路由的 data-only
// 集合一条 entry 就让 search 整轮索引失败——这里锁住两条语义：
//   无 body = 空结果（与页面模块对 body-less entry 的产出同形）；
//   有 body 但没有渲染器 = fail fast（不因「body 可选」而放行）。
import { describe, expect, it } from "vitest";
import type { DataEntry } from "../src/content/index.ts";
import type { MarkdownRenderer } from "../src/markdown/index.ts";
import { assertRenderableBody, renderEntry } from "../src/entry-render.ts";

const entry = (patch: Partial<DataEntry>): DataEntry => ({ id: "a", slug: "a", data: {}, ...patch });

/** 渲染器替身：不跑 unified 管线，只记录调用并回一段 html */
function stubRenderer(): MarkdownRenderer & { calls: Array<{ digest: string; body: string }> } {
  const calls: Array<{ digest: string; body: string }> = [];
  return {
    calls,
    async render({ digest, body }) {
      calls.push({ digest, body });
      return { segments: [{ type: "html", html: `<p>${body}</p>` }], headings: [] };
    },
    cacheHits: 0,
  };
}

describe("renderEntry", () => {
  it("纯数据 entry（无 body）：返回空 segments/headings，不进渲染器", async () => {
    const renderer = stubRenderer();
    const result = await renderEntry(entry({}), renderer);
    expect(result).toEqual({ segments: [], headings: [] });
    expect(renderer.calls).toHaveLength(0);
  });

  it("每次返回新的空对象（调用方可持有/修改，不污染下一次）", async () => {
    const renderer = stubRenderer();
    const first = await renderEntry(entry({}), renderer);
    first.segments.push({ type: "html", html: "mutated" });
    expect((await renderEntry(entry({}), renderer)).segments).toEqual([]);
  });

  it("markdown entry：走共享渲染实例，缓存键用 digest、缺省回落 id", async () => {
    const renderer = stubRenderer();
    const markdown = { body: "hi", contentType: "text/markdown" };
    const result = await renderEntry(entry(markdown), renderer);
    expect(result.segments).toEqual([{ type: "html", html: "<p>hi</p>" }]);
    expect(renderer.calls).toEqual([{ digest: "a", body: "hi" }]);

    renderer.calls.length = 0;
    await renderEntry(entry({ ...markdown, digest: "d1" }), renderer);
    expect(renderer.calls[0]?.digest).toBe("d1");
  });

  it("有 body 但 contentType 没有渲染器：fail fast", async () => {
    const renderer = stubRenderer();
    await expect(
      renderEntry(entry({ id: "x", body: "b", contentType: "text/custom" }), renderer),
    ).rejects.toThrow('no renderer for contentType text/custom ("x")');
    expect(renderer.calls).toHaveLength(0);
  });
});

describe("assertRenderableBody（页面模块用的是同一条判定）", () => {
  it("无 body 放行；markdown 放行；有 body 无渲染器抛错", () => {
    expect(() => assertRenderableBody(entry({}))).not.toThrow();
    expect(() => assertRenderableBody(entry({ body: "b", contentType: "text/markdown" }))).not.toThrow();
    expect(() => assertRenderableBody(entry({ body: "b" }))).toThrow("no renderer for contentType undefined (\"a\")");
    expect(() => assertRenderableBody(entry({ body: "b", contentType: "text/x" }))).toThrow("no renderer for contentType text/x");
  });
});
