import { parseBook, type Book, type Item } from "./model.ts"
import { migrate } from "./schema.ts"
import { browserSlot, openArchive, readArchiveFile, type Session } from "./storage.ts"
import { derive, seal, unlock, type Key, type Parcel } from "./vault.ts"

export type Index = { owner:string; generation?:string; cursor:number; rows: Record<string,{revision:number; hash:string; id:string}> }
export type Link = {token:string; owner:string; key:Key}
type RecordChange = {id:string; revision:number; payload:Parcel|null}
export type Conflict = {id:string; revision:number; local?:Item; remote?:Item}
export type Choice = {conflict:Conflict; keep:"local"|"remote"}
const marker = "zhixing:plan-sync:1"
const nameOf = (s:string)=>s.trim().normalize("NFKC").toLowerCase()

async function api(path:string, token="", body?:unknown, method=body?"POST":"GET") {
  const res = await fetch("/v1/"+path,{method,redirect:"error",signal:AbortSignal.timeout(8000),
    headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},
    body:body ? JSON.stringify(body) : undefined})
  if (!res.ok) throw Error(res.status===401 ? "账号或密码错误，或登录已过期。" :
    res.status===429 ? "操作过于频繁，请一分钟后重试。" :
    res.status===409 ? (path==="accounts"?"账号已注册。":"计划已更新，请重新同步。") :
    res.status===422 ? "请检查账号、密码长度或计划大小。" : "服务暂不可用。")
  if(res.status!==204) return res.json()
}

export async function signUp(name:string,password:string,secret:string) {
  if(secret.trim().length<10 || secret===password) throw Error("同步口令至少 10 位，不能与登录密码相同。")
  const key_check = JSON.parse(await seal(marker,await derive(secret)))
  await api("accounts","",{name:nameOf(name),password,key_check})
}
export const logout = (link:Link)=>api("sessions/current",link.token,undefined,"DELETE").catch(()=>{})

export async function connect(name:string,password:string,secret:string,offline:boolean,source?:{file:File; password:string}):Promise<Session> {
  name=nameOf(name)
  const store=browserSlot("sync:"+name,"同步账号 · "+name)
  const raw=await store.read()
  const cache=raw ? await openArchive(raw,secret) : null
  if(offline) {
    if(!cache) throw Error("此浏览器尚无离线副本，请先联网登录。")
    return {store,raw,...cache}
  }
  const {token,owner,key_check,generation}=await api("sessions","",{name,password})
  try {
    if(!key_check) throw Error("旧版后端测试账号没有同步口令，请另注册测试账号。")
    const opened=await unlock(JSON.stringify(key_check),secret).catch(()=>{throw Error("同步口令不正确。")})
    if(opened.data!==marker) throw Error("同步口令验证失败。")
    const link={token,owner,key:opened.key}
    if(cache) {
      if(source) throw Error("已有离线副本，不可重复迁入。")
      if(cache.book.sync?.owner!==owner) throw Error("账号绑定不匹配，已停止同步。")
      if((cache.book.sync?.generation??null)!==(generation??null))
        throw Error("服务器已恢复旧备份。请离线解锁并导出本机副本，再用新浏览器登录核对，避免覆盖。")
      return {store,raw,...cache,link}
    }
    const book=migrate({schema:1,profile:{},rows:[]})
    if(source) {
      const old=await openArchive(await readArchiveFile(source.file),source.password,true)
      book.rows=old.book.rows.filter(planned)
      if(!confirm("将复制并加密上传 "+book.rows.length+" 条目标和行动，原备份保持不变。继续？")) throw Error("已取消迁入。")
    }
    book.sync={owner,generation:generation??undefined,cursor:0,rows:{}}
    const next=await seal(JSON.stringify(book),opened.key)
    await store.write(next,"")
    return {store,raw:next,book,key:opened.key,link}
  } catch(e) {
    await api("sessions/current",token,undefined,"DELETE").catch(()=>{})
    throw e
  }
}

const planned = (r:Item)=>r.kind==="task" || r.kind==="goal"
async function hash(text:string) {
  const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))
  return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("")
}
const wireId = async (id:string)=>(await hash("plan:"+id)).slice(0,32)
const fingerprint = (r?:Item)=>r ? hash(JSON.stringify(r,Object.keys(r).sort())) : Promise.resolve("")

export const revokeOthers = (link:Link)=>api("sessions/others",link.token,undefined,"DELETE")

async function decodePlan(link:Link,id:string,payload:Parcel) {
  const {data}=await unlock(JSON.stringify(payload),link.key)
  const decoded=JSON.parse(data)
  const row=parseBook(JSON.stringify({schema:1,profile:{},rows:[decoded.row]})).rows[0]
  if(decoded.owner!==link.owner || !planned(row) || await wireId(row.id)!==id) throw Error("计划身份校验失败。")
  return row
}

export async function trash(link:Link) {
  const {items}:{items:RecordChange[]}=await api("trash",link.token)
  return Promise.all(items.map(async change=>({
    ...change,row:await decodePlan(link,change.id,change.payload!)
  })))
}
export async function restorePlan(link:Link,entry:RecordChange) {
  if(!entry.payload) throw Error("没有可恢复的内容。")
  await decodePlan(link,entry.id,entry.payload)
  await api("plans/"+entry.id,link.token,{base:entry.revision,payload:entry.payload},"PUT")
}

export async function exchange(book:Book,link:Link,choice?:Choice,stopped=()=>false):Promise<{book:Book;conflict?:Conflict}> {
  if(!book.sync || book.sync.owner!==link.owner) throw Error("同步账号不匹配。")
  const state=structuredClone(book.sync)
  const local=new Map<string,Item>()
  for(const r of book.rows.filter(planned)) local.set(await wireId(r.id),r)
  function merged() {
    const next=new Map([...local.values()].map(row=>[row.id,row]))
    const rows=book.rows.flatMap(row=>{
      if(!planned(row)) return [row]
      const updated=next.get(row.id)
      next.delete(row.id)
      return updated ? [updated] : []
    })
    return {...book,rows:[...next.values(),...rows],sync:state}
  }
  let changed=false
  for(;;) {
    if(stopped()) throw Error("同步已暂停。")
    const {items}:{items:RecordChange[]}=await api("plans?after="+state.cursor,link.token)
    for(const {id,revision,payload} of items) {
      if(!/^[a-f0-9]{32}$/.test(id) || !Number.isSafeInteger(revision) || revision<=state.cursor) throw Error("同步序号异常。")
      state.cursor=revision
      changed=true
      const base=state.rows[id]
      if(base && base.revision>=revision) continue
      const here=local.get(id)
      let remote:Item|undefined
      if(payload) remote=await decodePlan(link,id,payload)
      const current=await fingerprint(here), incoming=await fingerprint(remote)
      const dirty=current!==(base?.hash??"")
      if(dirty && incoming!==current) {
        const conflict={id,revision,local:here,remote}
        if(choice?.conflict.id!==id || choice.conflict.revision!==revision ||
          await fingerprint(choice.conflict.local)!==current) {
          state.cursor=revision-1
          return {book:merged(),conflict}
        }
        if(choice.keep==="remote") {
          if(remote) local.set(id,remote)
          else local.delete(id)
        }
      } else if(remote) local.set(id,remote)
      else local.delete(id)
      state.rows[id]={revision,hash:incoming,id:remote?.id??here?.id??base?.id??""}
    }
    if(items.length<50) break
  }
  const resultBook=merged()
  parseBook(JSON.stringify(resultBook))
  for(const id of new Set([...local.keys(),...Object.keys(state.rows)])) {
    const row=local.get(id), base=state.rows[id]
    const sum=await fingerprint(row)
    if(sum===(base?.hash??"")) continue
    const payload=row ? JSON.parse(await seal(JSON.stringify({owner:link.owner,row}),link.key)) : null
    if(stopped()) throw Error("同步已暂停。")
    const result=await api("plans/"+id,link.token,{base:base?.revision??0,payload},"PUT")
    state.rows[id]={revision:result.revision,hash:sum,id:row?.id??base.id}
    changed=true
  }
  return {book:changed ? resultBook : book}
}
