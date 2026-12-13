// sitemap 的 routesGenerated：URL 集是定稿路由表的过滤投影——收集，不推导
// （下游反馈 E1：自定义页曾因插件自行推导而缺席，/404 反而入围）。
// 子路径部署（config.base）：条目带 base 前缀，base 随载荷另存（robots 指针用）。
import { describe, expect, it } from "vitest";
import { sitemap } from "../src/builtins/sitemap.ts";

interface TestRoute {
  path: string;
  origin: "collection" | "user" | "plugin";
  collection?: string;
}

const written: Array<{ name: string; value: unknown }> = [];
const ctx = (base: string) => ({
  base,
  setData: async (name: string, value: unknown) => {
    written.push({ name, value });
  },
});

const collect = (routes: Array<TestRoute>, base = "/") => {
  written.length = 0;
  return sitemap({ site: "https://x.test" }).routesGenerated!(ctx(base) as never, routes as never);
};

describe("sitemap routesGenerated（收集定稿路由表）", () => {
  it("collection + user 页入围；plugin handler、参数模式串、/404 出局；排序输出", async () => {
    await collect([
      { path: "/guide/b", origin: "collection", collection: "docs" },
      { path: "/", origin: "collection", collection: "docs" },
      { path: "/404", origin: "collection", collection: "docs" }, // 集合 404 entry
      { path: "/landing", origin: "user" },
      { path: "/404", origin: "user" }, // pages/404.marko
      { path: "/blog/$slug", origin: "user" }, // 参数页：枚举不了具体 URL
      { path: "/sitemap.xml", origin: "plugin" },
      { path: "/robots.txt", origin: "plugin" },
    ]);
    expect(written[0]?.name).toBe("sitemap");
    expect(written[0]?.value).toEqual({ site: "https://x.test", urls: ["/", "/guide/b", "/landing"] });
  });

  it("空表 → 空 URL 集（write-if-changed 吸收无变化轮次）", async () => {
    await collect([]);
    expect(written[0]?.value).toEqual({ site: "https://x.test", urls: [] });
  });

  it("子路径站点：条目带 base 前缀，base 随载荷透传", async () => {
    await collect(
      [
        { path: "/", origin: "collection", collection: "docs" },
        { path: "/guide/b", origin: "collection", collection: "docs" },
      ],
      "/docs/",
    );
    expect(written[0]?.value).toEqual({
      site: "https://x.test",
      urls: ["/docs/", "/docs/guide/b"],
      base: "/docs/",
    });
  });
});
