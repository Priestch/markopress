# 发布流程（v0.1.0 起生效）

发布面 = **单包 `markopress`**（packages/engine；主题内置不分发，见 AGENTS-themes.md 的 D5 修订）。

## 形态前提

- workspace 内消费 `src/*.ts`（零构建开发循环）；npm 包经 `publishConfig` 指向 `dist/`
  ——`prepack` 自动 tsc 编译 + 拷贝 `image-module-loader.cjs`，**发版前无需手动构建**
- TS 源码直发 npm 不可行：Node 拒绝对 node_modules 内的 .ts 做类型剥离
  （v24 实测 `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`），发布必须走 dist
- exports 已放行 `./themes/*`、`./tags/*`——Marko 编译器会把 node_modules 内的相对
  import 改写成裸说明符，子路径不通会炸（只在真实安装可观测，workspace 测不出）

## 版本语义（0.x 阶段）

- 0.x 的 **minor 即破坏性升级窗口**（semver 约定），patch = 纯修复
- 版本号只改 `packages/engine/package.json` 的 `version`（root 与 site 是 private）
- 无 CHANGELOG 文件——GitHub Release notes 即版本日志

## 常规发版步骤（每个版本）

```sh
# ① gate：全绿才继续（改了主题/管线/包形态时，加做真装冒烟，见下）
pnpm build && pnpm --filter markopress test

# ② bump packages/engine/package.json 的 version，然后
git commit -am "chore(release): markopress@X.Y.Z"

# ③ tag + push
git tag vX.Y.Z && git push origin main --tags

# ④ GitHub Release（双语 notes 模板见下；无 gh CLI 就网页创建，选已推的 tag）

# ⑤ 发包（prepack 自动构建 dist）
pnpm --filter markopress publish

# ⑥ 验证上架
npm view markopress@X.Y.Z version
```

## 真装冒烟（包形态/主题/exports 变更时必做）

workspace 绿 ≠ npm 包能用（exports 拦截、node_modules 路径改写都只在真实安装暴露）：

```sh
cd packages/engine && pnpm pack --pack-destination /tmp
mkdir /tmp/smoke && cd /tmp/smoke && npm init -y && npm pkg set type=module
npm i /tmp/markopress-X.Y.Z.tgz zod
# 写最小 .markopress/config.ts（theme: { name: "docs" }）+ content/index.md
npx markopress build   # 产出 dist/server/public 即通过
```

v0.1.0 的既定验收链：`pnpm build` + 186 测试 + preview + blog 路径 + 真装冒烟
（build + dev 200 + options.css link 进 SSR html）。

## Release notes 模板（双语，沿用 v0.1.0 形态）

```
**EN** — <一句话版本主题>。

- <特性/修复 bullet（面向使用者，不含内部重构细节）>
- Requires Node ≥ 22.18

**BREAKING vs X.Y.Z** — <破坏面一句话>（仅破坏版写）

**中文** — <同上中文>。
```

## v0.1.0 一次性动作存档（2026-11-20/21）

- 旧 0.0.x 历史归档为远端 `legacy/v0` 分支；main force-push 到重写历史（b6ad795）
- 旧 tag（markopress-v0.0.x 系列 + v0.0.24）保留作 0.0.x 考古
- MIT LICENSE、双语 README（根 + engine）、AGENTS-themes.md 契约文档随 b6ad795 入库
- npm 上 `markopress` 已有本人 0.0.x，0.1.0 为合法跨越（breaking）
