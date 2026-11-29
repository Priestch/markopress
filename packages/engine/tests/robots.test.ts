// robots.txt 伴生产出（docs/robots-generation-design.md）：
// 1. 覆盖语义——public/robots.txt 在 ⇒ sitemap 插件不注册 /robots.txt 路由（sitemap.xml
//    不受影响）；文件不在 ⇒ 伴生路由随 sitemap 一起注册。
// 2. handler 字节——RFC 9309 最小合法集 + sitemaps.org 的 Sitemap 指针行（site 复用
//    sitemap 数据模块，无独立 setData）。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";

const fixture = mkdtempSync(join(tmpdir(), "mp-robots-"));
afterAll(() => rmSync(fixture, { recursive: true, force: true }));

// sitemap.ts 的 existsSync 探测以 ROOT 为基（运行时 cwd → 测试里钉到临时目录）
vi.mock("../src/paths.ts", () => ({ ROOT: fixture }));

// handler 的数据模块（virtual:mp/plugin/sitemap 落盘文件形状：default export JSON）
vi.mock("virtual:mp/plugin/sitemap", () => ({
  default: { site: "https://x.test", urls: ["/a", "/b"] },
}));

const { sitemap } = await import("../src/builtins/sitemap.ts");
const { GET } = await import("../src/builtins/robots-handler.ts");

const routePaths = () => sitemap({ site: "https://x.test" }).routes!({} as never).map((r) => r.path);

describe("sitemap 插件的 /robots.txt 伴生路由", () => {
  it("缺省注册两条路由（sitemap.xml + robots.txt）", () => {
    expect(routePaths()).toEqual(["/sitemap.xml", "/robots.txt"]);
  });

  it("覆盖语义：public/robots.txt 在 ⇒ 只有 sitemap.xml", () => {
    mkdirSync(join(fixture, "public"), { recursive: true });
    writeFileSync(join(fixture, "public", "robots.txt"), "User-agent: *\nDisallow: /\n");
    try {
      expect(routePaths()).toEqual(["/sitemap.xml"]);
    } finally {
      rmSync(join(fixture, "public"), { recursive: true, force: true });
    }
    expect(routePaths()).toEqual(["/sitemap.xml", "/robots.txt"]);
  });
});

describe("robots-handler GET", () => {
  it("输出最小合法集 + Sitemap 指针行，text/plain", async () => {
    const res = GET();
    expect(res.headers.get("content-type")).toBe("text/plain; charset=utf-8");
    expect(await res.text()).toBe(
      "User-agent: *\nDisallow:\n\nSitemap: https://x.test/sitemap.xml\n",
    );
  });
});
