// plugin-data 归属与差集清理（下游反馈 G1）：owner 标记 + 删插件后残留清除。
// import 前设 MARKOPRESS_ROOT 圈定 ROOT——PLUGIN_DATA_DIR 在 plugins.ts 顶层定格。
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeEach, describe, expect, it } from "vitest";

const root = mkdtempSync(join(tmpdir(), "mp-plugin-data-"));
process.env.MARKOPRESS_ROOT = root;

const { PLUGIN_DATA_DIR, prunePluginData, pluginCtxFor, writePluginData } = await import("../src/plugins.ts");

afterAll(() => rmSync(root, { recursive: true, force: true }));

// 每个用例清空目录，避免相互污染（PLUGIN_DATA_DIR 在模块顶层定格，不能换 ROOT）
beforeEach(() => {
  mkdirSync(PLUGIN_DATA_DIR, { recursive: true });
  for (const entry of readdirSync(PLUGIN_DATA_DIR)) rmSync(join(PLUGIN_DATA_DIR, entry));
});

const plugin = (name: string) => ({ name }) as never;
const source = (file: string) => readFileSync(join(PLUGIN_DATA_DIR, file), "utf-8");

describe("writePluginData owner 标记与名字校验", () => {
  it("首行 owner 标记 + 第二行 JSON 载荷（消费端按 export default 解析不受影响）", async () => {
    await writePluginData("search", { index: [1, 2] }, "search");
    expect(source("search.js")).toBe(
      '// markopress-plugin-data owner:search\nexport default {\n  "index": [\n    1,\n    2\n  ]\n}\n',
    );
  });

  it("write-if-changed：同内容重复写不落盘（mtime 不变）", async () => {
    await writePluginData("labels", { ok: true }, "ui");
    const before = source("labels.js");
    const stat = readFileSync(join(PLUGIN_DATA_DIR, "labels.js"));
    await writePluginData("labels", { ok: true }, "ui");
    expect(readFileSync(join(PLUGIN_DATA_DIR, "labels.js"))).toEqual(stat);
    expect(source("labels.js")).toBe(before);
  });

  it("非法模块名/owner（路径穿越、..、空串）直接抛错", async () => {
    await expect(writePluginData("../evil", {}, "p")).rejects.toThrow("invalid plugin data");
    await expect(writePluginData("ok", {}, "../evil")).rejects.toThrow("invalid plugin data");
    await expect(writePluginData("a..b", {}, "p")).rejects.toThrow("invalid plugin data");
    await expect(writePluginData("", {}, "p")).rejects.toThrow("invalid plugin data");
  });
});

describe("prunePluginData（差集清理）", () => {
  it("owner 在存活插件列表 → 留；不在 → 删；无标记老文件 → 删", async () => {
    await writePluginData("kept", 1, "alive");
    await writePluginData("stale", 2, "removed-plugin");
    writeFileSync(join(PLUGIN_DATA_DIR, "legacy.js"), "export default 3\n"); // 升级前无标记

    const removed = prunePluginData([plugin("alive")]);
    expect(removed.sort()).toEqual(["legacy.js", "stale.js"]);
    expect(source("kept.js")).toContain("owner:alive");
  });

  it("owner 来自 pluginCtxFor 闭包（并发调用不串味）", async () => {
    const base = { setData: async () => { throw new Error("base ctx should not be used"); } } as never;
    const a = pluginCtxFor(base, plugin("plugin-a"));
    const b = pluginCtxFor(base, plugin("plugin-b"));
    await Promise.all([
      a.setData("from-a", "A"),
      b.setData("from-b", "B"),
    ]);
    expect(source("from-a.js")).toContain("owner:plugin-a");
    expect(source("from-b.js")).toContain("owner:plugin-b");
    expect(prunePluginData([plugin("plugin-a")])).toEqual(["from-b.js"]);
  });
});
