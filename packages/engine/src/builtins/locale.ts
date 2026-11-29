// 多语言站的集合名约定（docs/i18n-design.md §4.1/§4.6）：i18n 集合展开后 config.collections
// 含展开名 docs@zh——默认语言保持原名 docs，其余语言带 "@<code>" 后缀。
//
// 内置三件（rss/search）只用 PluginCtx 暴露的东西（ctx.i18n + 这个约定）识别语言，不 import
// 引擎内部的集合映射——与第三方插件走同一条路：内置件是插件契约的诚实性试纸，它们要是
// 得靠内部接口才写得出来，契约就是漏的。
//
// 注意默认语言没有后缀：带后缀 ⇔ 非默认语言。

export interface LocaleSettingsLike {
  defaultLocale: string;
  locales: Array<{ code: string }>;
}

/** 展开集合名的语言 code：docs@zh → zh；非展开名 / 未声明 i18n = undefined */
export function localeSuffix(name: string, i18n?: LocaleSettingsLike): string | undefined {
  const code = name.slice(name.lastIndexOf("@") + 1);
  return i18n?.locales.some((locale) => locale.code === code) ? code : undefined;
}

/** 展开集合名的基名（用户声明的集合名）：docs@zh → docs；其余原样。按集合名筛选的选项
 *  （search 的 collections）按它命中——用户写 "docs" 即含全部语言 */
export function baseNameOf(name: string, i18n?: LocaleSettingsLike): string {
  const code = localeSuffix(name, i18n);
  return code === undefined ? name : name.slice(0, -(code.length + 1));
}
