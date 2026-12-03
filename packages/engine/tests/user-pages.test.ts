// 用户自定义页非派生通道测试（docs/custom-pages-design.md §6）。
// mergeUserPages / pruneGeneratedTree 是纯函数（目录进目录出）——不需要站点 fixture；
// 树迁移自愈与「用户文件不被清理」在 pruneGeneratedTree 层验证。
// 404 特例（2026-11-10）：pages/404.marko → routes 根 +404.marko（marko-run
// NotFound 身位），包装不进 _pages/。
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { layoutTemplate, notFoundTemplate, pruneGeneratedTree } from "../src/gen-routes.ts";
import type { I18nSettings } from "../src/plugins.ts";
import {
  type MpPageMeta,
  mergeUserPages,
  readMpPage,
  scanUserPages,
  userPageFileFor,
  userPageWrapperSource,
} from "../src/user-pages.ts";

let root: string;
let pagesDir: string;
let routesDir: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "mp-user-pages-"));
  pagesDir = join(root, "pages");
  // 镜像真实树（app 根 pages/ 与 .markopress/routes/ 的相对深度）——包装 import
  // 路径形状（../../../pages/…）随此钉住
  routesDir = join(root, ".markopress", "routes");
  mkdirSync(join(routesDir, "_content"), { recursive: true });
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

const writePage = (rel: string, source = "<p>page</p>"): void => {
  const file = join(pagesDir, rel);
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, source);
};

// mpPage 包装选项（假主题与 i18n.test.ts 同款——Layout 开标签断言不含路径）
const theme = { dir: "/repo/packages/engine/themes/docs", tagsDir: "tags" };
const opts = () => ({ theme, slots: [] as Array<string>, genDir: dirname(routesDir) });
const merge = (taken: Map<string, string> = new Map()) =>
  mergeUserPages(pagesDir, routesDir, taken, opts());

describe("scanUserPages 文件名映射与命名禁令", () => {
  it("index → /；嵌套目录 → 深路径；非 .marko 不产路由", () => {
    writePage("index.marko");
    writePage("about.marko");
    writePage("pricing/team.marko");
    writePage("helper.ts");
    const pages = scanUserPages(pagesDir);
    expect(pages.map((p) => p.route).sort()).toEqual(["/", "/about", "/pricing/team"]);
    expect(pages.find((p) => p.rel === "pricing/team.marko")?.file).toBe("pricing.team+page.marko");
    expect(userPageFileFor("index.marko")).toBe("+page.marko");
  });

  // 嵌套 index 折叠（2026-11-11，#8）：guide/index.marko 必须服务 /guide 而非
  // /guide/index——不折叠的话落 guide.index+page.marko，marko-run 只按字面段
  // 服务 /guide/index（pdflux /guide 重定向页实测踩中）。
  it("嵌套 index 折叠：pricing/index.marko → /pricing + pricing+page.marko", () => {
    writePage("pricing/index.marko");
    writePage("guide/index.marko");
    const pages = scanUserPages(pagesDir);
    expect(pages.map((p) => p.route).sort()).toEqual(["/guide", "/pricing"]);
    expect(pages.find((p) => p.rel === "pricing/index.marko")?.file).toBe("pricing+page.marko");
    expect(pages.find((p) => p.rel === "guide/index.marko")?.file).toBe("guide+page.marko");
    expect(userPageFileFor("guide/index.marko")).toBe("guide+page.marko");
    expect(userPageFileFor("a/b/index.marko")).toBe("a.b+page.marko");
  });

  it.each(["[slug].marko", "+layout.marko", "_group/x.marko", "v1.2.marko"])(
    "违禁命名 fail fast：%s",
    (rel) => {
      writePage(rel);
      expect(() => scanUserPages(pagesDir)).toThrow(/\[markopress\]/);
    },
  );
});

describe("mergeUserPages 薄包装与镜像清理", () => {
  it("写入包装（显式 import 用户真身）+ 幂等（二次零写入）", () => {
    writePage("about.marko");
    const first = merge(new Map());
    expect(first.written).toEqual(["_pages/about+page.marko"]);
    const wrapper = join(routesDir, "_pages", "about+page.marko");
    expect(readFileSync(wrapper, "utf-8")).toContain(
      `import Page from "../../../pages/about.marko"`,
    );
    expect(readFileSync(wrapper, "utf-8")).toContain("<Page ...input/>");
    const second = merge(new Map());
    expect(second.written).toEqual([]);
    expect(second.removed).toEqual([]);
  });

  it("路由撞车 fail fast：报冲突双方", () => {
    writePage("index.marko");
    const taken = new Map([["/", '集合 entry "index"']]);
    expect(() => merge(taken)).toThrow(
      /pages\/index\.marko.*集合 entry "index"/,
    );
  });

  it("404 特例：包装落 routes 根（marko-run NotFound 身位），不进 _pages/；撤走后标记复位", () => {
    writePage("404.marko");
    const first = merge(new Map());
    expect(first.hasNotFoundPage).toBe(true);
    expect(existsSync(join(routesDir, "+404.marko"))).toBe(true);
    expect(existsSync(join(routesDir, "_pages", "404+page.marko"))).toBe(false);
    expect(first.written).toContain("+404.marko");
    // 根级文件的删除归 gen-routes 根清理（hasNotFoundPage → expectedRoot），这里只验标记
    rmSync(join(pagesDir, "404.marko"));
    const after = merge(new Map());
    expect(after.hasNotFoundPage).toBe(false);
  });

  it("嵌套 index 折叠 merge 面（blockers #8）：包装落 _pages/guide+page.marko；与显式同名页撞车 fail fast", () => {
    writePage("guide/index.marko");
    const merged = merge(new Map());
    expect(merged.written).toContain("_pages/guide+page.marko");
    expect(existsSync(join(routesDir, "_pages", "guide+page.marko"))).toBe(true);
    // 折叠把「目录 index」与「显式同名页」收进同一 URL——taken 渐进占用，后者 fail fast
    writePage("guide.marko");
    expect(() => merge(new Map())).toThrow(/路由撞车/);
  });

  it("删源 → 包装清理；pages 空 → _pages 目录消失", () => {
    writePage("a.marko");
    writePage("b.marko");
    merge(new Map());
    rmSync(join(pagesDir, "b.marko"));
    const after = merge(new Map());
    expect(after.removed).toContain("(removed) _pages/b+page.marko");
    expect(existsSync(join(routesDir, "_pages", "a+page.marko"))).toBe(true);
    rmSync(join(pagesDir, "a.marko"));
    merge(new Map());
    expect(existsSync(join(routesDir, "_pages"))).toBe(false);
  });

  it("mpPage 变更 → 包装按需重写（dev 批末 generateRoutes 重读源码的 merge 面）", () => {
    writePage("about.marko");
    expect(merge(new Map()).written).toContain("_pages/about+page.marko"); // 裸页
    writePage("about.marko", "export const mpPage = { layout: true }\n\n<p>x</p>");
    const wrapper = join(routesDir, "_pages", "about+page.marko");
    expect(merge(new Map()).written).toContain("_pages/about+page.marko"); // 重写为外壳
    expect(readFileSync(wrapper, "utf-8")).toContain("<Layout ");
    writePage("about.marko"); // 撤销导出 → 回裸页（同样重写）
    expect(merge(new Map()).written).toContain("_pages/about+page.marko");
    expect(readFileSync(wrapper, "utf-8")).not.toContain("<Layout ");
    expect(merge(new Map()).written).toEqual([]); // 内容编辑（非 mpPage）零写入
  });

  it("用户 404 同样支持 mpPage（包装在 routes 根，site.json 引用深一档）", () => {
    writePage("404.marko", "export const mpPage = { layout: true }\n\n<p>x</p>");
    expect(merge(new Map()).written).toContain("+404.marko");
    const wrapper = readFileSync(join(routesDir, "+404.marko"), "utf-8");
    expect(wrapper).toContain(`import site from "../site.json"`);
    expect(wrapper).toContain("<Layout ");
    expect(wrapper).toContain("<Page ...input/>");
  });
});

describe("readMpPage 静态解析（gen 期读源码，不执行页面代码）", () => {
  const read = (source: string): MpPageMeta | undefined => {
    writePage("about.marko", source);
    return readMpPage(join(pagesDir, "about.marko"), "pages/about.marko", pagesDir);
  };

  it("单键 / 多键 / 跨行 / 未声明 / 空对象", () => {
    expect(read('export const mpPage = { layout: true }\n<p>x</p>')).toEqual({ layout: true });
    expect(read("export const mpPage = { layout: false }\n<p>x</p>")).toEqual({ layout: false });
    expect(read('export const mpPage = {\n  layout: true,\n  title: "自传 · 李志",\n}\n<p>x</p>')).toEqual({
      layout: true,
      title: "自传 · 李志",
    });
    expect(read('export const mpPage = { title: "仅标题的裸页" }\n<p>x</p>')).toEqual({ title: "仅标题的裸页" });
    expect(read("<p>x</p>")).toBe(undefined);
    expect(read("export const mpPage = {}\n<p>x</p>")).toBe(undefined);
  });

  it("layout 字符串路径（单双引号）；不存在 / 非 .marko / 在 pages 内 fail fast", () => {
    mkdirSync(join(root, "components"), { recursive: true });
    writeFileSync(join(root, "components", "shell.marko"), "<nav>shell</nav>");
    expect(read('export const mpPage = { layout: "../components/shell.marko" }\n<p>x</p>')).toEqual({
      layout: "../components/shell.marko",
    });
    expect(read("export const mpPage = { layout: '../components/shell.marko' }\n<p>x</p>")).toEqual({
      layout: "../components/shell.marko",
    });
    expect(() => read('export const mpPage = { layout: "../components/missing.marko" }\n<p>x</p>')).toThrow(/不存在/);
    expect(() => read('export const mpPage = { layout: "../components/shell" }\n<p>x</p>')).toThrow(/\.marko/);
    writePage("in-pages.marko", "<nav/>");
    expect(() => read('export const mpPage = { layout: "./in-pages.marko" }\n<p>x</p>')).toThrow(/pages\/ 内/);
  });

  it("旧 mpLayout 写法 → 迁移错误（不静默丢壳）；let / var 同样报错", () => {
    expect(() => read("export const mpLayout = true\n<p>x</p>")).toThrow(/mpLayout 已更名为 mpPage/);
    expect(() => read('export const mpPage = { layout: true }\nexport const mpLayout = true\n<p>x</p>')).toThrow(
      /mpLayout 已更名为 mpPage/,
    );
    expect(() => read("export let mpPage = { layout: true }\n<p>x</p>")).toThrow(/const/);
  });

  it("未知键 / 重复键 / 嵌套 / 变量 / 模板串 / 非对象 fail fast", () => {
    expect(() => read('export const mpPage = { layout: true, order: "3" }\n<p>x</p>')).toThrow(/不认识的键 "order"/); // 合法字面量值 + 白名单外键 → 键名报错
    expect(() => read('export const mpPage = { order: 3 }\n<p>x</p>')).toThrow(/只认扁平对象的字面量键值.*order: 3/); // 数字字面量属值语法不支持，残留片段入报错
    expect(() => read("export const mpPage = { layout: true, layout: false }\n<p>x</p>")).toThrow(/重复/);
    expect(() => read("export const mpPage = { layout: cfg.layout }\n<p>x</p>")).toThrow(/只认扁平对象的字面量键值/);
    expect(() => read("export const mpPage = { layout: `x` }\n<p>x</p>")).toThrow(/只认扁平对象的字面量键值/);
    expect(() => read("export const mpPage = { nested: { a: 1 } }\n<p>x</p>")).toThrow(/只认扁平对象的字面量键值/);
    expect(() => read("export const mpPage = true\n<p>x</p>")).toThrow(/对象字面量/);
    expect(() => read("export const mpPage = { layout: true\n<p>x</p>")).toThrow(/未闭合/);
  });

  it("注释与示例字样不生效（感知面：静默路径只剩写法不合法 → 大声报错）", () => {
    // 行注释收尾的合法配置
    expect(read("export const mpPage = { layout: true } // 主题外壳\n<p>x</p>")).toEqual({ layout: true });
    // 跨行块注释 / 行注释掉的配置
    expect(read("/*\nexport const mpPage = { layout: true }\n*/\n<p>x</p>")).toBe(undefined);
    expect(read("// export const mpPage = { layout: true }\n<p>x</p>")).toBe(undefined);
    // 模板串里的示例字样（文档页放用法示例的场景）不误当配置
    expect(read("export const sample = `\nexport const mpPage = { layout: true }\n`\n<p>sample</p>")).toBe(undefined);
    // 字符串里的 // 不是注释（URL 常见）——剥离不误伤
    expect(read('export const url = "https://x.test/a"\nexport const mpPage = { layout: true }\n<p>x</p>')).toEqual({
      layout: true,
    });
    // 缩进的 export（Marko 编译器本就拒绝顶层缩进 export）不命中
    expect(read("<p>x</p>\n  export const mpPage = { layout: true }")).toBe(undefined);
  });
});

describe("userPageWrapperSource 三形态", () => {
  it("默认 / false = 纯透传（原始薄包装，字节不变）", () => {
    writePage("about.marko");
    const bare = `import Page from "../../../pages/about.marko"\n\n<Page ...input/>\n`;
    const wrapperDir = join(routesDir, "_pages");
    expect(userPageWrapperSource(join(pagesDir, "about.marko"), wrapperDir, undefined, opts())).toBe(bare);
    expect(userPageWrapperSource(join(pagesDir, "about.marko"), wrapperDir, { layout: false }, opts())).toBe(bare);
    // 仅 title（裸页 + 补写）不改包装形态
    expect(userPageWrapperSource(join(pagesDir, "about.marko"), wrapperDir, { title: "x" }, opts())).toBe(bare);
  });

  it("true = 主题外壳：site.json/Layout import + Page 作 body + 插件槽位接线", () => {
    writePage("about.marko");
    const src = userPageWrapperSource(join(pagesDir, "about.marko"), join(routesDir, "_pages"), { layout: true }, {
      ...opts(),
      slots: ["mp-search"],
    });
    expect(src).toContain(`import site from "../../site.json"`);
    expect(src).toMatch(/import Layout from "[^"]*\/mp-layout\.marko"/);
    expect(src.indexOf("<Layout ")).toBeLessThan(src.indexOf("<Page ...input/>"));
    expect(src.indexOf("<Page ...input/>")).toBeLessThan(src.indexOf("</Layout>"));
    expect(src).toContain("<@search>");
    // i18n 站点：与组 layout 同款渲染期语言推导
    const i18nSrc = userPageWrapperSource(join(pagesDir, "about.marko"), join(routesDir, "_pages"), { layout: true }, {
      ...opts(),
      i18n: {} as I18nSettings,
    });
    expect(i18nSrc).toContain("<const/locale=(localeOf($global.url.pathname))>");
    expect(i18nSrc).toContain("lang=locale");
  });

  it("字符串 = 自定义壳：显式 import 用户 shell（无主题 props），槽位照接", () => {
    writePage("about.marko");
    mkdirSync(join(root, "components"), { recursive: true });
    writeFileSync(join(root, "components", "shell.marko"), "<nav>shell</nav>");
    const src = userPageWrapperSource(
      join(pagesDir, "about.marko"),
      join(routesDir, "_pages"),
      { layout: "../components/shell.marko" },
      { ...opts(), slots: ["mp-search"] },
    );
    expect(src).toContain(`import Layout from "../../../components/shell.marko"`);
    expect(src).toContain("<@search>");
    expect(src).not.toContain("site.json"); // 壳的契约归作者，不硬塞主题数据
  });
});

describe("Layout 调用形状三处一致（layout-shape 唯一事实源）", () => {
  const openOf = (source: string): string => source.split("\n").find((line) => line.startsWith("<Layout "))!;
  it("mpPage 包装 === 根 404（同为 body 传法）；组 layout = 同 props + content 属性", () => {
    writePage("about.marko");
    const wrapper = userPageWrapperSource(join(pagesDir, "about.marko"), join(routesDir, "_pages"), { layout: true }, opts());
    const notFound = notFoundTemplate(theme, "docs");
    const layout = layoutTemplate(theme, [], undefined);
    expect(openOf(wrapper)).toBe(openOf(notFound));
    expect(openOf(layout)).toBe(openOf(notFound).replace(/>$/, " content=input.content>"));
    // 404 槽位遗漏修复（F1 附带）：notFoundTemplate 现在接收 slots
    expect(notFoundTemplate(theme, "docs", undefined, ["mp-search"])).toContain("<@search>");
  });
});

describe("pruneGeneratedTree 按来源差集清理", () => {
  it("用户包装不被根清理吃掉；旧树顶层残留迁移自愈消失", () => {
    // 新树（§4.2 形态）
    writeFileSync(join(routesDir, "_content", "+layout.marko"), "layout");
    writeFileSync(join(routesDir, "_content", "guide.intro+page.marko"), "page");
    mkdirSync(join(routesDir, "_pages"));
    writeFileSync(join(routesDir, "_pages", "about+page.marko"), "wrapper");
    // 旧树残留（升级前形态：顶层平铺 + 根 layout）
    writeFileSync(join(routesDir, "+layout.marko"), "old layout");
    writeFileSync(join(routesDir, "guide.intro+page.marko"), "old page");

    const removed = pruneGeneratedTree(
      routesDir,
      new Set(["_content", "+404.marko"]),
      new Set(["+layout.marko", "guide.intro+page.marko"]),
    );
    expect(removed).toContain("(removed) +layout.marko");
    expect(removed).toContain("(removed) guide.intro+page.marko");
    // _pages 镜像自管（根清理只认组目录本身）；_content 内容按派生清单保留
    expect(existsSync(join(routesDir, "_pages", "about+page.marko"))).toBe(true);
    expect(existsSync(join(routesDir, "_content", "+layout.marko"))).toBe(true);
    expect(existsSync(join(routesDir, "+layout.marko"))).toBe(false);
  });
});
