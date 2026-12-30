import { parseBook, type Book, type Item } from "./model.ts"
import { migrate } from "./schema.ts"
import { browserSlot, openArchive, readArchiveFile, type Session } from "./storage.ts"
import { derive, seal, unlock, type Key, type Parcel } from "./vault.ts"

type Cursor = { cursor:number; rows: Record<string,{revision:number; hash:string; id:string}> }
export type Index = Cursor & { owner:string; generation?:string; full?:boolean; extra?:Cursor }
export type Link = {token:string; owner:string; key:Key; extended:boolean;securityNotice?:boolean}
type RecordChange = {id:string; revision:number; payload:Parcel|null; extended?:boolean}
export type Conflict = {id:string; revision:number; local?:Item; remote?:Item}
export type Choice = {conflict:Conflict; keep:"local"|"remote"}
const marker = "zhixing:plan-sync:1"
const nameOf = (s:string)=>s.trim().normalize("NFKC").toLowerCase()

async function api(path:string, token="", body?:unknown, method=body?"POST":"GET") {
  const res = await fetch("/v1/"+path,{method,redirect:"error",signal:AbortSignal.timeout(8000),
    headers:{"Content-Type":"application/json",...(token?{Authorization:"Bearer "+token}:{})},
    body:body ? JSON.stringify(body) : undefined})
  if (!res.ok) throw Error(res.status===422 && path==="mail" ? "请输入有效的邮箱地址（最多 48 个字符）。" :
    res.status===422 && (path==="reset" || path==="accounts") ? "请检查账号、密码长度和邮箱验证码是否有效。" :
    res.status===401 ? "账号或密码错误，或登录已过期。" :
    res.status===403 ? "配对已失效，请保存本机修改，刷新页面重新配对。" :
    res.status===429 ? "操作过于频繁，请一分钟后重试。" :
    res.status===409 ? (path==="accounts"?"账号已注册。":"计划已更新，请重新同步。") :
    res.status===422 ? "请检查账号、密码长度或计划大小。" : "服务暂不可用。")
  if(res.status!==204) return res.json()
}

export const sendCode=(name:string,purpose:"reset"|"register")=>api("mail","",{name:nameOf(name),purpose})
export const resetPassword=(name:string,password:string,code:string)=>api("reset","",{name:nameOf(name),password,code})
export async function signUp(name:string,password:string,secret:string,code?:string) {
  if(secret.trim().length<10 || secret===password) throw Error("同步口令至少 10 位，不能与登录密码相同。")
  const key_check = JSON.parse(await seal(marker,await derive(secret)))
  await api("accounts","",{name:nameOf(name),password,key_check,code})
}
export const logout = (link:Link)=>api("sessions/current",link.token,undefined,"DELETE").catch(()=>{})

export async function connect(name:string,password:string,secret:string,offline:boolean,source?:{file:File; password:string; full?:boolean}):Promise<Session> {
  name=nameOf(name)
  const store=browserSlot("sync:"+name,"同步账号 · "+name)
  const raw=await store.read()
  const cache=raw ? await openArchive(raw,secret) : null
  if(offline) {
    if(!cache) throw Error("此浏览器尚无离线副本，请先联网登录。")
    return {store,raw,...cache}
  }
  const {token,owner,key_check,generation,extended,securityNotice}=await api("sessions","",{name,password})
  try {
    if(!key_check) throw Error("旧版后端测试账号没有同步口令，请另注册测试账号。")
    const opened=await unlock(JSON.stringify(key_check),secret).catch(()=>{throw Error("同步口令不正确。")})
    if(opened.data!==marker) throw Error("同步口令验证失败。")
    const link={token,owner,key:opened.key,extended:extended===true,securityNotice}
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
      book.rows=source.full ? old.book.rows : old.book.rows.filter(planned)
      if(source.full) book.profile=old.book.profile
      const scope=source.full ? "条记录及个人资料（含健康、财务和提醒设置）" : "条目标和行动"
      if(!confirm("将复制并加密上传 "+book.rows.length+" "+scope+"，原备份保持不变。继续？")) throw Error("已取消迁入。")
    }
    book.sync={owner,generation:generation??undefined,cursor:0,rows:{},full:!!source?.full}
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

// 扩展通道为资料字段和业务记录分配不同命名空间，保留原始关联编号。
function extendedRows(book:Book):Item[] {
  const records=book.rows.filter(r=>!planned(r)).map(r=>({...r,id:"row:"+r.id}))
  const fields=Object.entries(book.profile).map(([name,text]):Item=>({
    kind:"note",id:"field:"+name,title:"个人资料 · "+name,day:"",text,
  }))
  return [...records,...fields]
}

async function decodePlan(link:Link,id:string,payload:Parcel,extended=false) {
  const {data}=await unlock(JSON.stringify(payload),link.key)
  const decoded=JSON.parse(data)
  const row=parseBook(JSON.stringify({schema:1,profile:{},rows:[decoded.row]})).rows[0]
  if(decoded.owner!==link.owner || planned(row)===extended || await wireId(extended?"extra:"+row.id:row.id)!==id)
    throw Error("记录身份校验失败。")
  if(extended && !row.id.startsWith("row:")) {
    if(row.kind!=="note" || !row.id.startsWith("field:")) throw Error("资料格式错误。")
    parseBook(JSON.stringify({schema:1,profile:{[row.id.slice(6)]:row.text},rows:[]}))
  }
  return row
}

export type Device={id:string;device:string;started:string;current:boolean}
export async function devices(link:Link):Promise<Device[]> {
  return (await api("sessions",link.token,undefined,"GET")).items
}
export const revokeDevice=(link:Link,id:string)=>api("sessions/"+id,link.token,undefined,"DELETE")
export const acknowledge=(link:Link)=>api("sessions/ack",link.token,{})
export const changePassword=(link:Link,password:string,new_password:string)=>
  api("account/password",link.token,{password,new_password})
export const removeAccount=(link:Link,password:string,confirm:string)=>
  api("account",link.token,{password,confirm},"DELETE")

export async function personalData(link:Link,book:Book) {
  const data=await api("account/export",link.token)
  const records=[]
  for (const record of data.records) {
    const row=await decodePlan(link,record.id,record.payload,record.extended)
    records.push({row,deleted:record.deleted,revision:record.revision})
  }
  return {name:data.name,verified:data.verified,local:{...book,sync:undefined},records,
    sessions:await devices(link)}
}

export async function trash(link:Link,full=false) {
  const {items}:{items:RecordChange[]}=await api(full?"trash?extended=true":"trash",link.token)
  return Promise.all(items.map(async change=>({
    ...change,row:await decodePlan(link,change.id,change.payload!,change.extended)
  })))
}
export async function restorePlan(link:Link,entry:RecordChange) {
  if(!entry.payload) throw Error("没有可恢复的内容。")
  await decodePlan(link,entry.id,entry.payload,entry.extended)
  await api("plans/"+entry.id+(entry.extended?"?extended=true":""),link.token,{base:entry.revision,payload:entry.payload},"PUT")
}

export async function exchange(book:Book,link:Link,choice?:Choice,stopped=()=>false):Promise<{book:Book;conflict?:Conflict}> {
  if(!book.sync || book.sync.owner!==link.owner) throw Error("同步账号不匹配。")
  const basic=await syncChannel(book,link,false,stopped,choice)
  if(basic.conflict || !book.sync.full) return basic
  if(!link.extended) throw Error("服务器尚未支持完整档案同步。")
  return syncChannel(basic.book,link,true,stopped,choice)
}

async function syncChannel(book:Book,link:Link,extended:boolean,stopped:()=>boolean,choice?:Choice) {
  const sync=structuredClone(book.sync!)
  const state:Cursor=extended ? (sync.extra??={cursor:0,rows:{}}) : sync
  const local=new Map<string,Item>()
  for(const r of extended ? extendedRows(book) : book.rows.filter(planned))
    local.set(await wireId(extended?"extra:"+r.id:r.id),r)
  function merged() {
    const profile=extended ? {} as Book["profile"] : book.profile
    const next=new Map<string,Item>()
    for(const row of local.values()) {
      if(extended && row.id.startsWith("field:")) profile[row.id.slice(6)]=row.text
      else {
        const id=extended ? row.id.slice(4) : row.id
        next.set(id,{...row,id})
      }
    }
    const rows=book.rows.flatMap(row=>{
      if(planned(row)===extended) return [row]
      const updated=next.get(row.id)
      next.delete(row.id)
      return updated ? [updated] : []
    })
    return {...book,profile,rows:[...next.values(),...rows],sync}
  }
  let changed=false
  for(;;) {
    if(stopped()) throw Error("同步已暂停。")
    const {items,securityNotice}:{items:RecordChange[];securityNotice?:boolean}=await api("plans?after="+state.cursor+(extended?"&extended=true":""),link.token)
    if (securityNotice && !stopped() && typeof window!=="undefined")
      window.dispatchEvent(new Event("zx-security"))
    for(const {id,revision,payload} of items) {
      if(!/^[a-f0-9]{32}$/.test(id) || !Number.isSafeInteger(revision) || revision<=state.cursor) throw Error("同步序号异常。")
      state.cursor=revision
      changed=true
      const base=state.rows[id]
      if(base && base.revision>=revision) continue
      const here=local.get(id)
      let remote:Item|undefined
      if(payload) remote=await decodePlan(link,id,payload,extended)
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
    const result=await api("plans/"+id+(extended?"?extended=true":""),link.token,{base:base?.revision??0,payload},"PUT")
    state.rows[id]={revision:result.revision,hash:sum,id:row?.id??base.id}
    changed=true
  }
  return {book:changed ? resultBook : book}
}
