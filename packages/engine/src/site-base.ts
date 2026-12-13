// 站点 base（子路径部署）的渲染期读取通道——与 images-settings.json 同款机制：
// setup 期（content.ts）从 config.base 归一化落盘 `.markopress/site-settings.json`，
// 消费方（images.ts / markdown 管线 / rspack-preview）渲染期 mtime 缓存读取。
//
// 为什么走文件而不是 import content.ts：叶子层模块（images.ts）在 server bundle
// 内运行，import 装配层会把整个内容层拖进 bundle（ensureSynced 单例）——设置经
// JSON 传递是既有约定（images-settings.json 的注释同此理）。config 变更 →
// resetSynced → setup 重写 → 下一次渲染自动生效。
//
// 为什么不 import paths.ts 的 ROOT：那是模块加载期定格的常量，而本模块会被
// markdown/render.ts 静态引用——先于「设 MARKOPRESS_ROOT 再动态 import images.ts」
// 的消费方加载（tests/images.test.ts 的隔离契约），静态边会把 ROOT 钉在错误的
// cwd 上。这里每次调用现读 env，与 paths.ts 同式求值（2026-12-13 实测踩中）。
import { readFileSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { prependBase } from "@markopack/core/utils/base";

function siteSettingsFile(): string {
  return join(resolve(process.env.MARKOPRESS_ROOT ?? process.cwd()), ".markopress", "site-settings.json");
}

let settingsCache: { mtimeMs: number; base: string } | undefined;

/** 归一化后的站点 base（"/docs/" 形态；未配置 = "/"）。异常形态兜底 "/" */
export function loadBase(): string {
  try {
    const file = siteSettingsFile();
    const stat = statSync(file);
    if (!settingsCache || settingsCache.mtimeMs !== stat.mtimeMs) {
      settingsCache = {
        mtimeMs: stat.mtimeMs,
        base: (JSON.parse(readFileSync(file, "utf-8")) as { base?: string }).base ?? "/",
      };
    }
    return settingsCache.base;
  } catch {
    return "/";
  }
}

/** 测试钩子：清进程级缓存（跨用例状态隔离，与 images.ts __testResetCaches 同款） */
export function __testResetBaseCache(): void {
  settingsCache = undefined;
}

/**
 * 渲染期 URL 前缀（唯一出口）：站点根路径（"/foo"）→ base + 原路径；其余形态
 * （外部 URL / 协议相对 / 锚点 / 相对路径）原样返回。query/fragment 保留在尾部
 * （"/a?x=1#s" → "/docs/a?x=1#s"）。base = "/" 时零改写（无 base 站点逐字节不变）。
 */
export function withBase(url: string): string {
  const base = loadBase();
  if (base === "/") return url;
  if (typeof url !== "string" || !url.startsWith("/")) return url;
  if (url.startsWith("//")) return url; // 协议相对（外部）
  const cut = url.search(/[?#]/);
  const path = cut < 0 ? url : url.slice(0, cut);
  const suffix = cut < 0 ? "" : url.slice(cut);
  return prependBase(path, base) + suffix;
}
