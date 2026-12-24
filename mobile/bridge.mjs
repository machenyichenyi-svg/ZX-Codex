// 仅用于移动端构建。传给系统文件面板的只有加密后的 JSON。
import { Capacitor } from "@capacitor/core"
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem"
import { Share } from "@capacitor/share"

if (Capacitor.isNativePlatform()) {
  window.zhixingSaveEncrypted = async (raw, name) => {
    if (JSON.parse(raw).format !== "ZX-1") throw Error("需要加密备份")
    const file = await Filesystem.writeFile({
      directory: Directory.Cache,
      path: name,
      data: raw,
      encoding: Encoding.UTF8,
    })
    await Share.share({
      title: "另存知行加密备份",
      files: [file.uri],
      dialogTitle: "保存到自己保管的位置",
    })
  }
}
