// 集合 watchDirs 的嵌套去重（双路 watcher 层共用：rspack-dev.ts 的 fs.watch 树、
// markopress-plugin.ts 的 chokidar add）。
//
// 嵌套来源：i18n 展开把 content/ 与 content/zh/ 同时声明成集合 base（docs/i18n-design.md
// §4.1）；或两个集合的 base 互为父子。两路的 watcher 都递归收编子目录——嵌套的两份都
// 注册，子目录里一次文件事件到达两次（Rspack 路径是两棵 fs.watch 树各报一次，同批重复
// syncFile）。只盯最外层；事件归属靠各 loader 自己的 handleFileChange（glob loader 按
// base 相对路径 + 负向 pattern 判定），不需要按最深匹配路由。
import { isAbsolute, relative, sep } from "node:path";

/** child 是否严格位于 parent 之内（相等不算；兄弟目录名以 ".." 开头也不算） */
export function nestsIn(child: string, parent: string): boolean {
  const rel = relative(parent, child);
  return rel !== "" && rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel);
}

/** 嵌套目录去重：剔除位于其它目录之内的项（保留输入顺序） */
export function outermostDirs(dirs: Iterable<string>): string[] {
  const all = [...dirs];
  return all.filter((dir) => !all.some((other) => other !== dir && nestsIn(dir, other)));
}
