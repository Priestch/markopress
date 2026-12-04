// 用户自定义页的非派生路由通道（docs/custom-pages-design.md §4.1/§4.6）。
//
// 组件页是代码不是数据——不进 store、不进 content layer；本模块把它以**薄包装**并入
// 生成树：`pages/about.marko` → `.markopress/routes/_pages/about+page.marko`，包装只
// 显式 import 用户真身（与生成器显式 import 主题组件同一模式），用户文件原地不动：
//   ① 页内相对 import 按真实位置解析（拷贝会断深度、symlink 三重兼容坑）；
//   ② 改页面内容 = 模块图失效，routes 目录零文件事件（死锁面最小）；唯一例外是
//      改 mpPage 导出——dev 批末 generateRoutes 重读源码重写包装，单个 _pages/
//      文件事件，与增/删同类（已验证安全的事件类别）；
//   ③ taglib 按模板真实位置就近发现；包装是 .marko→.marko 闭包，hydrate 语义不变。
// 增/删/改名 = 单个包装文件事件 → markopack watchRoutes 进程内增量 re-walk。
//
// 命名约束（v1，fail fast）：`[`（动态段——SSG 爬虫不覆盖）、`+` 前缀（marko-run
// 保留角色名，组 layout 属 4.4-b 禁区）、`_` 前缀（pathless 语义对用户是惊喜）、
// 文件名含 `.`（marko-run 扁平路由的段分隔符——嵌套请用目录）。
//
// mpPage（页面级声明，单一变量收拢——0.5.0 的离散 mpLayout 导出 2026-12-04 更名
// 并入，无兼容层）：页面文件 `export const mpPage = { layout: true, title: "…" }`
// 控制包装形态与 build 期补写——layout：true = 主题默认外壳（导航/侧边栏/插件槽位，
// 与 _content 同款）；false / 缺省 = 裸页（现状默认）；"./shell.marko" = 自定义壳
// （相对页面文件，插件槽位照接）。title：postbuild <title> 补写（titleTemplate
// 管道，与集合条目同款；dev 期仍显示站名——已知边界）。受限语法（v1）：扁平对象、
// 键走白名单、值只认 true/false/单双引号字符串字面量；未知键、嵌套、变量、模板串
// 一律 fail fast。保留规则：`mp` 开头的导出为引擎保留。gen 期静态读取源码（不执行
// 页面代码）；旧写法 `export const mpLayout = …` 显式报错并给迁移指引（不静默丢壳）。
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { type ThemeRef, slotBodyLines, themeLayoutParts } from "./layout-shape.ts";
import type { I18nSettings } from "./plugins.ts";

/** 已被其它来源占用的路由：route → 来源描述（撞车报错指明双方） */
export type TakenRoutes = Map<string, string>;

export interface UserPage {
  /** 相对 pages/ 的路径（.marko 结尾，/ 分隔） */
  rel: string;
  /** 生成侧文件名（扁平约定，落在 _pages/ 下） */
  file: string;
  /** URL（与集合投影同款 routeFor 语义） */
  route: string;
}

/** 用户页相对路径 → 生成文件名：index → +page.marko；404 → +404.marko（marko-run
 *  NotFound 约定，与集合通道 pageFileFor 的 404 特例同款——用户 404 页同样是
 *  「未知路由渲染 + 404 状态」的兜底语义；其余 a/b → a.b+page.marko。
 *  嵌套 index（guide/index.marko）与集合通道 routeIdFor 同款剥 /index 尾——
 *  落 guide+page.marko 服务 /guide；不剥会落 guide.index+page.marko，marko-run
 *  只按字面段服务 /guide/index（2026-11-11 pdflux /guide 实测踩中）。 */
export function userPageFileFor(rel: string): string {
  const id = rel.replace(/\.marko$/, "");
  if (id === "404") return "+404.marko";
  const routeId = id === "index" ? "" : id.replace(/\/index$/, "");
  return routeId === "" ? "+page.marko" : `${routeId.replaceAll("/", ".")}+page.marko`;
}

/** 递归扫描 pages/，只认 .marko；违禁命名 fail fast（错误信息含改法指引） */
export function scanUserPages(pagesDir: string): Array<UserPage> {
  if (!existsSync(pagesDir)) return [];
  const pages: Array<UserPage> = [];
  const walk = (dir: string, prefix: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        validateSegment(entry.name, rel);
        walk(join(dir, entry.name), rel);
        continue;
      }
      if (!entry.name.endsWith(".marko")) continue; // 辅助文件（.ts 等）经 import 生效，不产路由
      validateSegment(entry.name.replace(/\.marko$/, ""), rel);
      const id = rel.replace(/\.marko$/, "");
      const routeId = id === "index" ? "" : id.replace(/\/index$/, "");
      pages.push({ rel, file: userPageFileFor(rel), route: routeId === "" ? "/" : `/${routeId}` });
    }
  };
  walk(pagesDir, "");
  return pages;
}

function validateSegment(stem: string, rel: string): void {
  if (stem.startsWith("[")) {
    throw new Error(`[markopress] pages/${rel}：动态段 v1 不支持（SSG 爬虫不覆盖带参数路由）——用固定路径`);
  }
  if (stem.startsWith("+")) {
    throw new Error(`[markopress] pages/${rel}：\`+\` 前缀是 marko-run 保留角色名（组 layout 见 custom-pages-design §4.4-b，v1 禁）`);
  }
  if (stem.startsWith("_")) {
    throw new Error(`[markopress] pages/${rel}：\`_\` 前缀是 marko-run pathless group 语义，v1 禁用`);
  }
  if (stem.includes(".")) {
    throw new Error(`[markopress] pages/${rel}：文件名含 \`.\`（marko-run 扁平路由的段分隔符）——嵌套请用目录`);
  }
}

/** 页面级声明 `export const mpPage = { … }` 的受控形状（v1 白名单键，未知键 fail
 *  fast）。与 md 条目的 frontmatter 对称：内容页有 frontmatter，组件页有 mpPage。 */
export interface MpPageMeta {
  /** true = 主题默认外壳；"./shell.marko" = 自定义壳（相对页面文件）；false / 缺省 = 裸页 */
  layout?: boolean | string;
  /** build 后补写的 <title>（patchTitles 管道，titleTemplate 生效；dev 期显示站名） */
  title?: string;
}

/** 页面源码注释剥离（跨行块注释 + 行注释；字符串内容保留——"https://…" 里的 //
 *  不是注释）。仅服务 mpPage 行扫描：模板字符串（反引号）内容**清空**——跨行
 *  字符串里的示例代码字样（文档页放 `export const mpPage = { … }` 示例）不能
 *  误当真配置；配置值只认单双引号字面量，反引号内容本就不需要。换行保形——
 *  块注释折成等行数空行，行锚定不受影响。 */
function stripJsComments(source: string): string {
  const out: Array<string> = [];
  let mode: "code" | "line" | "block" | "'" | '"' | "`" = "code";
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    const n = source[i + 1];
    if (mode === "block") {
      if (c === "*" && n === "/") {
        mode = "code";
        i++;
      } else if (c === "\n") out.push("\n");
      continue;
    }
    if (mode === "line") {
      if (c === "\n") {
        mode = "code";
        out.push("\n");
      }
      continue;
    }
    if (mode === "`") {
      if (c === "\\") {
        i++;
      } else if (c === "`") {
        mode = "code";
      } else if (c === "\n") {
        out.push("\n"); // 行结构保形，内容丢弃
      }
      continue;
    }
    if (mode === "'" || mode === '"') {
      out.push(c); // 单行字符串：内容保留（配置值本体）；合法源码不含跨行
      if (c === "\\") {
        out.push(n ?? "");
        i++;
      } else if (c === mode || c === "\n") {
        mode = "code"; // 引号闭合；跨行是非法源码，保守回 code
      }
      continue;
    }
    if (c === "/" && n === "/") {
      mode = "line";
      i++;
      continue;
    }
    if (c === "/" && n === "*") {
      mode = "block";
      i++;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") {
      mode = c;
      if (c !== "`") out.push(c);
      continue;
    }
    out.push(c);
  }
  return out.join("");
}

/** 自定义壳路径校验（fail fast，报错带 display 名与改法） */
function validateShellPath(path: string, userFile: string, display: string, pagesDir: string): void {
  if (!path.endsWith(".marko")) {
    throw new Error(`[markopress] ${display}: mpPage.layout 路径必须是 .marko 文件——当前："${path}"`);
  }
  const target = resolve(dirname(userFile), path);
  if (!existsSync(target)) {
    throw new Error(
      `[markopress] ${display}: mpPage.layout 指向的文件不存在："${path}"（相对页面文件解析为 ${target}）`,
    );
  }
  // 壳放 pages/ 内会被 scanUserPages 当成页面——多产一条路由还进 sitemap；指到
  // .markopress/components/ 或 pages/ 之外的任意位置
  const relToPages = relative(pagesDir, target);
  if (!relToPages.startsWith("..") && !isAbsolute(relToPages)) {
    throw new Error(
      `[markopress] ${display}: mpPage.layout 指向的 "${path}" 在 pages/ 内——会被当成页面产出多余路由；移到 .markopress/components/ 或 pages/ 之外`,
    );
  }
}

/** 读页面的 `export const mpPage = { … }`（引擎保留名）。gen 期静态读取、不执行
 *  页面代码——受限语法：扁平对象、键走白名单（layout / title）、值只认 true /
 *  false / 单双引号字符串字面量；对象可跨行（花括号配平提取，字符串感知）。嵌套
 *  对象、变量、模板串、重复键、未知键一律 fail fast：与其静默当裸页，不如大声
 *  报错。列 0 锚定（Marko 编译器拒收缩进的顶层 export——实测）；注释掉的配置
 *  （行注释 / 跨行块注释）与模板串里的示例字样不生效。undefined = 未声明。
 *  旧写法 mpLayout 显式报错给迁移指引（0.5.0 → 0.7.0 更名，无兼容层——静默忽略
 *  会让页面悄悄丢壳）。导出供测试。 */
export function readMpPage(
  userFile: string,
  display: string,
  pagesDir: string,
): MpPageMeta | undefined {
  const source = stripJsComments(readFileSync(userFile, "utf-8"));

  // 旧名检测放在最前：让迁移错误优先于任何新写法的解析错误
  for (const raw of source.split("\n")) {
    if (/^export[ \t]+(const|let|var)[ \t]+mpLayout[ \t]*=/.test(raw)) {
      throw new Error(
        `[markopress] ${display}: mpLayout 已更名为 mpPage——改写为 export const mpPage = { layout: true, title: "…" }（layout 键吸收原 true/false/壳路径语义）`,
      );
    }
  }

  const decl = /^export[ \t]+const[ \t]+mpPage[ \t]*=[ \t]*/m.exec(source);
  if (!decl) {
    for (const raw of source.split("\n")) {
      const m = /^export[ \t]+(let|var)[ \t]+mpPage[ \t]*=/.exec(raw);
      if (m) {
        throw new Error(
          `[markopress] ${display}: export ${m[1]} mpPage——配置必须用 const（gen 期静态读取，不接受重新赋值的绑定）`,
        );
      }
    }
    return undefined;
  }

  // 花括号配平提取对象体（stripJsComments 已清注释并清空模板串内容——配平不受
  // 干扰；字符串感知避免串内 {/} 截断）。等号与首个 { 之间只许空白。
  let i = decl.index + decl[0].length;
  let body = "";
  let depth = 0;
  let opened = false;
  let closed = false;
  let quote: '"' | "'" | undefined;
  for (; i < source.length; i++) {
    const c = source[i]!;
    if (quote) {
      body += c;
      if (c === "\\") {
        body += source[++i] ?? "";
      } else if (c === quote) {
        quote = undefined;
      }
      continue;
    }
    if (c === '"' || c === "'") {
      if (!opened) throw new Error(`[markopress] ${display}: export const mpPage 的值必须是对象字面量 { … }`);
      quote = c;
      body += c;
      continue;
    }
    if (c === "{") {
      if (!opened) {
        opened = true;
        continue; // 首个 { 是对象开界，不进 body
      }
      depth++;
      body += c;
      continue;
    }
    if (c === "}") {
      if (depth === 0) {
        closed = true; // 对象闭界
        break;
      }
      depth--;
      body += c;
      continue;
    }
    if (!opened) {
      if (c !== " " && c !== "\t") {
        throw new Error(`[markopress] ${display}: export const mpPage 的值必须是对象字面量 { … }（等号后只认空白 + { 开界）`);
      }
      continue;
    }
    body += c;
  }
  if (!opened || !closed || depth > 0 || quote) {
    throw new Error(`[markopress] ${display}: export const mpPage 对象未闭合——花括号配平提取失败`);
  }

  // K:V 提取 + 残留检查：所有匹配段剥除后只剩空白与逗号，否则即不受支持的语法
  const entries: Array<{ key: string; value: string; raw: string }> = [];
  const entryRe = /([A-Za-z_$][\w$]*)[ \t]*:[ \t]*(true|false|"[^"\n]*"|'[^'\n]*')/g;
  const residue = body.replace(entryRe, (raw, key: string, value: string) => {
    entries.push({ key, value, raw });
    return "";
  });
  if (!/^[\s,]*$/.test(residue)) {
    // residue 常以 " ," 开头——trim 不剥逗号，split 首段会是空串；取首个非空段
    const fragment = (residue.split(/[\n,]/).map((part) => part.trim()).find(Boolean) ?? "").slice(0, 40);
    throw new Error(
      `[markopress] ${display}: export const mpPage 只认扁平对象的字面量键值（true / false / 单双引号字符串；不支持嵌套、变量、模板串）——疑似问题片段：${fragment || "<空>"}`,
    );
  }

  const meta: MpPageMeta = {};
  const seen = new Set<string>();
  for (const { key, value } of entries) {
    if (seen.has(key)) {
      throw new Error(`[markopress] ${display}: export const mpPage 键 "${key}" 重复——每键至多一次`);
    }
    seen.add(key);
    if (key === "layout") {
      if (value === "true") meta.layout = true;
      else if (value === "false") meta.layout = false;
      else {
        const path = value.slice(1, -1);
        validateShellPath(path, userFile, display, pagesDir);
        meta.layout = path;
      }
    } else if (key === "title") {
      meta.title = value.slice(1, -1);
    } else {
      throw new Error(
        `[markopress] ${display}: export const mpPage 不认识的键 "${key}"（v1 白名单：layout / title）`,
      );
    }
  }
  return Object.keys(meta).length ? meta : undefined;
}

/** mpPage opt-in 包装的生成选项（gen-routes 装配侧传入）。genDir = .markopress
 *  生成区根（site.json/i18n.js 所在；包装的 wrapperDir 深度随落点不同——404 在
 *  routes 根、其余在 _pages/——不能从 wrapperDir 反推，显式传） */
export interface UserWrapperOptions {
  theme: ThemeRef;
  /** 插件功能槽位（gen-routes 攒的 pluginSlots） */
  slots: Array<string>;
  genDir: string;
  i18n?: I18nSettings;
}

/** 薄包装源码（三形态）：默认 / 显式 false = 纯透传（routes 目录零事件的原始形态）；
 *  mpPage.layout = true = 主题外壳（layout-shape 唯一事实源，含插件槽位接线）；
 *  字符串 = 用户自定义壳（插件槽位照接——壳声明了 <@search> 才消费，未声明即无害
 *  input）。meta 由 readMpPage 预解析传入（失败批零写入）；title 不进包装——走
 *  patchTitles 的 postbuild 补写。导出供测试。 */
export function userPageWrapperSource(
  userFile: string,
  wrapperDir: string,
  meta: MpPageMeta | undefined,
  options: UserWrapperOptions,
): string {
  const layout = meta?.layout;
  const pageRef = relative(wrapperDir, userFile).replaceAll("\\", "/");
  if (layout === undefined || layout === false) {
    return `import Page from "${pageRef}"\n\n<Page ...input/>\n`;
  }
  if (layout === true) {
    const parts = themeLayoutParts(options.theme, wrapperDir, options.genDir, options.i18n, "body");
    return [
      `import Page from "${pageRef}"`,
      parts.siteImport,
      ...(parts.i18nImport ? [parts.i18nImport] : []),
      parts.layoutImport,
      ``,
      ...parts.prelude,
      parts.open,
      `  <Page ...input/>`,
      ...slotBodyLines(options.slots),
      parts.close,
      ``,
    ].join("\n");
  }
  const shellRef = relative(wrapperDir, resolve(dirname(userFile), layout)).replaceAll("\\", "/");
  return [
    `import Page from "${pageRef}"`,
    `import Layout from "${shellRef}"`,
    ``,
    `<Layout>`,
    `  <Page ...input/>`,
    ...slotBodyLines(options.slots),
    `</Layout>`,
    ``,
  ].join("\n");
}

/** Write only when content differs, so no-op regenerations don't churn the watcher.
 *  （gen-routes.ts 同款私有助手——那边不能导出给本模块：gen-routes import 本模块，反向成环） */
function writeIfChanged(file: string, content: string): boolean {
  if (existsSync(file) && readFileSync(file, "utf-8") === content) return false;
  mkdirSync(join(file, ".."), { recursive: true });
  writeFileSync(file, content);
  return true;
}

export interface MergeResult {
  written: Array<string>;
  removed: Array<string>;
  /** 用户 404 页存在（包装已落 routes 根）——调用方据此把 +404.marko 并入根级
   *  期望集，用户撤走 404 时根级差集清理才能接管（见 gen-routes） */
  hasNotFoundPage: boolean;
  /** 本轮扫描到的用户页全量——gen-routes 攒 routesGenerated 路由表（origin = "user"） */
  pages: Array<UserPage>;
}

/**
 * 全量 merge：扫描 pages/ → mpPage 解析（前置——非法配置批零写入）→ 撞车校验
 * （对 taken）→ write-if-changed 包装 → _pages/ 按用户目录镜像差集清理（用户删源
 * ⇒ 包装失配被清；pages/ 空 ⇒ _pages/ 整目录消失）。
 * 幂等：无变化批次零写入（watcher 零事件）。改页面里的 mpPage = dev 批末
 * generateRoutes 重读源码、包装按需重写（单个 _pages/ 文件事件，与增/删同类）。
 */
export function mergeUserPages(
  pagesDir: string,
  routesDir: string,
  taken: TakenRoutes,
  options: UserWrapperOptions,
): MergeResult {
  const pages = scanUserPages(pagesDir);
  const wrapperDir = join(routesDir, "_pages");
  const written: Array<string> = [];
  const removed: Array<string> = [];

  // mpPage 解析前置（含自定义壳路径校验）：任何 fail fast 发生在写入之前
  const metaOf = new Map<string, MpPageMeta | undefined>();
  for (const page of pages) {
    metaOf.set(page.rel, readMpPage(join(pagesDir, page.rel), `pages/${page.rel}`, pagesDir));
  }

  // 撞车 fail fast（§4.6）：不做优先级遮蔽——隐式遮蔽的站行为不可推理
  for (const page of pages) {
    const owner = taken.get(page.route);
    if (owner) {
      throw new Error(
        `[markopress] 路由撞车：pages/${page.rel} 出的 "${page.route}" 已被 ${owner} 占用——改用户页名或移除对方，二选一`,
      );
    }
    taken.set(page.route, `pages/${page.rel}`);
  }

  // +404 是根特例（marko-run 约定根目录无前缀才有 NotFound 身位）：包装落 routes 根，
  // 不进 _pages/；根级差集清理由调用方把 file 并入 expectedRoot 后统一做
  const notFoundFile = "+404.marko";
  const hasNotFoundPage = pages.some((p) => p.file === notFoundFile);
  const expected = new Set(pages.filter((p) => p.file !== notFoundFile).map((p) => p.file));
  if (pages.length > 0) {
    mkdirSync(wrapperDir, { recursive: true });
    for (const page of pages) {
      const source = join(pagesDir, page.rel);
      const targetDir = page.file === notFoundFile ? routesDir : wrapperDir;
      const wrapper = userPageWrapperSource(source, targetDir, metaOf.get(page.rel), options);
      if (writeIfChanged(join(targetDir, page.file), wrapper)) {
        written.push(page.file === notFoundFile ? page.file : `_pages/${page.file}`);
      }
    }
  }
  // 镜像差集清理：_pages/ 里一切不在当前用户目录投影里的都是失配物（含 pages/ 空时整目录）
  if (existsSync(wrapperDir)) {
    if (pages.length === 0) {
      rmSync(wrapperDir, { recursive: true });
      removed.push("_pages/");
    } else {
      for (const entry of readdirSync(wrapperDir)) {
        if (!expected.has(entry)) {
          rmSync(join(wrapperDir, entry));
          removed.push(`(removed) _pages/${entry}`);
        }
      }
    }
  }
  return { written, removed, hasNotFoundPage, pages };
}
