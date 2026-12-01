# 发布流程（changesets + CI，v0.3.0 起生效）

发布面 = **单包 `markopress`**（packages/engine；主题内置不分发，见 AGENTS-themes.md 的 D5 修订）。
发布由 changesets 驱动（`.github/workflows/release.yml`，markopack 同款流程），**本地永远不跑
`changeset publish`**——npm 凭据只在 CI。

## 形态前提

- workspace 内消费 `src/*.ts`（零构建开发循环）；npm 包经 `publishConfig` 指向 `dist/`
  ——`prepack` 自动 tsc 编译 + 拷贝 `image-module-loader.cjs`
- TS 源码直发 npm 不可行：Node 拒绝对 node_modules 内的 .ts 做类型剥离
  （v24 实测 `ERR_UNSUPPORTED_NODE_MODULES_TYPE_STRIPPING`），发布必须走 dist
- exports 已放行 `./themes/*`、`./tags/*`——Marko 编译器会把 node_modules 内的相对
  import 改写成裸说明符，子路径不通会炸（只在真实安装可观测，workspace 测不出）
- 根私有包名是 `markopress-workspace`（**不得**改回 `markopress`——与发布包同名会让
  changesets 的 `"markopress": minor` 指错目标）

## 版本语义（0.x 阶段）

- 0.x 的 **minor 即破坏性升级窗口**（semver 约定），patch = 纯修复
- 版本号与 `CHANGELOG.md` 由 `changeset version` 维护（Version PR 里自动产出）；
  tag 格式 `markopress@X.Y.Z`（changesets 固定格式；0.2.x 前的 `vX.Y.Z` 手打 tag 保留作历史）
- GitHub Release 不再维护——CHANGELOG.md 即版本日志（双语 Release notes 实践随本次
  迁移废弃，changeset 描述用英文，与提交纪律一致）

## 日常流程

```
user-visible 变更的 PR/commit 附带 .changeset/<slug>.md
  （frontmatter `"markopress": patch|minor` + 一段面向使用者的英文描述）
→ push main：ci.yml 跑 gate（docs-site build + 引擎测试）；
  release.yml 发现 pending changesets → changeset version（bump + CHANGELOG）
  → 开/更新 "chore: release packages" PR（分支 changeset-release/main）
→ 合并该 PR → 下一次 push main 无 pending → publish 路径：
  pnpm run release = pnpm run build && pnpm run test && changeset publish
  （gate 在发布前再跑一遍，红 = 发布中止）→ CI 发包 + 打 tag 推远端
→ 验证：npm view markopress@X.Y.Z version
```

要点：

- **无 changeset 的 user-visible 变更会静默进下一个版本**——没有拦截，靠纪律
- **主题 Layout 契约（mp-layout 的 props / 插件槽位接线）变更 = 下游可见变更**：
  changeset 里单列「Theme layout contract」段（新增/改名/删除的 props 与槽位），
  下游的自定义 theme、`mpLayout` 自定义壳要照着改——不声明的话下游升级后只在
  页面上「少了一块」地静默漂移。实现侧唯一事实源是
  `packages/engine/src/layout-shape.ts`（改它 = 契约变更，见其头注）
- gate 双保险：ci.yml 每次 push/PR 都跑；release script 在 `changeset publish` 前
  重跑一遍（Version PR 合并即发布，最后一道闸在发布路径内）
- release.yml 用 Node 24（trusted publishing 需要 npm ≥ 11.5，node 22 只带 npm 10.x）；
  ci.yml 用 Node 22（与 engines ≥ 22.18 一致）
- Preconditions（不满足则 workflow 在 changesets/action 之前就红）：
  `pnpm install --frozen-lockfile`（pnpm 12）必须过——package.json 变更连同
  pnpm 12 重新生成的 lockfile 一起提交；带 install 脚本的依赖必须在
  `pnpm-workspace.yaml` `allowBuilds` 内

## npm trusted publisher（一次性，已配则跳过）

workflow 走 OIDC trusted publishing（`id-token: write`，无 NPM_TOKEN）。npm 侧配置：
npmjs.com → markopress 包 → Settings → Trusted Publisher，绑定
repository `Priestch/markopress` + workflow `.github/workflows/release.yml` + 环境
`github-actions`。若改用 token 方案：secrets 加 `NPM_TOKEN`，release.yml 的 env 里
补 `NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}`。

## 真装冒烟（包形态/主题/exports 变更时必做）

workspace 绿 ≠ npm 包能用（exports 拦截、node_modules 路径改写都只在真实安装暴露）：

```sh
cd packages/engine && pnpm pack --pack-destination /tmp
mkdir /tmp/smoke && cd /tmp/smoke && npm init -y && npm pkg set type=module
npm i /tmp/markopress-X.Y.Z.tgz zod
# 写最小 .markopress/config.ts（theme: { name: "docs" }，plugins: [search()]）+ content/index.md
npx markopress build    # 产出 dist/server/public
grep -rl "Cannot find module" dist/server/public/static/js    # 必须无输出
```

**「构建成功」不是通过标准**：解析失败的 import 本是构建期错误，但包在 try/catch 里的
动态 `import()` 会被 Rspack 降级成 warning——而 markopack 的 build 输出连 warning 都不
打印。0.2.0/0.3.0 就是这样全绿发出的：`tags/mp-search.marko` 引用了 npm 包里不存在的
`../src/*.ts`，浏览器产物里是一段运行期必抛的桩，线上搜索永远「尚未就绪」。所以冒烟
站点必须挂上 `search()`（否则 `<mp-search>` 不进包），并用上面那条 grep 查产物；
`tags/` 与 `src/` 里的同类写法另有单测拦（`tests/engine-modules.test.ts`——其中 dist
形态的分支只在引擎构建后生效，release 脚本先 build 后 test，发布闸正好覆盖）。

## 历史存档

- v0.1.0 一次性动作（2026-11-20/21）：旧 0.0.x 历史归档为远端 `legacy/v0` 分支；main
  force-push 到重写历史（b6ad795）；旧 tag（markopress-v0.0.x 系列 + v0.0.24）保留作
  0.0.x 考古；MIT LICENSE、双语 README（根 + engine）、AGENTS-themes.md 随 b6ad795 入库
- v0.1.0–v0.2.0 为手动发布时代（手改 version / 手 tag `vX.Y.Z` / 手建双语 GitHub
  Release / 本地 publish），2026-11-29 迁移到 changesets + CI（本次）
