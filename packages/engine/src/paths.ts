// 共享路径常量 —— 单独成文件是为断开 plugins.ts ↔ content.ts 的导入环
// （plugins.ts 的模块级常量需要 ROOT，而 content.ts 装配时 import plugins.ts）。
//
// 引擎抽包后的 ROOT 语义：**站点根 = 运行时 cwd**（bin 从 app 目录执行；
// workspace 内经 pnpm --filter 运行时 cwd = packages/site）。import.meta.url
// 推导不再成立——引擎文件住在 node_modules 里，不再是站点布局的一部分。
// MARKOPRESS_ROOT 环境变量可覆盖（工具脚本从别处驱动引擎用）。
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(process.env.MARKOPRESS_ROOT ?? process.cwd());

const ENGINE_MODULE_DIR = dirname(fileURLToPath(import.meta.url));

/** engine 包根（内置主题 themes/ 的锚点）。src/ 与 dist/ 同深——workspace 源码
 * 直跑与 npm 包编译产物两条路径下都指向包根。 */
export const ENGINE_PACKAGE_ROOT = resolve(ENGINE_MODULE_DIR, "..");

/** 引擎自身模块的稳定说明符：`virtual:mp/engine/<相对引擎模块目录的路径，不带扩展名>`。
 *  tags/*.marko 经它引用引擎模块；两个后端各自解析成 engineFile() 的真实文件
 *  （Rspack = rspack-shared.ts，Vite = markopress-plugin.ts）。 */
export const ENGINE_MODULE_PREFIX = "virtual:mp/engine/";

/**
 * 引擎模块的绝对路径（纯函数形）：rel 相对引擎模块目录（src/ 或 dist/），不带扩展名；
 * 扩展名按 moduleUrl（某个引擎模块自身的 URL）的形态补——workspace 直跑 src/*.ts，
 * npm 包跑 dist/*.js（prepack 的 tsc 产物）。
 *
 * 给 tsc 够不着的使用方：src/ 内的相对 import 由 rewriteRelativeImportExtensions 改写
 * 扩展名，但 tags/ 原样进包、不经 tsc——`import("../src/x.ts")` 在 workspace 能解析，到
 * npm 包里指向不存在的文件。解析失败本是构建期错误，但包在 try/catch 里的动态 import
 * 会被 Rspack 降级成一条 warning（构建照过），运行期才抛 MODULE_NOT_FOUND
 * （0.2.0/0.3.0 的 <mp-search> 即此；出了 try/catch 就是硬错误——<mp-image> 的
 * server import 当初直接炸构建）。`new URL("./x.ts", import.meta.url)` 的字符串同样
 * 不会被改写。所以 tags/*.marko 与字符串路径一律经这里取路径。
 */
export function engineSibling(moduleUrl: string, rel: string): string {
  return join(dirname(fileURLToPath(moduleUrl)), `${rel}.${moduleUrl.endsWith(".ts") ? "ts" : "js"}`);
}

/** 运行中的引擎形态下的引擎模块路径——两个后端解析 virtual:mp/engine/<rel> 的入口。 */
export function engineFile(rel: string): string {
  return engineSibling(import.meta.url, rel);
}

/** 用户自定义页目录（app 根 pages/，docs/custom-pages-design.md §4.1）：
 *  组件页的非派生路由来源——不进 store，gen 期以薄包装并入 .markopress/routes/_pages/。 */
export const PAGES_DIR = join(ROOT, "pages");
