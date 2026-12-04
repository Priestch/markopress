# markopress（引擎）— Agent 指南

> 引擎 = CLI + 装配层 + 路由生成 + 双后端集成 + 资产管线 + 内置件。子树细则：
> 进 `src/content/` 前先读 **AGENTS-content.md**，进 `src/markdown/` 前先读
> **AGENTS-markdown.md**；资产管线设计定稿在 `docs/images-v2-design.md`
> （叶子层纪律 / SSRF 授权面 / 缓存语义都在那，不在此重复）。

## 职责地图（root 只做编排）

- `src/content.ts`：ensureSynced 单例（装载 store/meta → sync → typegen → 插件注册/通知）
- `src/entry-render.ts`：entry → md 渲染的单一入口（页面模块与插件 ctx.render 共用——
  无 body = 空 segments/headings，有 body 无渲染器 = fail fast；两处不得各写一份判断）
- `src/plugins.ts`：MarkoPressConfig 类型 + 插件机制（setData / staticData / routes / routesGenerated / slots / contentSynced / pageData / transformBody）
- `src/i18n.ts`：i18n 装配层（集合展开 / 配对表 / 静态助手 `i18n.js` 的源码）——内容层不认
  i18n，展开只是换 base/pattern 重建 glob loader；设计与实现记录 `docs/i18n-design.md`
- `src/gen-routes.ts` + `user-pages.ts`：三源路由表（store 投影 + app 根 pages/ 用户页 + 插件 handler；三源 URL 撞车 gen 期 fail fast）+ sidebar 派生（并入 site.json；i18n 下按语言分树）+ 定稿后 routesGenerated 通知插件（收集型消费——sitemap 的 URL 集；不自行推导，E1 教训）。用户页包装三形态：默认裸 / `mpPage = { layout: true }`（主题外壳）/ `{ layout: "./shell.marko" }`（自定义壳）——gen 期静态读源码（`readMpPage`，注释/模板串感知，受限扁平对象 + 白名单键，非法写法与旧 mpLayout 写法都 fail fast；`mp` 开头导出为引擎保留）。`mpPage.title` 走 patchTitles 的 postbuild 补写（I2 标题通道，`userTitleIndex`）
- `src/layout-shape.ts`：主题 Layout 调用形状唯一事实源（props + 插件槽位接线），三处消费（`_content/+layout.marko` / 根 `+404.marko` / mpPage 用户页包装），tests 断言三处一致；**改它 = 面向下游的契约变更**（changeset 单列「Theme layout contract」，见 release.md）
- `src/markopress-plugin.ts`（Vite）/ `src/rspack-*.ts`（Rspack 双胞胎）：虚拟模块解析 + watcher 失效 + build（两路共用 `src/watch-dirs.ts` 的嵌套去重）
- `src/content-modules.ts`：虚拟模块源码唯一来源（两后端共用，别在一侧另写）
- `src/ssg.ts`：config.ssg.urls → adapter-static Options.urls（参数路由枚举）
- `src/images.ts` / `image-modules.ts` / `images-owners.ts`（+ `image-module-loader.cjs`）：资产管线 v2 的
  三个切面（运行期解析与变体——server bundle 可 import 的叶子层 / 编译期字面量通道 `virtual:mp/image/…` /
  资产 → 归属 entry 的失效映射——只许装配层 import，见文件头注的 bundle 隔离理由）
- `src/builtins/`：rss / sitemap（+ 伴生 `/robots.txt` handler）/ search（与第三方插件同形；`locale.ts`
  = 认多语言展开集合名的约定——只用 PluginCtx.i18n，不碰引擎内部映射）
- `tags/`：`<mp-image>` 两条路——服务端数据驱动（server import + await）与
  编译期字面量 transform（tag transform → `virtual:mp/image/…`，详见 images 设计文档）；
  `<mp-search>` 的输入法纪律：**键盘 handler 第一行必须是
  `if (event.isComposing || event.keyCode === 229) return;`**（Safari 全程派发真实 key，
  且提交候选词那次 Enter 的 keydown 在 compositionend 之后——isComposing 已是 false，
  只剩 keyCode 可辨；不加则「回车提交候选词 = 直接跳第一条」），新增键盘处理照抄
- **tags/ 原样进 npm 包、不经 tsc**：运行期 import 不得写 `../src/*.ts`——workspace 能解析，
  npm 包里 src/ 不存在；解析失败本是构建错误，但 try/catch 里的动态 import 会被 Rspack
  降级成 warning（构建照过），运行期才抛 MODULE_NOT_FOUND（0.2.0/0.3.0 的 `<mp-search>`
  即此）。引用引擎模块一律走 `virtual:mp/engine/<rel>`（`src/paths.ts` 的 `engineFile`
  按运行形态补 .ts/.js，两个后端各接一处）；`src/` 里 `new URL("./x.ts", import.meta.url)`
  这类字符串路径 tsc 同样不改写，也用 `engineFile`。回归测试 `tests/engine-modules.test.ts`
  （模拟「只有 tags/、没有 src/」的安装布局并断言构建零 warning；dist 形态的分支在引擎
  构建后生效——release 脚本先 build 后 test，正好覆盖）
- 插件给 UI tag 的首帧数据走 `staticData`（装配期落盘，编译前必存在 ⇒ tag 可静态 import）；
  `setData` 的产物依赖内容，dev 下走后台链，**只能动态 import**（`docs/plugin-design.md` §3）

## mp-* 命名空间治理（装配期 validateNamespace，fail fast）

① 主题组件**显式 import**（生成器经 resolveTheme 包路径写 import）——taglib 是
全局发现、探测从模板**就近 package.json** 出发，多主题共存时撞名（theme-blog
曾顶包 theme-docs）；② 插件槽位必须 mp-* 且唯一；③ 插件槽位不得与 ACTIVE
主题 tag 同名；④ 用户组件目录（.markopress/components）禁 mp-* 前缀（撞插件
tag + 遮蔽管线 `<mp-image>`）。同款机制推论：**只有生成物能解析插件包
taglib**——插件 UI 槽位接线（如 `<@search><mp-search/></@search>`）因此生成在
`routes/_content/+layout.marko`，位置归主题（`<if=input.search>`），实现归插件。

## 生成器纪律（改 gen-routes / 包装模板前必读）

- `_content/+layout.marko` 必须**静态**：站点数据走 `site.json` 模块 import，
  运行期绝不改布局文件（「新增 page + 改 layout 同一 watcher 批次」触发
  marko-run 0.11.13 dev server 竞态死锁，`docs/spike-notes.md`）
- 根目录不放 layout（root layout 包住一切，用户页默认裸就无处安放）；主题外壳
  只住 `_content/`，+404 在包装内显式包主题 Layout（marko-run 约定：根目录 +
  无路径前缀 + `+404` 后缀 = NotFound 页，加前缀会被当路径段失去特殊身份）
- 用户页包装只显式 import app 根 pages/ 真身（.marko→.marko 闭包，水合语义
  不变）；默认无外壳，要外壳 = 页内显式 import 主题 Layout（opt-in）；违禁
  命名：`[` 动态段 / `+` 角色 / `_` pathless / 文件名点号——gen 期 fail fast
- 写文件前比对内容（write-if-changed），避免无效 watcher 抖动
- `$!{html}` 等插值不得出现在模板根级的裸行（concise mode 解析成 custom tag），
  必须包在显式开闭标签内
- **简洁模式里含 `>` 的表达式必须加括号**：`<if=a && b > 1>` 的 ` > ` 被当成标签结束，
  编译失败（2026-11-29 切换器实测：错误在主题文件里 ⇒ 所有站点构建失败，而单测全绿）
  ——写 `<if=(…)>`；**生成模板 / 主题模板的改动必须跑一次真实 build** 才算验证
- **侧边栏结构按 store id、链接按 route**：`route.prefix` 与 i18n 语言前缀只改链接，
  不加分组层级（喂 route id 会让带前缀的集合多出一层，分语言的侧边栏就不同形）；
  一个目录的 `index` 槽位按集合先到先得
- i18n 站点的布局仍然静态：语言渲染期从 `$global.url.pathname` 推导
  （`<const/locale=(localeOf(…))>`），site.json 按语言各有一棵 tree/flat，页面包装的
  prev-next 传本语言的 flat——未声明 i18n 的生成物逐字节不变（有比对，别破）
- per-page `<title>` = postbuild HTML 补写（`src/patch-titles.ts`；marko-run 无
  head 通道）：rspack 在 rspack-build.ts 收尾，vite 走 build:vite 串联脚本
  （adapter 爬取晚于一切 Vite 钩子）；dev 期显示站名 = 已知边界

## 双路并行纪律（同树双命令，不用 git 分支）

新功能落共享层（content/store/gen-routes/content-modules/images）；打包器特定
代码只允许出现在虚拟模块解析与 watcher 层（Vite = markopress-plugin.ts，
Rspack = rspack-*.ts）。

**失效不变量**（死锁纪律的落地点，细节与历史坑见 `docs/spike-notes.md`）：
md 编辑 → O(1) `syncer.syncFile`（fileToId 映射定位）→ 只失效该 entry 虚拟模块
→ full-reload，**routes 目录零写入**；slug 增/删才产生单个 `+page.marko` 事件
（「再生成 × re-walk」是核心机制）；config 变更 → resetSynced 全量重建；插件
`contentSynced(changed)` 批末后台入队（进程级单飞链），plugin-data 落盘走模块
图/原生 watcher 失效，同样不碰 routes 目录；每个数据模块首行带 owner 标记，
`generateRoutes` 末尾按存活插件列表差集清理（删插件不残留，G1）；watcher 监听 loader 声明的 `watchDirs`
里**最外层**的目录（嵌套的 base——i18n 展开的 `content/` 与 `content/zh/`——只盯外层，
`src/watch-dirs.ts`；事件照旧交给全部 loader，由各自 `handleFileChange` 认领）。
