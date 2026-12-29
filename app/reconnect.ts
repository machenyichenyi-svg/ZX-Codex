// 第一次失败快速重试，持续故障最多每分钟一次。
export function retryDelay(failures:number) {
  return failures<=0 ? 15000 : Math.min(60000,3000*2**Math.min(failures-1,5))
}
export function connectionError(e:unknown) {
  return e instanceof TypeError || (e instanceof Error && ["TimeoutError","AbortError"].includes(e.name))
}
