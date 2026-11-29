// entry → markdown 渲染的单一入口：页面模块（content-modules）与插件 ctx.render（content.ts）
// 共用同一条「有没有东西可渲染」的判定。
//
// 「body 可选」是内容层契约（CONTRACT.md §1：纯数据 entry——REST 元数据集合如分类表）。
// 这条语义此前在两处各写一份：2026-11-13 只修了页面侧（body-less → 空 segments），
// ctx.render 那份还在拒收——带路由的 data-only 集合一条 entry 就让 search 整轮索引失败
// （下游反馈 C1，2026-11-30）。两处改用本模块，语义不再各漂各的。
import {
  MARKDOWN_CONTENT_TYPE,
  type MarkdownRenderer,
  type RenderedMarkdown,
} from "./markdown/index.ts";
import type { DataEntry } from "./content/index.ts";

/**
 * 有 body 但没有对应渲染器的 contentType = 配置错误，fail fast。
 * 无 body（纯数据 entry）不在此列：没有渲染对象，不算错误。
 */
export function assertRenderableBody(
  entry: Pick<DataEntry, "id" | "body" | "contentType">,
): void {
  if (entry.body !== undefined && entry.contentType !== MARKDOWN_CONTENT_TYPE) {
    throw new Error(
      `[markopress] no renderer for contentType ${String(entry.contentType)} ("${entry.id}")`,
    );
  }
}

/**
 * 插件 ctx.render 的实现：共享渲染实例（digest 缓存与页面渲染复用）。
 * 纯数据 entry 返回空 segments/headings——与页面模块对 body-less entry 的产出同形。
 * 每次返回新对象（调用方可随意持有/修改）。
 */
export async function renderEntry(
  entry: DataEntry,
  renderer: MarkdownRenderer,
): Promise<RenderedMarkdown> {
  if (entry.body === undefined) return { segments: [], headings: [] };
  assertRenderableBody(entry);
  return renderer.render({ digest: entry.digest ?? entry.id, body: entry.body });
}
