# robots.txt 生成 —— sitemap 插件伴生产出

状态：**已实施**（2026-11-29 提案并同日落地；起自 priestch.com 的 0.2 迁移实测——
`/robots.txt` 404 是 0.0.x→0.2 的在案回归；本文即站点侧反馈的沉淀）。范围：sitemap
插件加伴生路由，**零新配置面**。

## 1. 现状与回归

- 0.0.x：seo 插件（opt-in `seo.robots`）在 postBuild 直写 robots.txt，配置面
  userAgent/allow/disallow 数组（`packages/markopress/src/plugins/seo/robots.ts`，
  commit 83e8fa8 加入，9536725 架构重置中随包消失）。
- 0.2：插件契约收敛为「路由 + handler + 数据模块」（docs/plugin-design.md），seo
  拆成 sitemap 插件，postBuild 文件写通道随重构消失，robots.txt 产出**静默丢失**。
  实证：priestch.com/robots.txt 404；sitemap.xml 走 `sitemap({ site })` 正常。
- 站点侧 workaround：`public/robots.txt` 静态文件（dev sirv + build copy 两条路都
  通）。脏点：`Sitemap:` 行的 URL 与 `sitemap({ site })` 重复配置，site 变更时漂移。

## 2. 方案：sitemap 插件伴生 `/robots.txt` 路由

归属判定：robots.txt 的**唯一动态字节就是 Sitemap 指针**，而 site 已是 sitemap
插件选项——产出跟着数据走。独立 `robots()` 插件意味着 site 传两遍 + plugins 数组
两行，撑不起四行动态文本（备选与否决见 §4）。

1. `builtins/sitemap.ts` 的 `routes()` 增
   `{ path: "/robots.txt", handlerModule: "markopress/robots-handler", verbs: ["GET"] }`；
2. **覆盖语义**：`existsSync(join(ROOT, "public/robots.txt"))` 时整个路由不注册。
   public 文件在 ⇒ 只有静态文件，路由在 ⇒ 只有生成物，dev/SSG/build 三态同构、无
   优先级歧义。双向切换自动成立：expectedRoot 差集清理
   （gen-routes.ts `pruneGeneratedTree`）会在 public 文件出现时删掉残留的 handler
   包装——不需要任何失效逻辑。已知窗口：`public/` 不在 watcher 覆盖内，切换在
   **下一轮 generateRoutes**（任意内容 sync 批 / config 变更 / 重启）生效；窗口期
   dev 的 sirv→router 顺序保证用户文件仍然胜出（实测确认），build 每次重跑
   generateRoutes 故无窗口；
3. 新增 `builtins/robots-handler.ts`：`GET(): Response`，`site` 直接 import
   `virtual:mp/plugin/sitemap` 数据模块（`contentSynced` 已落盘 `{ site, urls }`，
   **无新增 setData**），content-type `text/plain; charset=utf-8`；
4. build 侧零改动：静态爬取本就拾取全部插件路由（sitemap.xml 即此路落盘：
   sitemap-handler → marko-run → adapter-static 爬取写盘），`/robots.txt` 同路。
   ROOT 为运行时 cwd（paths.ts），内置插件直接 import 即可。

产物形（RFC 9309 最小合法集——空 `Disallow:` = 全放行；`Sitemap:` 行是 sitemaps.org
协议扩展，RFC 9309 要求爬虫忽略未知指令、主流引擎全认）：

```
User-agent: *
Disallow:

Sitemap: https://example.com/sitemap.xml
```

i18n：无交互。robots.txt 单 URL 与语言无关；sitemap 行恒指向单份
`/sitemap.xml`（多语言路由集已在 urls 内，与 robots 无关）。

## 3. 明确不做（YAGNI）

- **不恢复 0.0.x 的 robots 配置面**（userAgent/allow/disallow/groups 数组）：0.0.x
  的宿主是 postBuild 文件写，契约重构后失去载体；自定义 crawl 策略本质是静态
  文本，`public/robots.txt` 已是完备出口。真要**动态**策略的第三方插件，照
  HandlerRoute 契约自己挂 `/robots.txt` 即可——与内置实现同一通道，无特权 API；
- 不加 `robots: false` 开关：想关 = 放一个 public/robots.txt（哪怕空文件），
  覆盖语义即关闭。零配置面是本提案的立场。

## 4. 备选与否决

| 备选 | 否决理由 |
| --- | --- |
| 独立 `robots({ site, … })` 插件 | site 双份配置必漂移；plugins 两行注册换四行动态文本 |
| postBuild 直写文件（0.0.x 方案） | 0.2 契约已无 postBuild；绕过路由通道即绕过 dev/SSR 同构 |
| 只用 public/ 约定、引擎不动 | 已可用但 Sitemap URL 与 site 配置双源——正是本提案要消除的漂移 |

## 5. 验收

已验证（2026-11-29，dogfood 站撤掉 `packages/site/public/robots.txt` 改走生成路）：

- 单测 `packages/engine/tests/robots.test.ts`：覆盖语义两态 + handler 字节级断言；
- build：`.markopress/routes/robots%2Etxt+handler.mjs` 包装生成，爬取落盘
  `dist/server/public/robots.txt`（含 `Sitemap: https://markopress.example.com/sitemap.xml`，
  site 单源无漂移）；
- dev 三步：生成态 200（text/plain，走 handler 路由）→ 放置 public/robots.txt 后
  即刻只见用户文件（sirv→router 顺序，窗口期成立）→ 一次内容 sync 批后差集清理
  删掉包装；撤掉文件再一批，生成路由回来（双向切换实测）；
- sitemap.xml 既有语义（urls 集、集合 `route:false` 跳过）不受影响
  （collection-module.test.ts 既有断言全绿）。

站点侧待办：priestch.com 撤掉 public/robots.txt 重部署，`/robots.txt` 200 即收口。
