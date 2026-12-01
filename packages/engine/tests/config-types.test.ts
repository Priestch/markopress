// 配置类型的契约测试（类型层的事实，运行时断言不了）：用 TypeScript 编译器 API 在进程内
// 对「虚拟 consumer 文件 + 本包源码」做一次类型检查，只看虚拟文件里的错误。
// 守的是文档快速上手的形状：零配置路径不该被迫写 plugins: []（曾经类型必填、运行时宽容，
// 照文档抄的配置过不了 tsc——2026-11-30 审查发现）。
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import ts from "typescript";

const VIRTUAL = fileURLToPath(new URL("../src/__config_contract__.ts", import.meta.url));

/** 只返回虚拟 consumer 文件里的错误（依赖源码自身的诊断不在本测试的关心面） */
function errorsIn(source: string): Array<string> {
  const options: ts.CompilerOptions = {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.NodeNext,
    moduleResolution: ts.ModuleResolutionKind.NodeNext,
    allowImportingTsExtensions: true,
    skipLibCheck: true,
    types: [],
  };
  const host = ts.createCompilerHost(options);
  const { readFile, fileExists, getSourceFile } = host;
  host.readFile = (file) => (file === VIRTUAL ? source : readFile(file));
  host.fileExists = (file) => file === VIRTUAL || fileExists(file);
  host.getSourceFile = (file, ...rest) =>
    file === VIRTUAL
      ? ts.createSourceFile(file, source, ts.ScriptTarget.ES2023, true)
      : getSourceFile(file, ...rest);
  const program = ts.createProgram([VIRTUAL], options, host);
  return ts
    .getPreEmitDiagnostics(program)
    .filter((d) => d.file?.fileName === VIRTUAL && d.category === ts.DiagnosticCategory.Error)
    .map((d) => ts.flattenDiagnosticMessageText(d.messageText, "\n"));
}

const consumer = (body: string) =>
  [`import type { MarkoPressConfig } from "./plugins.ts";`, body, `export {};`].join("\n");

it("零配置：只有 collections 的 config 合法（plugins / theme / markdown / lang 都可省略）", () => {
  expect(errorsIn(consumer(`const config: MarkoPressConfig = { collections: {} };`))).toEqual([]);
});

it("lang 是可选字符串：写错类型要报错（可选 ≠ 不检查）", () => {
  const errors = errorsIn(consumer(`const config: MarkoPressConfig = { collections: {}, lang: 42 };`));
  expect(errors).toEqual([expect.stringContaining("Type 'number' is not assignable to type 'string'")]);
});
