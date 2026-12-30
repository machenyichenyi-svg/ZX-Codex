// 与运行中的本机测试库联调，不读取浏览器档案。
import assert from "node:assert/strict"
import "fake-indexeddb/auto"
import { IDBFactory } from "fake-indexeddb"
import { signUp, connect, exchange, logout, trash, restorePlan, revokeOthers, personalData, changePassword, removeAccount } from "../app/sync.ts"
import { draft, prepare } from "../app/model.ts"
import { persist } from "../app/storage.ts"
import { seal, derive } from "../app/vault.ts"

const http = globalThis.fetch
const port=Number(process.env.ZX_TEST_PORT||8761)
assert.ok(Number.isInteger(port) && port>0 && port<=65535)
globalThis.fetch = (path, options) => http("http://127.0.0.1:"+port+path, options)
const name=crypto.randomUUID(), pass=crypto.randomUUID(), secret=crypto.randomUUID()
await signUp(name,pass,secret)
await assert.rejects(connect(name,pass,pass,false),/口令/)
const goal=prepare(draft("goal","2026-12-29",{title:"虚构目标"}))
const task=prepare(draft("task",goal.day,{title:"练习",goal:goal.id}))
const sample={schema:1,profile:{},rows:[goal,task,prepare(draft("note",goal.day,{text:"不迁入"}))]}
const password=crypto.randomUUID()
const file=new File([await seal(JSON.stringify(sample),await derive(password))],"fixture.json")
globalThis.confirm=()=>true
const pc=await connect(name,pass,secret,false,{file,password})
const first=(await exchange(pc.book,pc.link)).book
assert.equal(first.rows.length,2)
await persist(pc,first)
const offline=await connect(name,"",secret,true)
assert.equal(offline.link,undefined)
const edit=(book,title)=>({...book,rows:book.rows.map(t=>t.kind==="task"?{...t,title}:t)})
await persist(offline,edit(offline.book,"离线编辑"))
const localDb=globalThis.indexedDB
globalThis.indexedDB=new IDBFactory()
const phone=await connect(name,pass,secret,false)
const pulled=(await exchange(phone.book,phone.link)).book
assert.deepEqual(pulled.rows.find(t=>t.kind==="task"),task)
const other=(await exchange(edit(pulled,"另一端"),phone.link)).book
globalThis.indexedDB=localDb
const back=await connect(name,pass,secret,false)
const {conflict}=await exchange(back.book,back.link)
assert.equal(conflict.local.title,"离线编辑")
assert.equal(conflict.remote.title,"另一端")
const resolved=await exchange(back.book,back.link,{conflict,keep:"local"})
assert.equal(resolved.conflict,undefined)
const received=(await exchange(other,phone.link)).book
assert.equal(received.rows.find(t=>t.kind==="task").title,"离线编辑")
await exchange({...received,rows:[goal]},phone.link)
const deletion=await exchange(edit(resolved.book,"再编辑"),back.link)
assert.equal(deletion.conflict.remote,undefined)
const accepted=await exchange(deletion.book,back.link,{conflict:deletion.conflict,keep:"remote"})
assert.deepEqual(accepted.book.rows,[goal])
const [entry]=await trash(back.link)
assert.equal(entry.row.title,"离线编辑")
await restorePlan(back.link,entry)
await assert.rejects(restorePlan(back.link,entry),/已更新/)
const recovered=await exchange(accepted.book,back.link)
assert.equal(recovered.book.rows.find(t=>t.kind==="task").title,"离线编辑")
assert.deepEqual(await trash(back.link),[])
const extras=["body","money","person","note","review","skill","resume"].map(kind=>
  prepare(draft(kind,goal.day,{title:"虚构"+kind,text:"记录",goal:goal.id})))
Object.assign(extras[0],{part:"肩部",weight:"60"})
Object.assign(extras[1],{flow:"支出",amount:"12.34",category:"餐饮",motive:"刚需"})
const enable=book=>({...book,sync:{...book.sync,full:true}})
const source={...recovered.book,profile:{nick:"测试",reviewTime:"20:30"},rows:[...recovered.book.rows,...extras]}
const limited=(await exchange(source,back.link)).book
const peer=(await exchange(other,phone.link)).book
assert.equal(peer.rows.length,2)
assert.deepEqual(peer.profile,{})
const uploaded=(await exchange(enable(limited),back.link)).book
assert.equal((await exchange(peer,phone.link)).book.rows.length,2)
const all=(await exchange(enable(peer),phone.link)).book
assert.deepEqual(all.profile,source.profile)
for(const row of extras) assert.deepEqual(all.rows.find(x=>x.id===row.id),row)
const changed=await exchange({...all,profile:{...all.profile,nick:"另一端"}},phone.link)
const combined=await exchange({...uploaded,profile:{...uploaded.profile,reviewTime:"21:00"}},back.link)
assert.deepEqual(combined.book.profile,{nick:"另一端",reviewTime:"21:00"})
const removed=await exchange({...combined.book,rows:combined.book.rows.filter(r=>r.kind!=="money")},back.link)
assert.equal((await exchange(changed.book,phone.link)).book.rows.length,8)
const [money]=await trash(back.link,true)
assert.equal(money.row.amount,"12.34")
await restorePlan(back.link,money)
const restored=(await exchange(removed.book,back.link)).book
assert.equal(restored.rows.length,9)
const paused=await exchange({...restored,sync:{...restored.sync,full:false},
  profile:{...restored.profile,nick:"暂停期间"}},back.link)
const unchanged=await exchange(changed.book,phone.link)
assert.equal(unchanged.book.profile.nick,"另一端")
const concurrent=await exchange({...unchanged.book,profile:{...unchanged.book.profile,nick:"远端昵称"}},phone.link)
const resumed=await exchange(enable(paused.book),back.link)
assert.equal(resumed.conflict.local.text,"暂停期间")
assert.equal(resumed.conflict.remote.text,"远端昵称")
const chosen=await exchange(resumed.book,back.link,{conflict:resumed.conflict,keep:"remote"})
assert.deepEqual(chosen.book.profile,concurrent.book.profile)
const exported=await personalData(back.link,chosen.book)
assert.equal(exported.name,name)
assert.equal(exported.local.sync,undefined)
assert.ok(exported.records.some(entry=>entry.row.text==="远端昵称"))
assert.ok(exported.sessions.every(d=>!d.token && !d.digest))
await revokeOthers(back.link)
await assert.rejects(exchange(other,phone.link),/过期/)
await Promise.all([pc,back,phone].map(s=>logout(s.link)))
await assert.rejects(exchange(accepted.book,back.link),/过期/)
const current=await connect(name,pass,secret,false)
const replacement=crypto.randomUUID()
await changePassword(current.link,pass,replacement)
await assert.rejects(connect(name,pass,secret,false),/错误/)
const changedLogin=await connect(name,replacement,secret,false)
assert.deepEqual((await personalData(changedLogin.link,changedLogin.book)).records,exported.records)
await removeAccount(changedLogin.link,replacement,"注销同步账号")
await assert.rejects(connect(name,replacement,secret,false),/错误/)
console.log("通过：九类记录、资料字段合并、暂停与恢复、冲突选择、回收站、离线、导出、改密与注销")
