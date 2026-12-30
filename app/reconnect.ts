// 保存后立即排队；同步写回本机或关闭弹窗时沿用原来的轮询周期。
export function syncDelay(hidden:boolean, pending:boolean, manual:boolean, elapsed:number) {
  if (pending || manual) return 350
  if (hidden) return null
  return Math.max(350,retryDelay(0)-elapsed)
}

// 第一次失败快速重试，持续故障最多每分钟一次。
export function retryDelay(failures:number) {
  return failures<=0 ? 15000 : Math.min(60000,3000*2**Math.min(failures-1,5))
}
export function connectionError(e:unknown) {
  return e instanceof TypeError || (e instanceof Error && ["TimeoutError","AbortError"].includes(e.name))
}
