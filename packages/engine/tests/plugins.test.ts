// runContentSynced 的失败语义（plugin-design §4；下游反馈 D1，2026-11-30）：
//   build（MARKOPRESS_PHASE=build）= 硬失败——首个出错的插件让整轮 reject，
//     报错带插件名、原始错误挂 cause，后续插件不再执行；
//   dev / 未设 MARKOPRESS_PHASE（dev 启动全量轮在置 phase 之前跑）= 日志降级——
//     该插件跳过、后续插件照跑；
//   串行链（enqueueContentSynced）在 build 拒绝后必须存活——下一轮照常执行。
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  enqueueContentSynced,
  runContentSynced,
  runRoutesGenerated,
  type MarkoPressPlugin,
  type PluginCtx,
} from "../src/plugins.ts";

const setPhase = (value: string | undefined) => {
  if (value === undefined) delete process.env.MARKOPRESS_PHASE;
  else process.env.MARKOPRESS_PHASE = value;
};

afterEach(() => delete process.env.MARKOPRESS_PHASE);

const ctx = {} as PluginCtx;
/** 按执行序记录名字的插件组：ok → boom（抛错）→ after */
function trio(ran: string[]): Array<MarkoPressPlugin> {
  return [
    { name: "ok", async contentSynced() { ran.push("ok"); } },
    { name: "boom", async contentSynced() { ran.push("boom"); throw new Error("upstream 503"); } },
    { name: "after", async contentSynced() { ran.push("after"); } },
  ];
}

describe("runContentSynced 失败语义", () => {
  it("build：首个出错的插件让整轮 reject，报错带插件名，后续插件不跑", async () => {
    setPhase("build");
    const ran: string[] = [];
    await expect(runContentSynced(trio(ran), ctx, undefined)).rejects.toThrow(
      'plugin "boom" contentSynced failed — build aborted: upstream 503',
    );
    expect(ran).toEqual(["ok", "boom"]);
  });

  it("build：原始错误挂 cause（定位到插件自己的栈）", async () => {
    setPhase("build");
    const error = new Error("upstream 503");
    const caught = await runContentSynced(
      [{ name: "boom", async contentSynced() { throw error; } }],
      ctx,
      undefined,
    ).then(
      () => undefined,
      (e: Error & { cause?: unknown }) => e,
    );
    expect(caught?.message).toContain('plugin "boom"');
    expect(caught?.cause).toBe(error);
  });

  it("dev：日志降级——带插件名打一行日志，该插件跳过，后续插件照跑", async () => {
    setPhase("dev");
    const errors: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((m) => errors.push(String(m)));
    try {
      const ran: string[] = [];
      await runContentSynced(trio(ran), ctx, undefined);
      expect(ran).toEqual(["ok", "boom", "after"]);
      expect(errors).toEqual(['[markopress] plugin "boom" contentSynced failed: upstream 503']);
    } finally {
      spy.mockRestore();
    }
  });

  it("未设 MARKOPRESS_PHASE（dev 启动全量轮）= dev 语义", async () => {
    setPhase(undefined);
    const errors: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((m) => errors.push(String(m)));
    try {
      const ran: string[] = [];
      await expect(runContentSynced(trio(ran), ctx, undefined)).resolves.toBeUndefined();
      expect(ran).toEqual(["ok", "boom", "after"]);
      expect(errors).toHaveLength(1);
    } finally {
      spy.mockRestore();
    }
  });
});

describe("enqueueContentSynced 串行链", () => {
  it("build 拒绝不断链：下一轮照常执行", async () => {
    setPhase("build");
    await expect(
      enqueueContentSynced(
        [{ name: "boom", async contentSynced() { throw new Error("upstream 503"); } }],
        ctx,
        undefined,
      ),
    ).rejects.toThrow('plugin "boom"');
    const ran: string[] = [];
    await enqueueContentSynced(
      [{ name: "next", async contentSynced() { ran.push("next"); } }],
      ctx,
      { changed: [], removed: [] },
    );
    expect(ran).toEqual(["next"]);
  });
});

describe("runRoutesGenerated 失败语义（与 contentSynced 同款分流）", () => {
  it("build：报错带插件名与钩子名、cause 挂原始错误，后续插件不跑", async () => {
    setPhase("build");
    const error = new Error("boom");
    const ran: string[] = [];
    const caught = await runRoutesGenerated(
      [
        { name: "gen", async routesGenerated() { ran.push("gen"); throw error; } },
        { name: "after", async routesGenerated() { ran.push("after"); } },
      ],
      ctx,
      [],
    ).then(
      () => undefined,
      (e: Error & { cause?: unknown }) => e,
    );
    expect(caught?.message).toBe(
      '[markopress] plugin "gen" routesGenerated failed — build aborted: boom',
    );
    expect(caught?.cause).toBe(error);
    expect(ran).toEqual(["gen"]);
  });

  it("dev：日志降级——带插件名打一行日志，后续插件照跑", async () => {
    setPhase("dev");
    const errors: string[] = [];
    const spy = vi.spyOn(console, "error").mockImplementation((m) => errors.push(String(m)));
    try {
      const ran: string[] = [];
      await runRoutesGenerated(
        [
          { name: "gen", async routesGenerated() { ran.push("gen"); throw new Error("boom"); } },
          { name: "after", async routesGenerated() { ran.push("after"); } },
        ],
        ctx,
        [],
      );
      expect(ran).toEqual(["gen", "after"]);
      expect(errors).toEqual(['[markopress] plugin "gen" routesGenerated failed: boom']);
    } finally {
      spy.mockRestore();
    }
  });
});
