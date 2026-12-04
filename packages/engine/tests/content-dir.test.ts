// contentDir 装配（D4 pages 模式的零配置路径；plugins.ts contentDir 注释 = 语义契约）。
// synthesizeContentDir 是纯函数（config 进 config 出）——行为矩阵四格 + 两条 fail fast。
// 集成面（i18n 展开 / store / 路由）吃的都是合成后的普通集合，无特判可测——
// 端到端由 dogfood 的 MP_CONTENT_CONFIG 烟测覆盖（.markopress/zero.config.ts 形态）。
import { describe, expect, it } from "vitest";
import { synthesizeContentDir, SYNTHESIZED_COLLECTION } from "../src/content.ts";
import { glob, globOptions } from "../src/content/loaders/glob.ts";
import type { Loader } from "../src/content/types.ts";
import { defineCollection } from "../src/content/index.ts";
import type { MarkoPressConfig } from "../src/plugins.ts";

const loaderOf = (out: MarkoPressConfig): Loader =>
  (out.collections as Record<string, { loader: Loader }>)[SYNTHESIZED_COLLECTION]!.loader;

describe("synthesizeContentDir（contentDir → 合成 content 集合，决策 B）", () => {
  it("零配置：collections 未声明 ⇒ 合成 content 集合（glob base = ./content，无 schema）", () => {
    const out = synthesizeContentDir({} as MarkoPressConfig);
    expect(Object.keys(out.collections!)).toEqual([SYNTHESIZED_COLLECTION]);
    expect(globOptions(loaderOf(out))?.pattern).toBe("**/*.md");
    expect(globOptions(loaderOf(out))?.base).toBe("./content");
  });

  it("contentDir 显式 + collections 未声明 ⇒ 合成用指定目录", () => {
    const out = synthesizeContentDir({ contentDir: "./posts" } as MarkoPressConfig);
    expect(globOptions(loaderOf(out))?.base).toBe("./posts");
  });

  it("collections 已声明 + contentDir 未声明 ⇒ 原样返回（现有站行为不变）", () => {
    const declared = {
      docs: defineCollection({ loader: glob({ pattern: "**/*.md", base: "./content" }) }),
    };
    const out = synthesizeContentDir({ collections: declared } as MarkoPressConfig);
    expect(out.collections).toBe(declared); // 引用不变——零处理
  });

  it("collections: {} = 显式零集合 ⇒ 不合成（用户页-only 站点）", () => {
    const out = synthesizeContentDir({ collections: {} } as MarkoPressConfig);
    expect(out.collections).toEqual({});
  });

  it("决策 B 共存：contentDir + 数据集合（strapi 形状）⇒ 两者都在", () => {
    const declared = {
      changelog: defineCollection({ loader: glob({ pattern: "**/*.md", base: "./data" }) }),
    };
    const out = synthesizeContentDir({ contentDir: "./content", collections: declared } as MarkoPressConfig);
    expect(Object.keys(out.collections!).sort()).toEqual(["changelog", SYNTHESIZED_COLLECTION]);
    expect(out.collections!.changelog).toBe(declared.changelog);
  });

  it("合成名冲突：手写 collections.content + contentDir ⇒ fail fast 指路（毕业路径）", () => {
    const declared = {
      content: defineCollection({ loader: glob({ pattern: "**/*.md", base: "./content" }) }),
    };
    expect(() =>
      synthesizeContentDir({ contentDir: "./content", collections: declared } as MarkoPressConfig),
    ).toThrow(/保留集合名 "content"/);
  });

  it("contentDir 非法值（空串 / 空白）⇒ fail fast", () => {
    expect(() => synthesizeContentDir({ contentDir: "" } as MarkoPressConfig)).toThrow(/非空目录路径/);
    expect(() => synthesizeContentDir({ contentDir: "   " } as MarkoPressConfig)).toThrow(/非空目录路径/);
  });
});
