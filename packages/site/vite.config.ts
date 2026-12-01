// markopress —— Vite 对照路径（包裹 @marko/run 的 Vite 插件；主链路是 markopack/Rspack，
// 即 `markopress dev|build`——这里只用于对比与回归，见 docs/perf-rspack-vs-vite.md）。
//
// markopressPlugin()（"markopress/vite"，源码 packages/engine/src/markopress-plugin.ts）负责：
//   - config:  内容层 sync + 路由生成（先于 marko-run 的 routes 目录 walk）
//   - 虚拟模块 virtual:mp/content/<collection>/<id> → { data, segments, headings }
//   - configureServer: 监听 content/*.md → re-sync → 增量失效（死锁纪律见 spike-notes）
//
// markoRun() 的 routesDir 指向生成目录。static adapter 不传 urls：它本来就会
// 把路由表里所有无参数路由全部入队爬取，显式清单会让每页爬两次（并发 ×2，
// 大站点直接 OOM——2026-10-14 实测）。带参数的路由需要 urls 补充：主链路经
// config.ssg.urls 接线（rspack-build.ts），本对照路径未接——参数路由在这里不产页面。
import markoRun from "@marko/run/vite";
import staticAdapter from "@marko/run-adapter-static";
import { markopressPlugin } from "markopress/vite";

export default {
  plugins: [
    markopressPlugin(),
    ...markoRun({
      routesDir: ".markopress/routes",
      adapter: staticAdapter(),
    }),
  ],
};
