// 主题 Layout 调用形状——唯一事实源（F1 修复时收敛：此前 layoutTemplate 与
// notFoundTemplate 已是两份手写，mpPage opt-in 的用户页包装是第三个消费点）。
// 三处消费：gen-routes.ts 的 layoutTemplate（_content/+layout.marko，content 属性
// 传法）/ notFoundTemplate（根 +404.marko，Page 作 body）/ user-pages.ts 的
// mpPage 包装（Page 作 body）；tests 的「三处一致」断言兜底——契约变更只改
// 这里，不允许三份各自漂移。
//
// 契约本体见 AGENTS-themes.md（site/nav/head/tree/style + i18n 扩展 lang/home/
// languages）。**改本文件的 props/槽位 = 面向下游的契约变更**：changeset 必须单列
// 「主题 Layout 契约」清单、发布公告照抄（docs/release.md 的公告纪律）——下游的
// 自定义 theme / mpPage 自定义壳要照着改。
import { join, relative } from "node:path";
import type { I18nSettings } from "./plugins.ts";

/** 主题定位（与 gen-routes 的 theme 装配同形状：主题包根 + tags 子目录） */
export interface ThemeRef {
  dir: string;
  tagsDir: string;
}

export interface ThemeLayoutParts {
  /** site.json 模块 import（相对 fromDir；站点数据走模块 import 非 routes 文件事件——死锁纪律） */
  siteImport: string;
  /** i18n 助手 import（仅 i18n 站点） */
  i18nImport?: string;
  /** 主题 Layout 显式 import（多主题共存消歧；插件功能槽位仍走 taglib 发现） */
  layoutImport: string;
  /** 渲染期语言推导 <const/locale=…>（仅 i18n；决策 G——布局文件保持静态） */
  prelude: Array<string>;
  /** <Layout …> 开标签。contentRef="attr" 含 content=input.content（组 layout 转发
   *  marko-run 的 input.content）；"body" 由调用方把页面放 body 子节点（@marko/compiler
   *  ≥5.43 拒绝 <@content> 属性标签，body 才是唯一写法——见 notFoundTemplate） */
  open: string;
  close: string;
}

export function themeLayoutParts(
  theme: ThemeRef,
  fromDir: string,
  genDir: string,
  i18n: I18nSettings | undefined,
  contentRef: "attr" | "body",
): ThemeLayoutParts {
  const ref = (target: string): string => relative(fromDir, target).replaceAll("\\", "/");
  const base = ref(join(theme.dir, theme.tagsDir));
  const layoutImport = `import Layout from "${base}/mp-layout.marko"`;
  if (!i18n) {
    return {
      siteImport: `import site from "${ref(join(genDir, "site.json"))}"`,
      layoutImport,
      prelude: [],
      // 单语言站的 <html lang>（config.lang）：site.json 仅在配置了 lang 时带 lang 键，
      // 这里静态地透传（三个消费点——组 layout / 404 / mpPage 用户页包装——一并覆盖）。
      // home = site.base（子路径部署时顶栏 logo 链接指挂载根；无 base 键回退 "/"，
      // 与主题的 input.home ?? "/" 兜底同值——主题契约不变）
      open: `<Layout site=site.site nav=site.nav head=site.head tree=site.tree style=site.style lang=site.lang home=(site.base || "/")${
        contentRef === "attr" ? " content=input.content" : ""
      }>`,
      close: `</Layout>`,
    };
  }
  return {
    siteImport: `import site from "${ref(join(genDir, "site.json"))}"`,
    i18nImport: `import { localeOf, switchTargets } from "${ref(join(genDir, "i18n.js"))}"`,
    layoutImport,
    prelude: [`<const/locale=(localeOf($global.url.pathname))>`],
    open: `<Layout site=site.locales[locale].site nav=site.nav head=site.head tree=site.locales[locale].tree style=site.style lang=locale home=site.locales[locale].root languages=switchTargets($global.url.pathname)${
      contentRef === "attr" ? " content=input.content" : ""
    }>`,
    close: `</Layout>`,
  };
}

/** 插件功能槽位接线：插件声明 slots: ["mp-search"] ⇒ <@search><mp-search/></@search>。
 *  mp-layout / mp-page 是主题自身组件不是插件槽位，剔除。必须由生成器 gating——
 *  Marko 对未知 tag 硬错误，且 taglib 依赖探测从模板就近 package.json 出发，主题包
 *  内看不到 app 依赖里的插件 taglib；生成物在 .markopress/ 下、就近 root = app 根
 *  ⇒ 探测命中（gen-routes.ts 同注）。 */
export function slotBodyLines(slots: Array<string>): Array<string> {
  return slots
    .filter((slot) => slot !== "mp-layout" && slot !== "mp-page")
    .flatMap((slot) => [
      `  <@${slot.replace(/^mp-/, "")}>`,
      `    <${slot}/>`,
      `  </@${slot.replace(/^mp-/, "")}>`,
    ]);
}
