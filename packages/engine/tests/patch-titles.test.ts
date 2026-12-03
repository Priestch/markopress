// patchHtmlFiles（patchTitles 的文件操作本体）：build 后按路由补写 <title> / meta description。
// 纯函数面单独测——patchTitles 自身要经 ensureSynced 读进程级配置。
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { patchHtmlFiles, userTitleIndex } from "../src/patch-titles.ts";

const dirs: Array<string> = [];
function makeDist(): string {
  const dir = mkdtempSync(join(tmpdir(), "markopress-patch-"));
  dirs.push(dir);
  return dir;
}
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** 主题渲染形态的最小页：<title> 是站名，head 可追加条目 */
const page = (title: string, head = "") =>
  [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    "  <title>site</title>",
    head,
    "</head>",
    `<body><h1>${title}</h1></body>`,
    "</html>",
    "",
  ].join("\n");

describe("patchHtmlFiles（build 后补写 <title> / meta description）", () => {
  it("按路由查表：title 套模板、description 注入 </title> 之后；表里没有的页（如 404）不碰", () => {
    const root = makeDist();
    writeFileSync(join(root, "index.html"), page("Home")); // routeOf("index.html") = "/"
    mkdirSync(join(root, "guide"));
    writeFileSync(join(root, "guide", "markdown.html"), page("Markdown"));
    writeFileSync(join(root, "404.html"), page("404"));

    const patched = patchHtmlFiles(
      root,
      "%s · site",
      new Map([
        ["/", { title: "Home", description: "Welcome" }],
        ["/guide/markdown", { title: "Markdown" }],
      ]),
    );

    expect(patched).toBe(2);
    const home = readFileSync(join(root, "index.html"), "utf-8");
    expect(home).toContain("<title>Home · site</title>");
    expect(home).toContain('<meta name="description" content="Welcome">');
    const markdown = readFileSync(join(root, "guide", "markdown.html"), "utf-8");
    expect(markdown).toContain("<title>Markdown · site</title>");
    expect(markdown).not.toContain('name="description"'); // 无 description 的页不凭空造
    expect(readFileSync(join(root, "404.html"), "utf-8")).toContain("<title>site</title>");
  });

  it("description 去重只看 <head>：正文里出现 name=\"description\"（讲 SEO 的页的代码示例）照常注入", () => {
    const root = makeDist();
    writeFileSync(
      join(root, "seo.html"),
      [
        "<!DOCTYPE html>",
        "<html><head><title>site</title></head>",
        '<body><pre><code>&lt;meta name="description" content="…"&gt;</code></pre></body></html>',
        "",
      ].join("\n"),
    );

    const patched = patchHtmlFiles(root, "%s", new Map([["/seo", { title: "SEO", description: "Search engines" }]]));

    expect(patched).toBe(1);
    const html = readFileSync(join(root, "seo.html"), "utf-8");
    expect(html.match(/name="description"/g)).toHaveLength(2); // 正文里的示例 + 注入的
    expect(html.indexOf('<meta name="description" content="Search engines">')).toBeLessThan(html.indexOf("<body>"));
  });

  it("head 里已有 description（head 条目给的）不重复注入", () => {
    const root = makeDist();
    writeFileSync(join(root, "a.html"), page("A", '<meta name="description" content="from head entries">\n'));

    patchHtmlFiles(root, "%s", new Map([["/a", { title: "A", description: "Not injected" }]]));

    const html = readFileSync(join(root, "a.html"), "utf-8");
    expect(html.match(/name="description"/g)).toHaveLength(1);
    expect(html).toContain('content="from head entries"');
    expect(html).not.toContain("Not injected");
  });

  it("title / description 做 HTML 转义", () => {
    const root = makeDist();
    writeFileSync(join(root, "x.html"), page("x"));

    patchHtmlFiles(root, "%s · site", new Map([["/x", { title: 'A <b> & "q"', description: "a & b" }]]));

    const html = readFileSync(join(root, "x.html"), "utf-8");
    expect(html).toContain("<title>A &lt;b&gt; &amp; &quot;q&quot; · site</title>");
    expect(html).toContain('<meta name="description" content="a &amp; b">');
  });
});

describe("userTitleIndex（用户页 mpPage.title → 路由表，I2 标题通道）", () => {
  it("裸页与套壳页一视同仁；无 title 的用户页不进表；非法写法 fail fast", () => {
    const root = mkdtempSync(join(tmpdir(), "mp-user-titles-"));
    dirs.push(root);
    const pagesDir = join(root, "pages");
    mkdirSync(join(pagesDir, "guide"), { recursive: true });
    writeFileSync(join(pagesDir, "about.marko"), 'export const mpPage = { layout: true, title: "自传 · 李志" }\n<p/>');
    writeFileSync(join(pagesDir, "guide", "index.marko"), 'export const mpPage = { title: "指南" }\n<p/>');
    writeFileSync(join(pagesDir, "bare.marko"), "<p/>");
    const byRoute = userTitleIndex(pagesDir);
    expect(byRoute.get("/about")).toEqual({ title: "自传 · 李志" });
    expect(byRoute.get("/guide")).toEqual({ title: "指南" }); // 嵌套 index 折叠（/guide/index → /guide）
    expect(byRoute.has("/bare")).toBe(false); // 无 title 不进表
    writeFileSync(join(pagesDir, "legacy.marko"), "export const mpLayout = true\n<p/>");
    expect(() => userTitleIndex(pagesDir)).toThrow(/mpLayout 已更名为 mpPage/);
  });
});
