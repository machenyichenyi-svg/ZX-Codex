// 仅连接本机测试服务。两个客户端共享一次性虚构档案密码，模拟未来的设备配对。
import assert from "node:assert/strict"
import { draft, prepare } from "../app/model.ts"
import { derive, seal, unlock } from "../app/vault.ts"

const account = {name:crypto.randomUUID(),password:crypto.randomUUID()}
const password = crypto.randomUUID()
async function api(path, method="GET", body, token) {
  const response = await fetch("http://127.0.0.1:8761/v1/"+path, {
    method, redirect:"error",
    headers:{"Content-Type":"application/json", ...(token ? {Authorization:"Bearer "+token} : {})},
    body:JSON.stringify(body),
  })
  assert.ok(response.ok, String(response.status))
  return response.json()
}
await api("accounts","POST",account)
const pc = (await api("sessions","POST",account)).token
const phone = (await api("sessions","POST",account)).token
const plan = prepare(draft("task","2026-12-30",{title:"虚构练习",begin:"08:00",finish:"09:00"}))
const key = await derive(password)
const encode = async (row,k)=>JSON.parse(await seal(JSON.stringify(row),k))
const path = "plans/"+plan.id
const first = await api(path,"PUT",{base:0,payload:await encode(plan,key)},pc)
const [received] = (await api("plans","GET",undefined,phone)).items
assert.ok(!JSON.stringify(received).includes(plan.title))
const opened = await unlock(JSON.stringify(received.payload),password)
assert.deepEqual(JSON.parse(opened.data),plan)
const done = {...JSON.parse(opened.data),doneOn:plan.day,doneTime:"09:00"}
await api(path,"PUT",{base:received.revision,payload:await encode(done,opened.key)},phone)
const [latest] = (await api("plans?after="+first.revision,"GET",undefined,pc)).items
assert.deepEqual(JSON.parse((await unlock(JSON.stringify(latest.payload),key)).data),done)
console.log("通过：双会话 ZX-1 加密计划 → 解密完成 → 增量回传")
