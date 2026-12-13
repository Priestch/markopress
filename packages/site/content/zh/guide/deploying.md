---
title: 部署
order: 11
description: markopress build 产出什么，如何预览，构建摘要告诉你什么，以及静态托管平台需要怎样处理干净 URL——附 GitHub Pages 的做法。
---

`markopress build` 产出一个静态站点：一个任何静态主机都能提供的文件目录。生产环境里不运行 markopress 的任何部分。

## 构建产物

站点写入 `dist/server/public`；`dist/` 的其余部分是构建的工作文件。每次构建开始时都会清空 `dist/`。

```text
dist/server/public/
├─ index.html               /
├─ getting-started.html     /getting-started
├─ guide/
│  ├─ markdown.html         /guide/markdown
│  └─ …
├─ 404.html
├─ robots.txt  sitemap.xml  rss.xml
├─ static/                  样式表和浏览器脚本，文件名带哈希
└─ _markopress/image/       优化后的图片，每张源图片一个文件夹
```

每个页面是一个 HTML 文件，内容已经在里面。内部链接使用干净 URL——`/guide/markdown`，而不是 `/guide/markdown.html`——所以主机要把干净 URL 映射到文件。`static/` 和 `_markopress/` 下的文件按内容命名，可以长时间缓存。站点 `public/` 里的内容也会被复制到产物根目录。

缺省情况下站点从域名的根路径提供。要部署在 `https://example.com/docs/` 这样的子路径下，在配置里设置 `base`——所有内部 URL 随之改写到 `/docs/` 下，产物直接映射到挂载点：

```ts
export default defineMarkoPressConfig({
  base: "/docs/", // 例如 GitHub Pages 项目站：<name>.github.io/<repo>/
  // …
});
```

dev、build 和 preview 都跟随这个前缀，本地命令的行为与部署一致。哪些内容会被改写、边界在哪，见[配置参考里的 `base`](/zh/guide/configuration)。

## 预览

```sh
npx markopress preview
```

在 `http://localhost:3001` 提供构建产物，像真实主机一样解析干净 URL 并回退到 404 页面。用 `PORT` 选择其他端口。

## 构建告诉你什么

构建以一行摘要结束：

```text
Crawled 21, success 21, failed 0, redirect 0, not found 0
```

`not found` 统计指向不存在页面的链接——拼写错误，或者指向已删除页面的链接。摘要下面会列出它们。构建仍然成功，因为一个坏链接不是扣下整个站点的理由，但这份清单值得在部署前清空。`failed` 统计无法渲染的页面；它不为零意味着站点本身是坏的。

有两项设置没人能替你检查，上线前请看一眼：

- `sitemap({ site })` 和 `rss({ site })` 需要最终的源站地址，例如 `https://example.com`：sitemap 和订阅源里是绝对 URL。
- `lang`，或多语言站点上的 `i18n`，决定每个页面的语言。

## 托管

**能解析干净 URL 的主机**直接提供产物即可。Netlify、Vercel、Cloudflare Pages 等平台会自行把 `/guide/markdown` 映射到 `guide/markdown.html`，并用 `404.html` 处理缺失的页面。

**不能的主机**需要一条规则。Nginx 的写法：

```nginx
location / {
  try_files $uri $uri.html $uri/ =404;
  error_page 404 /404.html;
}
```

**GitHub Pages** 需要两处调整，因为它既不解析干净 URL，也忽略以下划线开头的目录。构建之后的一步为每个页面生成一个带 `index.html` 的目录，根目录下一个空的 `.nojekyll` 文件关掉这种忽略：

```sh
npx markopress build
cd dist/server/public
find . -name "*.html" ! -name "index.html" | while read -r file; do
  dir="${file%.html}"
  mkdir -p "$dir" && cp "$file" "$dir/index.html"
done
touch .nojekyll
```

产物从仓库的 `main` 分支或某个 `gh-pages` 分支提供。位于域名根路径时，这适用于用户站点（`<name>.github.io`）或自定义域名。要在 `/<repository>/` 下的项目站点部署，在配置里设置 `base: "/<repository>/"`——产物随即映射到仓库子路径，sitemap/RSS/robots 的绝对 URL 也会跟随。

## 缓存头

在主机允许设置的地方：HTML 每次请求都应重新验证，带哈希的资源则尽量久地保留。

```text
/*.html                 Cache-Control: public, max-age=0, must-revalidate
/static/*               Cache-Control: public, max-age=31536000, immutable
/_markopress/*          Cache-Control: public, max-age=31536000, immutable
```
