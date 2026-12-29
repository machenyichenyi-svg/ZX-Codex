// 仅用于移动端构建。传给系统文件面板的只有加密后的 JSON。
import { Capacitor } from "@capacitor/core"
import { Filesystem, Directory, Encoding } from "@capacitor/filesystem"
import { Share } from "@capacitor/share"
import { LocalNotifications as alerts } from "@capacitor/local-notifications"

if (Capacitor.isNativePlatform()) {
  let queue = Promise.resolve()
  window.zxNotify = {
    allow: async () => (await alerts.requestPermissions()).display === "granted",
    update(owner, list) {
      // 串行刷新，避免连续勾选让上一份摘要覆盖最新状态。
      const job = queue.then(async () => {
        const pending = (await alerts.getPending()).notifications
        const old = pending.filter(n => n.extra?.zxOwner === owner)
        if (old.length) await alerts.cancel({notifications:old.map(({id})=>({id}))})
        if ((await alerts.checkPermissions()).display !== "granted") return false
        const used = new Set(pending.map(n=>n.id))
        let id = 15000
        const notifications = list.filter(n=>n.at>Date.now()).slice(0,30).map(n=>{
          while (used.has(id)) id++
          return {
            id:id++, title:"知行 · 今日回顾", body:n.body, extra:{zxOwner:owner},
            schedule:{at:new Date(n.at), allowWhileIdle:true},
          }
        })
        if (notifications.length) await alerts.schedule({notifications})
        return true
      })
      queue = job.catch(()=>{})
      return job
    },
  }
  alerts.addListener("localNotificationActionPerformed", () => window.dispatchEvent(new Event("zx-review")))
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
