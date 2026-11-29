// /robots.txt 的 GET handler —— sitemap 插件的伴生产出（robots-generation-design.md）。
// 数据复用 virtual:mp/plugin/sitemap（contentSynced 已落盘 { site, urls }；robots 只用
// site 拼 Sitemap 指针——唯一动态字节，故无独立数据模块）。
import data from "virtual:mp/plugin/sitemap";

interface SitemapData {
  site: string;
}

export function GET(): Response {
  const { site } = data as SitemapData;
  // RFC 9309 最小合法集（空 Disallow = 全放行）+ sitemaps.org 协议的 Sitemap 行
  const body = ["User-agent: *", "Disallow:", "", `Sitemap: ${site}/sitemap.xml`, ""].join("\n");
  return new Response(body, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
