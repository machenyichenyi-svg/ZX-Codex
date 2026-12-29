// 不拦截网络请求，不缓存档案。只把点击交回当前窗口。
self.addEventListener("notificationclick", event => {
  event.notification.close()
  event.waitUntil((async () => {
    const windows = await clients.matchAll({type:"window",includeUncontrolled:true})
    const target = windows.find(w => new URL(w.url).pathname === "/")
    if (!target) return clients.openWindow("/#daily")
    await target.focus()
    target.postMessage("zx-review")
  })())
})
