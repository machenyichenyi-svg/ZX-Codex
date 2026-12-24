// 只在首次生成时写入知行图标，之后保留开发者的定制。
import { resolve } from "node:path"
import { copyFile, writeFile, readdir, access } from "node:fs/promises"

export async function applyBrand(dir, platform) {
  const icon = resolve(dir, "brand/icon.png")
  if (platform === "android") {
    const res = resolve(dir, "android/app/src/main/res")
    for (const folder of await readdir(res)) {
      if (!folder.startsWith("mipmap-")) continue
      const path = resolve(res, folder)
      for (const file of await readdir(path)) {
        if (/^ic_launcher(_round|_foreground)?\.png$/.test(file)) {
          await copyFile(
            file.includes("foreground") ? resolve(dir, "brand/foreground.png") : icon,
            resolve(path, file),
          )
        }
      }
    }
    for (const folder of await readdir(res)) {
      if (!folder.startsWith("drawable")) continue
      const path = resolve(res, folder, "splash.png")
      if (
        await access(path).then(
          () => true,
          () => false,
        )
      )
        await copyFile(resolve(dir, "brand/splash.png"), path)
    }
    const file = resolve(res, "values/ic_launcher_background.xml")
    if (
      await access(file).then(
        () => true,
        () => false,
      )
    )
      await writeFile(
        file,
        '<resources><color name="ic_launcher_background">#0E1014</color></resources>\n',
      )
  } else {
    const res = resolve(dir, "ios/App/App/Assets.xcassets")
    for (const file of await readdir(resolve(res, "AppIcon.appiconset"))) {
      if (file.endsWith(".png")) await copyFile(icon, resolve(res, "AppIcon.appiconset", file))
    }
    const splash = resolve(res, "Splash.imageset")
    if (
      await access(splash).then(
        () => true,
        () => false,
      )
    ) {
      for (const file of await readdir(splash)) {
        if (file.endsWith(".png"))
          await copyFile(resolve(dir, "brand/splash.png"), resolve(splash, file))
      }
    }
  }
}
