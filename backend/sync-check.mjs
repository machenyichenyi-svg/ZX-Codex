// 与运行中的本机测试库联调，不读取浏览器档案。
import assert from "node:assert/strict"
import "fake-indexeddb/auto"
import { IDBFactory } from "fake-indexeddb"
import { signUp, connect, exchange, logout, trash, restorePlan, revokeOthers } from "../app/sync.ts"
import { draft, prepare } from "../app/model.ts"
import { persist } from "../app/storage.ts"
import { seal, derive } from "../app/vault.ts"

const http = globalThis.fetch
globalThis.fetch = (path, options) => http("http://127.0.0.1:8761"+path, options)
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
await revokeOthers(back.link)
await assert.rejects(exchange(other,phone.link),/过期/)
await Promise.all([pc,back,phone].map(s=>logout(s.link)))
await assert.rejects(exchange(accepted.book,back.link),/过期/)
console.log("通过：旧备份筛选、口令检查、离线修改、双端冲突选择、删除及注销")
