// 每次重建网页后同步到原生工程。首次运行创建工程，不删除已有的原生改动。
import { spawnSync } from "node:child_process"
import { existsSync } from "node:fs"
import { mkdir, writeFile, readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { root, compile } from "../scripts/build.mjs"

const platform = process.argv[2]
if (!["ios", "android"].includes(platform)) throw Error("选择 android 或 ios")
const dir = resolve(root, "mobile")
const cap = resolve(dir, "node_modules/@capacitor/cli/bin/capacitor")
if (!existsSync(cap)) throw Error("先在项目根目录运行 npm ci --prefix mobile")
await mkdir(resolve(dir, "www"), { recursive: true })
await compile({ native: true })
function run(...args) {
  const res = spawnSync(process.execPath, [cap, ...args], {
    cwd: dir,
    env: { ...process.env, CI: "1", CAPACITOR_TELEMETRY_DISABLED: "1" },
    stdio: "inherit",
  })
  if (res.error) throw res.error
  if (res.status !== 0) throw Error("生成未完成，请看上方提示。")
}
const fresh = !existsSync(resolve(dir, platform))
if (fresh) {
  run("add", platform, ...(platform === "ios" ? ["--packagemanager", "SPM"] : []))
}
run("sync", platform)
const start =
  platform === "android"
    ? "android/app/src/main/assets/public/index.html"
    : "ios/App/App/public/index.html"
if (
  (await readFile(resolve(dir, start), "utf8")) !==
  (await readFile(resolve(dir, "www/index.html"), "utf8"))
)
  throw Error("手机工程内的页面与网页构建不一致")
if (fresh) {
  if (platform === "android") {
    const manifest = resolve(dir, "android/app/src/main/AndroidManifest.xml")
    const m = await readFile(manifest, "utf8")
    await writeFile(
      manifest,
      m.replace('android:allowBackup="true"', 'android:allowBackup="false"'),
    )
  }
  const branding = await import("./icons.mjs")
  await branding.applyBrand(dir, platform)
}
console.log("已同步 " + platform + "。还需在开发工具里编译和真机检查。")
