---
title: Components
order: 3
description: Use Marko components inside Markdown — reusable ones from .markopress/components, one-off snippets in marko fences — with server rendering and browser interactivity and no hydration code.
---

Markdown pages can contain Marko components. A component is rendered into the page's HTML at build time and, when it has state or event handlers, resumed in the browser. You write the component; there is no hydration code to add.

## Reusable components

Every `.marko` file directly inside `.markopress/components/` becomes a tag named after the file. There is nothing to register — save the file and use the tag in any page:

```html
<!-- .markopress/components/counter.marko -->
<let/count=input.start ?? 0>
<button onClick() { count++ }>${count} ${input.label ?? "clicks"}</button>
```

```md
<counter start=5 label="clicks"/>
```

A line like that renders the component. Here it is, live:

<counter start=5 label="clicks"/>

The rules:

- **The tag sits on a line of its own** and must be self-closing (`<counter/>`). It is a block, like a paragraph or an image — not something that goes inside a sentence.
- **Attributes are Marko attributes.** A value without quotes is a JavaScript expression (`start=5`); a string needs quotes (`label="clicks"`).
- **One file, one tag, top level only.** Files in sub-folders of `components/` are not picked up.
- **Don't name a component `mp-something`.** The `mp-` prefix is reserved for markopress and plugins, and the site refuses to start otherwise.
- **Styles are global.** Marko extracts a component's `<style>` into a site-wide stylesheet, so scope your selectors with a class.

## One-off snippets

For a demo that is used once, skip the file and write the template in a `marko` fenced block:

````md
```marko
<let/seen=false>
<button onClick() { seen = true }>${seen ? "Thanks!" : "Click me"}</button>
```
````

It renders as a real component with its own state:

```marko
<let/seen=false>
<button class="mp-demo-inline" onClick() { seen = true }>${seen ? "Thanks!" : "Click me"}</button>
```

State, event handlers and Marko's built-in tags all work inside the fence.

## What is safe to write

Only two things are treated as components: a tag whose name matches a file in `.markopress/components/`, and a fence whose info string is `marko`. Everything else stays Markdown. In particular, a component tag inside an ordinary code block is shown as text, which is how most samples on this page are written.

One rule has no escape: a `marko` fence is always a live component, however many backticks it uses. To display one as code — as the previous sample does — put it inside a longer fence with a different info string. For a snippet that is Marko but not a `marko` fence, give the block another language such as `html`, which highlights Marko's HTML-like syntax well enough.

## While the dev server runs

Editing a component updates every page that uses it. Adding a **new** component file needs a restart, because the list of known tags is read when the server starts.

## Install `@marko/runtime-tags` with pnpm

Compiled components import `@marko/runtime-tags`. markopress depends on it, but pnpm's strict `node_modules` layout does not make a dependency's dependency visible to *your* files. If the project contains `.marko` files and you use pnpm, add it explicitly, at the same version markopress uses:

```sh
pnpm add @marko/runtime-tags
```

npm and yarn hoist dependencies, so with them there is nothing to do.

## Data from the site

Attributes are fixed values written in the Markdown. A component that needs content from the site imports a markopress virtual module itself — for example `virtual:mp/collection/docs`, which lists every entry of the `docs` collection with its frontmatter. [Custom pages](/guide/custom-pages#reading-content-in-a-page) shows how.
