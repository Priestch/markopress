// per-page <title> 补写（postbuild HTML patch）。
//
// marko-run 无 head 通道（融合只传 render body，源码核实过；唯一例外是 error 路由
// input）⇒ 页面标题只能在 SSG 产物上补：爬取完成后按 route→entry 映射替换 <title>
// + 注入 <meta name="description">。框架内置（每站刚需，非可选插件）。
//
// 模板：theme.options.titleTemplate（"%s" 占位），默认 "%s"；无 data.title 的页不碰
// （保留主题渲染的站名标题）。dev 期不跑（显示站名——已知边界，记 CLAUDE.md）。
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ContentConfig, DataEntry } from "./content/index.ts";
import { ensureSynced } from "./content.ts";
import { projectPage } from "./gen-routes.ts";
import { PAGES_DIR } from "./paths.ts";
import { readMpPage, scanUserPages } from "./user-pages.ts";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** dist HTML 文件路径 → 路由（/a/b.html → /a/b；/a/index.html → /a；index.html → /） */
function routeOf(relativePath: string): string {
  let p = relativePath.replaceAll("\\", "/").replace(/\.html$/, "");
  if (p === "index") return "/";
  if (p.endsWith("/index")) p = p.slice(0, -"/index".length);
  return `/${p}`;
}

function readdirSyncSafe(dir: string): boolean {
  try {
    readdirSync(dir);
    return true;
  } catch {
    return false;
  }
}

function walkHtml(dir: string, base: string, out: Array<string>): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walkHtml(full, base, out);
    else if (entry.name.endsWith(".html")) out.push(full.slice(base.length + 1));
  }
}

/**
 * route → { title, description }（标题补写的查找表；导出供测试）。全部集合——标题补写
 * 不受侧边栏集合过滤影响。键 = 路由表投影的 route（projectPage——与 dist 文件路径
 * 同源；带 route.prefix 的集合落 /<prefix>/…，裸 store id 会让同 id 的另一个集合顶掉
 * 真实页面的标题）；route: false 的集合没有页面，不进表。
 */
export function titleIndex(
  config: ContentConfig,
  entriesOf: (collection: string) => Array<DataEntry>,
): Map<string, { title?: string; description?: string }> {
  const byRoute = new Map<string, { title?: string; description?: string }>();
  for (const [name, collectionConfig] of Object.entries(config.collections)) {
    for (const entry of entriesOf(name)) {
      const page = projectPage(name, collectionConfig.route, entry);
      if (page) byRoute.set(page.route, { title: page.title, description: page.description });
    }
  }
  return byRoute;
}

/**
 * route → { title }（用户自定义页通道——I2 标题通道）。页面源码里 `export const
 * mpPage = { title: "…" }` 静态读出（与 gen 期同一扫描：不执行页面代码，非法写法
 * 早已在 gen 期 fail fast，此处只会遇到合法配置）。裸页同样生效——title 补写与
 * 是否套壳无关（opt-in 声明制）。i18n 站的 pages/zh/ 子树照常扫描（route 自带
 * /zh/ 前缀）。导出供测试。
 */
export function userTitleIndex(pagesDir: string): Map<string, { title?: string }> {
  const byRoute = new Map<string, { title?: string }>();
  for (const page of scanUserPages(pagesDir)) {
    const meta = readMpPage(join(pagesDir, page.rel), `pages/${page.rel}`, pagesDir);
    if (meta?.title) byRoute.set(page.route, { title: meta.title });
  }
  return byRoute;
}

/**
 * 遍历 dist HTML，按路由补 title/description（纯文件操作；patchTitles 取数后调用，导出供测试）。
 * 返回补写页数。description 的去重只看 <head>：正文里出现 name="description"（讲 SEO 的
 * 文档页的代码示例就会）不是已有标签——按整份 HTML 判会把这类页的描述弄丢。
 */
export function patchHtmlFiles(
  distRoot: string,
  template: string,
  byRoute: Map<string, { title?: string; description?: string }>,
): number {
  let patched = 0;
  const files: Array<string> = [];
  walkHtml(distRoot, distRoot, files);
  for (const relative of files) {
    const hit = byRoute.get(routeOf(relative));
    if (!hit?.title) continue; // 无标题的页（如 404）保留主题渲染的站名标题
    const full = join(distRoot, relative);
    let html = readFileSync(full, "utf-8");
    const title = escapeHtml(template.replace("%s", hit.title));
    if (!html.includes("<title>")) continue;
    html = html.replace(/<title>[^<]*<\/title>/, `<title>${title}</title>`);
    const headEnd = html.indexOf("</head>");
    const head = headEnd === -1 ? html : html.slice(0, headEnd);
    if (hit.description && !head.includes('name="description"')) {
      html = html.replace(
        /<\/title>/,
        `</title>\n  <meta name="description" content="${escapeHtml(hit.description)}">`,
      );
    }
    writeFileSync(full, html);
    patched++;
  }
  return patched;
}

/** 爬取完成后调用：遍历 dist HTML，按路由补 title/description。返回补写页数。 */
export async function patchTitles(distRoot: string): Promise<number> {
  // Vite 多环境构建下 closeBundle 每环境触发一次，早次调用时产物未落——静默跳过，
  // 最终一次（爬取完成后）生效
  if (!readdirSyncSafe(distRoot)) return 0;
  const { store, config, theme } = await ensureSynced();
  const template = theme.options.titleTemplate ?? "%s";
  // 集合条目 + 用户页（mpPage.title，I2）合表——用户页只有 title（description 走
  // 集合 data 通道，页面级暂无此键）
  const byRoute = new Map([...titleIndex(config, (name) => store.values(name)), ...userTitleIndex(PAGES_DIR)]);
  return patchHtmlFiles(distRoot, template, byRoute);
}
