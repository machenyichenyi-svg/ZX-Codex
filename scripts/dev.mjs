// 只在本机提供内存中的构建结果。任何用户 JSON 文件均不由此服务器读取或保存。
import { createServer } from "node:http"
import { watch } from "node:fs"
import { resolve } from "node:path"
import { root, compile } from "./build.mjs"
const port = 5176
const origin = "127.0.0.1:" + port
let page = await compile(),
  timer
const server = createServer((req, res) => {
  if (
    req.headers.host !== origin ||
    req.method !== "GET" ||
    !["/", "/index.html"].includes(req.url)
  ) {
    res.writeHead(404)
    res.end()
    return
  }
  res.writeHead(200, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
  })
  res.end(page)
})
server.on("error", (err) => {
  console.error(
    err.code === "EADDRINUSE"
      ? "端口 5176 已被使用。请关闭先前启动的开发窗口再重试。"
      : err.message,
  )
  process.exit(1)
})
server.listen(port, "127.0.0.1", () => {
  console.log(
    "请访问 http://" + origin + "/ 。修改 app 下的文件后，等编译成功再刷新。按 Ctrl+C 停止。",
  )
})
watch(resolve(root, "app"), () => {
  clearTimeout(timer)
  timer = setTimeout(async () => {
    try {
      page = await compile()
    } catch {
      console.error("编译失败，当前页面仍是上次成功的版本。")
    }
  }, 180)
})
