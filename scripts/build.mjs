import { build } from "esbuild"
import { readFile, writeFile } from "node:fs/promises"
import { fileURLToPath } from "node:url"
import { createHash } from "node:crypto"
import { resolve } from "node:path"

export const root = fileURLToPath(new URL("../", import.meta.url))
export const output = resolve(root, "知行.html")
const read = (f) => readFile(resolve(root, f), "utf8")

// 输出一个 HTML，内含脚本、样式和图标，运行时没有 CDN 或业务服务器。
export async function compile({ native = false } = {}) {
  const destination = native ? resolve(root, "mobile/www/index.html") : output
  const result = await build({
    ...(native
      ? {
          stdin: {
            contents: 'import "./mobile/bridge.mjs";import "./app/main.tsx";',
            resolveDir: root,
            loader: "tsx",
          },
        }
      : { entryPoints: [resolve(root, "app/main.tsx")] }),
    bundle: true,
    write: false,
    minify: true,
    platform: "browser",
    format: "iife",
    jsx: "automatic",
    target: ["es2022"],
    charset: "utf8",
    legalComments: "none",
    define: { "process.env.NODE_ENV": '"production"' },
  })
  const icon =
    "data:image/svg+xml;base64," + Buffer.from(await read("app/favicon.svg")).toString("base64")
  const css = (
    await Promise.all(
      ["components", "globals", "dark", "local"].map((n) => read("app/" + n + ".css")),
    )
  ).join("\n")
  const js = result.outputFiles[0].text
    .replaceAll("/favicon.svg", icon)
    .replace(/<\/script/gi, "<\\/script")
    .replace(/\r\n?/g, "\n")
  const digest = createHash("sha256").update(js).digest("base64")
  const notices = (await read("THIRD_PARTY_NOTICES.txt")).replaceAll("--", "—")
  const html = `<!doctype html><html lang="zh-CN">
<head>
 <meta charset="UTF-8">
 <meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
 <meta name="referrer" content="no-referrer">
 <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'sha256-${digest}'; style-src 'unsafe-inline'; img-src data:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'">
 <meta name="theme-color" content="#0e1014">
 <meta name="robots" content="noindex,nofollow">
 <link rel="icon" href="${icon}"><title>知行档案 · 本地版</title>
 <style>${css}</style>
</head><body>
 <div id="root"><p style="padding:36px">请把文件完整下载到电脑，用最新版 Edge 或 Chrome 单独打开，勿在预览窗口内填写资料。</p></div>
 <script>${js}</script>
 <!--${notices}-->
</body></html>`
  if (
    /<script[^>]+src=|@import\s|url\(\s*['"]?https?:|\/api\/book|chatgpt\.site|\/summit.webp/i.test(
      html,
    )
  )
    throw Error("发现外部依赖或原站配置，请先检查。")
  await writeFile(destination, html, "utf8")
  console.log("已生成 " + destination + " (" + Math.ceil(Buffer.byteLength(html) / 1024) + " KB)")
  return html
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await compile()
