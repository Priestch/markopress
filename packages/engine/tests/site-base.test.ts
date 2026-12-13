// site-base（渲染期 base 读取 + withBase 前缀）单测。MARKOPRESS_ROOT 指到临时目录
// 后动态 import——与 images.test.ts 同款隔离契约（site-base 现读 env，静态引用它
// 不再钉死 paths.ts 的 ROOT，这正是本模块存在的理由，见 src/site-base.ts 头注）。
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const ROOT = mkdtempSync(join(tmpdir(), "mp-site-base-"));
process.env.MARKOPRESS_ROOT = ROOT;
mkdirSync(join(ROOT, ".markopress"), { recursive: true });
const settingsFile = join(ROOT, ".markopress", "site-settings.json");

const { loadBase, withBase, __testResetBaseCache } = await import("../src/site-base.ts");

const setBase = (base: string) => {
  writeFileSync(settingsFile, `${JSON.stringify({ base }, null, 2)}\n`);
  __testResetBaseCache(); // mtime 毫秒粒度内连续写会漏失效，测试直接清缓存
};

afterAll(() => {
  rmSync(ROOT, { recursive: true, force: true });
});

describe("loadBase", () => {
  it("无设置文件 = /（零改写路径）", () => {
    __testResetBaseCache();
    expect(loadBase()).toBe("/");
  });

  it("读归一化 base；文件变更后生效", () => {
    setBase("/docs/");
    expect(loadBase()).toBe("/docs/");
    setBase("/zh/");
    expect(loadBase()).toBe("/zh/");
  });
});

describe("withBase", () => {
  it("无设置文件 = /：任何输入原样返回（无 base 站点逐字节不变）", () => {
    rmSync(settingsFile, { force: true });
    __testResetBaseCache();
    expect(withBase("/guide/")).toBe("/guide/");
    expect(withBase("https://x.test")).toBe("https://x.test");
  });

  it("站点根路径带前缀；query/fragment 保留在尾部", () => {
    setBase("/docs/");
    expect(withBase("/guide/intro")).toBe("/docs/guide/intro");
    expect(withBase("/")).toBe("/docs/");
    expect(withBase("/landing.css?v=1#x")).toBe("/docs/landing.css?v=1#x");
  });

  it("外部 URL / 协议相对 / 锚点 / 相对路径原样", () => {
    setBase("/docs/");
    expect(withBase("https://cdn.example.com/a.png")).toBe("https://cdn.example.com/a.png");
    expect(withBase("//cdn.example.com/a.png")).toBe("//cdn.example.com/a.png");
    expect(withBase("#anchor")).toBe("#anchor");
    expect(withBase("./rel")).toBe("./rel");
    expect(withBase("mailto:a@b.c")).toBe("mailto:a@b.c");
  });
});
