// sitemap 插件 —— app 级插件契约的第一个真实消费者（试金石 #1：API 诚实性试纸）。
//
// 契约：docs/plugin-design.md。本插件刻意不 import 装配层类型——与第三方插件走同一条
// 结构化类型契约（发布包 = 单包 markopress，不再拆 @markopress/core；内置件继续当契约的诚实性试纸）。
//
// 产出：路由 /sitemap.xml（handler 在 ./handler.ts）+ 数据模块 virtual:mp/plugin/sitemap
// + 伴生 /robots.txt（handler 在 ./robots-handler.ts，唯一动态字节 = Sitemap 指针行，
// 见 docs/robots-generation-design.md）。
// URL 集是**定稿路由表的过滤投影**（routesGenerated 通知，生成期跑）：收集型消费，
// 不自行从 store 推导——并行推导会漂（下游反馈 E1：自定义页来源加进 gen-routes 时
// 插件视野没有）。dev 下 generateRoutes 每批重跑 ⇒ 本钩子每批触发，URL 集通常不变，
// write-if-changed 吸收。
import { existsSync } from "node:fs";
import { join } from "node:path";
import { prependBase } from "@markopack/core/utils/base";
import { ROOT } from "../paths.ts";

export interface SitemapOptions {
  /** 站点绝对地址（不带尾斜杠），如 "https://example.com" */
  site: string;
}

/** 与 markopress 的 RouteInfo 结构兼容的最小面（只用到 path/origin） */
interface SitemapRoute {
  path: string;
  origin: "collection" | "user" | "plugin";
}

/** 与 markopress 的 MarkoPressPlugin 结构兼容的最小面（本插件只用到这几块） */
interface PluginHooks {
  name: string;
  routesGenerated?(ctx: SitemapCtx, routes: Array<SitemapRoute>): Promise<void>;
  routes?(ctx: SitemapCtx): Array<{ path: string; handlerModule: string; verbs: Array<"GET"> }>;
}

interface SitemapCtx {
  setData(name: string, value: unknown): Promise<void>;
  /** 站点 base（归一化；"/" = 未配置）——PluginCtx 的结构化最小面 */
  base: string;
}

export function sitemap(options: SitemapOptions): PluginHooks {
  return {
    name: "sitemap",

    routes: () => {
      const routes: Array<{ path: string; handlerModule: string; verbs: Array<"GET"> }> = [
        { path: "/sitemap.xml", handlerModule: "markopress/sitemap-handler", verbs: ["GET"] },
      ];
      // 覆盖语义：public/robots.txt 在 ⇒ 用户静态文件独占（dev 的 sirv 链与 build 的
      // adapter copy 都会拾取它），伴生路由不注册——无优先级歧义。public/ 不在 watcher
      // 内，切换在下一轮 generateRoutes 生效（差集清理删除旧包装）。
      if (!existsSync(join(ROOT, "public/robots.txt"))) {
        routes.push({ path: "/robots.txt", handlerModule: "markopress/robots-handler", verbs: ["GET"] });
      }
      return routes;
    },

    async routesGenerated(ctx, routes) {
      const urls = routes
        // handler 路由（/rss.xml 等）是端点不是页面
        .filter((route) => route.origin !== "plugin")
        .map((route) => route.path)
        // 参数模式串枚举不了具体 URL（那是 config.ssg.urls 的职责）；404 是站点
        // chrome 页（与侧边栏/prev-next 的既有排除同哲学）
        .filter((path) => !path.includes("$") && path !== "/404");
      urls.sort();
      // 子路径部署：条目带 base（sitemap-handler 侧 site + url 拼绝对 URL）；
      // base 另存一份供 robots-handler 拼 sitemap 指针。无 base 站点载荷不变
      const based = ctx.base && ctx.base !== "/" ? urls.map((url) => prependBase(url, ctx.base)) : urls;
      await ctx.setData("sitemap", {
        site: options.site,
        urls: based,
        ...(ctx.base && ctx.base !== "/" ? { base: ctx.base } : {}),
      });
    },
  };
}
