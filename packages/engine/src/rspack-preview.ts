// Rspack 产物预览：static adapter 的 startPreview（sirv dist/server/public，
// html 扩展解析 + /404 兜底）。产物是纯静态，等价于任意 static server。
import staticAdapter from "@markopack/adapter-static";
import { ROOT } from "./content.ts";
import { loadBase } from "./site-base.ts";
import { join } from "node:path";

const port = Number(process.env.PORT) || 3001;
// 子路径部署（config.base）：预览挂载与产物形态一致（site.json/base 烘焙的 href
// 指向 base 下）。base 经 site-settings.json 读取——preview 不拖 ensureSynced
const adapter = staticAdapter(loadBase() !== "/" ? { base: loadBase() } : undefined);
// startPreview 收事件对象 {entry, options}（markopack 0.5.0 契约）：options 内
// cwd/args 必填 + dir = 产物目录 + port
await adapter.startPreview!({
  entry: undefined,
  options: { cwd: ROOT, args: [], port, dir: join(ROOT, "dist", "server") },
});
