---
title: 组件
order: 3
description: 在 Markdown 中使用 Marko 组件——.markopress/components 里的可复用组件，marko 围栏里的一次性片段——服务端渲染加浏览器交互，无需编写水合代码。
---

Markdown 页面可以包含 Marko 组件。组件在构建期渲染进页面的 HTML，带有状态或事件处理器时会在浏览器中恢复。你只管写组件，不用写任何水合代码。

## 可复用组件

直接放在 `.markopress/components/` 下的每个 `.marko` 文件都会成为一个以文件名命名的标签。不需要注册——保存文件，然后在任何页面里使用这个标签：

```html
<!-- .markopress/components/counter.marko -->
<let/count=input.start ?? 0>
<button onClick() { count++ }>${count} ${input.label ?? "clicks"}</button>
```

```md
<counter start=5 label="clicks"/>
```

这样一行就会渲染该组件。下面是实际效果：

<counter start=5 label="clicks"/>

规则如下：

- **标签独占一行**，且必须自闭合（`<counter/>`）。它是一个块，和段落、图片同级——不是能放进句子中间的东西。
- **属性就是 Marko 属性。** 不带引号的值是 JavaScript 表达式（`start=5`）；字符串需要引号（`label="clicks"`）。
- **一个文件一个标签，只在顶层。** `components/` 子文件夹里的文件不会被识别。
- **不要把组件命名为 `mp-something`。** `mp-` 前缀保留给 markopress 和插件，否则站点会拒绝启动。
- **样式是全局的。** Marko 会把组件的 `<style>` 提取到全站样式表里，所以选择器请用 class 限定范围。

## 一次性片段

只在一处使用的演示，不必建文件，直接把模板写在 `marko` 围栏块里：

````md
```marko
<let/seen=false>
<button onClick() { seen = true }>${seen ? "Thanks!" : "Click me"}</button>
```
````

它会作为一个有自己状态的真实组件渲染：

```marko
<let/seen=false>
<button class="mp-demo-inline" onClick() { seen = true }>${seen ? "谢谢！" : "点我"}</button>
```

状态、事件处理器和 Marko 的内置标签在围栏里都能用。

## 什么会被当作组件

只有两种东西会被当作组件：名字与 `.markopress/components/` 中某个文件相同的标签，以及 info 字符串为 `marko` 的围栏。其余一切都还是 Markdown。特别地，普通代码块里的组件标签会显示为文本——本页的大多数示例就是这样写的。

有一条规则没有例外：`marko` 围栏永远是真实组件，不管用几个反引号。要把它当代码展示——像上面那个示例那样——就把它放进一个更长的、info 字符串不同的围栏里。对于是 Marko 但并非 `marko` 围栏的片段，给代码块标另一种语言，比如 `html`，它对 Marko 这种类 HTML 语法的高亮已经够用。

## 开发服务器运行期间

编辑组件会更新所有使用它的页面。**新增**组件文件需要重启，因为已知标签列表是在服务器启动时读取的。

## 使用 pnpm 时安装 `@marko/runtime-tags`

编译后的组件会 import `@marko/runtime-tags`。markopress 依赖它，但 pnpm 严格的 `node_modules` 结构不会让依赖的依赖对*你的*文件可见。如果项目里有 `.marko` 文件并且使用 pnpm，请显式添加它，版本与 markopress 使用的一致：

```sh
pnpm add @marko/runtime-tags
```

npm 和 yarn 会提升依赖，用它们不需要额外操作。

## 来自站点的数据

属性是写在 Markdown 里的固定值。需要站点内容的组件，自己去 import markopress 的虚拟模块——例如 `virtual:mp/collection/docs`，它列出 `docs` 集合的每条内容及其 frontmatter。[自定义页面](/zh/guide/custom-pages)展示了做法。
