// 引擎自身模块的双形态解析：workspace 直跑 src/*.ts，npm 包跑 dist/*.js。
//
// tags/ 原样进包、不经 tsc——里面的运行期 import 写成 ../src/*.ts 时 workspace 一切正常，
// 到 npm 包里却指向不存在的文件。解析失败本是构建错误，但 try/catch 里的动态 import 会被
// Rspack 降级成 warning（构建照过），运行期才抛 MODULE_NOT_FOUND（0.2.0/0.3.0 的
// <mp-search> 即此；出了 try/catch 就是硬错误）。这里用「包内只有 tags/、没有 src/」的
// 模拟安装布局把那一面搬进单测；dist 形态见末尾的 skipIf 分支（引擎构建后生效）。
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { rspack } from "@rspack/core";
import { JSDOM } from "jsdom";
import sharp from "sharp";
import { afterAll, describe, expect, it } from "vitest";

const root = mkdtempSync(join(tmpdir(), "mp-engine-modules-"));
process.env.MARKOPRESS_ROOT = root;
const engine = dirname(import.meta.dirname);
const { ENGINE_MODULE_PREFIX, engineFile, engineSibling } = await import("../src/paths.ts");
const { mpRspack } = await import("../src/rspack-shared.ts");
const { markopressPlugin } = await import("../src/markopress-plugin.ts");
const require = createRequire(import.meta.url);
const packRequire = createRequire(import.meta.resolve("@markopack/rspack"));
const loader = join(dirname(packRequire.resolve("@markopack/compiler")), "marko-loader.js");

// 模拟 npm 安装布局：包内只有原样发布的单元，没有 src/——../src/*.ts 在这里一律不存在
// （exports 取 publishConfig 生效后的形状；依赖照 pnpm 布局挂在包自己的 node_modules 下）
const installed = join(root, "node_modules", "markopress");
cpSync(join(engine, "tags"), join(installed, "tags"), { recursive: true });
cpSync(join(engine, "marko.json"), join(installed, "marko.json"));
const pkg = JSON.parse(readFileSync(join(engine, "package.json"), "utf8"));
writeFileSync(join(installed, "package.json"), JSON.stringify({ ...pkg, exports: pkg.publishConfig.exports }));
const deps = [join(engine, "node_modules"), join(engine, "..", "..", "node_modules")]
  .find((dir) => existsSync(join(dir, "minisearch")));
symlinkSync(deps!, join(installed, "node_modules"), "dir");

// 站点根：package.json 声明依赖——Marko 的 taglib 探测只扫就近 package.json 的依赖
writeFileSync(join(root, "package.json"),
  JSON.stringify({ name: "fixture-site", type: "module", dependencies: { markopress: "*" } }));

// <mp-search> 的两个插件数据模块（站点侧产物，内容无关——只验证能否进包）
const pluginData = join(root, ".markopress", "plugin-data");
mkdirSync(pluginData, { recursive: true });
writeFileSync(join(pluginData, "search-ui.js"), "export default { labels: {} };");
writeFileSync(join(pluginData, "search.js"), "export default { index: {} };");

// 用户页（app 根 pages/）：<mp-search> 槽位 + <mp-image> 的两条路
// （字面量属性 → 编译期 transform；动态属性 → tag 模板的 server import）
mkdirSync(join(root, "pages"), { recursive: true });
mkdirSync(join(root, "public"), { recursive: true });
writeFileSync(join(root, "public", "known.png"), await sharp({ create: {
  width: 64, height: 32, channels: 3, background: "red",
} }).png().toBuffer());
writeFileSync(join(root, "pages", "search.marko"), "<mp-search/>");
writeFileSync(join(root, "pages", "images.marko"),
  '<mp-image src="/known.png" alt="literal" width=32 placeholder="none"/>\n' +
  '<mp-image src=input.src alt="dynamic" width=32 placeholder="none"/>');

/** rspack 接线回调（mpRspack() 的返回值；workspace src 形态，dist 形态见末尾分支） */
type Wiring = (config: any, side: "browser" | "server") => void;

async function build(name: string, entry: string, output: "dom" | "html" | "node", wiring: Wiring = mpRspack()) {
  const out = join(root, "out", name);
  const config: any = {
    mode: "development", context: root, devtool: false, entry,
    target: output === "dom" ? "web" : "node",
    experiments: { css: true },
    // CJS 产物落 .cjs：站点根 package.json 声明了 type: module
    output: { path: out, filename: output === "dom" ? "bundle.js" : "bundle.cjs",
      ...(output === "dom" ? {} : { library: { type: "commonjs2" } }) },
    // 后两条照 markopack 的规则（@markopack/rspack）：node_modules 外的 TS 过 swc、
    // .css 走原生管线——<mp-search> 带 <style>，引擎模块在 workspace 形态是 .ts
    module: { rules: [
      { test: /\.marko$/, use: [{ loader, options: { output: output === "node" ? "html" : output } }] },
      { test: /\.[cm]?[jt]sx?$/, exclude: /node_modules/, type: "javascript/auto",
        use: [{ loader: "builtin:swc-loader", options: { jsc: { parser: { syntax: "typescript" } } } }] },
      { test: /\.css$/, type: output === "dom" ? "css" : "asset/source" },
    ] },
    plugins: [],
  };
  wiring(config, output === "dom" ? "browser" : "server");
  const compiler = rspack(config);
  const stats: any = await new Promise((resolve, reject) => compiler.run((err, stats) => err ? reject(err) : resolve(stats)));
  await new Promise<void>((resolve, reject) => compiler.close(err => err ? reject(err) : resolve()));
  const json = stats.toJson({ all: false, errors: true, warnings: true });
  // try/catch 里的动态 import 解析失败只降级成 warning——只盯 errors 正是 0.2.0/0.3.0
  // 漏网的原因（夹具页面的 loadEngine 与线上一致，都包在 try/catch 里）
  expect(json.warnings, "rspack warnings").toEqual([]);
  expect(json.errors, "rspack errors").toEqual([]);
  const file = join(out, output === "dom" ? "bundle.js" : "bundle.cjs");
  // 浏览器侧有懒加载 chunk，全读进来一起查
  const code = readdirSync(out).filter((name) => /\.c?js$/.test(name))
    .map((name) => readFileSync(join(out, name), "utf8")).join("\n");
  return { code, file };
}

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("engine module resolution (running form = workspace src)", () => {
  it("engine modules are named after the running form: src/*.ts | dist/*.js", () => {
    expect(engineSibling("file:///pkg/src/paths.ts", "builtins/search-options"))
      .toBe(join("/pkg/src", "builtins", "search-options.ts"));
    expect(engineSibling("file:///pkg/dist/paths.js", "builtins/search-options"))
      .toBe(join("/pkg/dist", "builtins", "search-options.js"));
    // 运行中的引擎：单测里是 workspace 形态
    expect(engineFile("builtins/search-options")).toBe(join(engine, "src", "builtins", "search-options.ts"));
    expect(existsSync(engineFile("images"))).toBe(true);
    expect(existsSync(engineFile("image-modules"))).toBe(true);
  });

  it("Vite resolves the engine prefix to that file", () => {
    const plugin: any = markopressPlugin();
    expect(plugin.resolveId(`${ENGINE_MODULE_PREFIX}builtins/search-options`)).toBe(engineFile("builtins/search-options"));
    expect(plugin.resolveId(`${ENGINE_MODULE_PREFIX}images`)).toBe(engineFile("images"));
  });

  it("Rspack maps the engine prefix to a working module", async () => {
    const entry = join(root, "options.js");
    writeFileSync(entry, `export { SEARCH_OPTIONS } from ${JSON.stringify(`${ENGINE_MODULE_PREFIX}builtins/search-options`)};`);
    const { file } = await build("options", entry, "node");
    expect(require(file).SEARCH_OPTIONS.tokenize("中文 abc")).toEqual(["中", "文", "abc"]);
  }, 30000);

  it("tags bundled from a package without src/ resolve every import", async () => {
    expect(existsSync(join(installed, "src"))).toBe(false);
    // 浏览器包：索引配置（含 CJK 分词）真的进了包，而不是一段运行期必抛的桩
    const search = await build("search", join(root, "pages", "search.marko"), "dom");
    expect(search.code).toContain("\\p{Z}\\p{P}");
    expect(search.code).not.toContain("Cannot find module");
    // SSR：字面量图（编译期管线）与动态属性图（tag 模板的 server import）各出一张
    const images = await build("images", join(root, "pages", "images.marko"), "html");
    const html = String(await require(images.file).default.render({ src: "/known.png" }));
    expect(html.match(/<img /g)).toHaveLength(2);
    // 浏览器包：<mp-image> 的 server import 在 dom 侧只剩一个裸声明——模块顶层不得解引用它
    // （`const x = images.x` 会让每个带该 tag 的页面加载即抛）
    const client = await build("images-client", join(root, "pages", "images.marko"), "dom");
    expect(client.code).not.toContain("virtual:mp/engine/");
    expect(client.code).not.toContain("sharp");
    const dom = new JSDOM("<!doctype html><html><body></body></html>", {
      runScripts: "outside-only", pretendToBeVisual: true, url: "https://engine-fixture.test/",
    });
    try {
      expect(() => dom.window.eval(client.code)).not.toThrow();
    } finally {
      dom.window.close();
    }
  }, 30000);
});

describe("source-tree-only paths cannot creep back", () => {
  it("shipped tags never import engine modules by source-tree paths (tags/ and themes/*/tags/ ship verbatim)", () => {
    const offenders: string[] = [];
    // 原样进包的两个 tag 根：tags/ 与 themes/*/tags/（files 字段里的 themes）
    const tagRoots = [join(engine, "tags")];
    for (const theme of readdirSync(join(engine, "themes"))) {
      const dir = join(engine, "themes", theme, "tags");
      if (existsSync(dir)) tagRoots.push(dir);
    }
    for (const tagRoot of tagRoots) {
      for (const file of readdirSync(tagRoot)) {
        // 全文本匹配（跨行 import( 也逃不掉）；import type 与 typeof import() 是编译期擦除的
        // 类型面，先剥掉再扫；注释行整行剥（行尾注释挡不住，接受）
        const code = readFileSync(join(tagRoot, file), "utf8")
          .replace(/typeof\s+import\s*\([^)]*\)/g, "")
          .split("\n")
          .filter((line) => !/^\s*(?:\/\/|\/\*|\*)/.test(line) && !/^\s*import\s+type\b/.test(line))
          .join("\n");
        for (const match of code.matchAll(
          /(?:\bimport\s*\(\s*|\bimport\s+|\bfrom\s+|\brequire\s*\(\s*|\bnew URL\s*\(\s*|\bimport\.meta\.resolve\s*\(\s*)["'](\.{1,2}\/[^"']+)["']/g,
        )) {
          // 危险形状 = 相对路径指进引擎 src/（tags 在包根、themes 里各隔一两层，../src 与
          // ../../src 都命中这条子串）；主题内 ./ 兄弟或裸说明符不在此列
          if (/\.\.\/src\//.test(match[1])) {
            offenders.push(`${relative(engine, join(tagRoot, file))}: ${match[1]}`);
          }
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("src never derives engine-module paths from relative .ts literals (they reach dist/ unchanged)", () => {
    const offenders: string[] = [];
    // tsc 只改写 import 说明符，不改写字符串路径：join/resolve/require/new URL 的参数里出现
    // "./x.ts"、"../x.ts" 字面量，到 dist 形态就指向不存在的文件（rspack-shared 当初的
    // ./image-modules.ts 即此）。要求带 ./ 的相对形状——裸 "config.ts" 是站点侧路径
    // （ROOT 锚定），不是引擎模块；import.meta.url 同行再加一条裸文件名的形状。
    const RELATIVE_TS = /(?:\bjoin\s*\(|\bresolve\s*\(|\brequire\s*\(|\bnew URL\s*\()[^;\n]*["'`]\.{1,2}\/[^"'`]*\.ts["'`]/;
    const SIBLING_VIA_URL = /(?:\bjoin\s*\(|\bresolve\s*\()[^;\n]*import\.meta\.url[^;\n]*["'`][^"'`]*\.ts["'`]/;
    const isComment = (line: string) => /^\s*(?:\/\/|\/\*|\*)/.test(line);
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const file = join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(file);
        } else if (/\.ts$/.test(entry.name) && !entry.name.endsWith(".d.ts")) {
          for (const line of readFileSync(file, "utf8").split("\n")) {
            if (isComment(line)) continue;
            if (RELATIVE_TS.test(line) || SIBLING_VIA_URL.test(line)) {
              offenders.push(`${relative(engine, file)}: ${line.trim().slice(0, 90)}`);
            }
          }
        }
      }
    };
    walk(join(engine, "src"));
    expect(offenders).toEqual([]);
  });
});

describe("compiled dist form (skipped until the engine is built; the release script runs build before test, so the release gate exercises it)", () => {
  const dist = join(engine, "dist");
  it.skipIf(!existsSync(join(dist, "rspack-shared.js")))(
    "the shipped tags bundle against dist/*.js through the dist wiring itself",
    async () => {
      // 完整走一遍 npm 形态：接线本体换成编译产物 dist/rspack-shared.js——
      // virtual:mp/engine/* 由此解析到 dist/*.js，tags/ 原样编译。prepack 的 tsc 若停产了
      // images / image-modules / builtins/search-options 任一产物，这里先红。
      const { mpRspack: mpRspackDist } = (await import(pathToFileURL(join(dist, "rspack-shared.js")).href)) as {
        mpRspack: typeof mpRspack;
      };
      const wiring = mpRspackDist();
      const search = await build("dist-search", join(root, "pages", "search.marko"), "dom", wiring);
      expect(search.code).toContain("\\p{Z}\\p{P}");
      expect(search.code).not.toContain("Cannot find module");
      const images = await build("dist-images", join(root, "pages", "images.marko"), "html", wiring);
      const html = String(await require(images.file).default.render({ src: "/known.png" }));
      expect(html.match(/<img /g)).toHaveLength(2);
    },
    30000,
  );
});
