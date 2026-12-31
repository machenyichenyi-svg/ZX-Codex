import { useEffect, useState } from "react"
import { Modal, Task, useApp } from "./ui"
import { daily } from "./agenda"
import { insert, shift, today, type Item } from "./model"
import { moveTask, notices, type Notice } from "./reminders"
import { message as dailyMessage } from "./today"

declare global {
  interface Window {
    zxNotify?: {
      allow(): Promise<boolean>
      update(owner: string, list: Notice[]): Promise<boolean>
    }
  }
}

// 浏览器锁定后仅保留时间和数字摘要，不持有会话、任务或密钥。
const timers = new Map<string,number>()
async function sendWeb(body:string,tag:string) {
  const title="知行 · 今日回顾"
  if (document.querySelector('meta[name="zx-sync"]') && "serviceWorker" in navigator) {
    try {
      await navigator.serviceWorker.register("/notify.js")
      const registration=await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<never>((_,reject)=>setTimeout(reject,5000))
      ])
      await registration.showNotification(title,{body,tag})
      return
    } catch { /* 不支持服务工作线程时尝试桌面通知 */ }
  }
  const n=new Notification(title,{body,tag})
  n.onclick=()=>{window.focus();window.dispatchEvent(new Event("zx-review"))}
}
function scheduleWeb(owner:string, list:Notice[]) {
  clearTimeout(timers.get(owner))
  timers.delete(owner)
  if (!("Notification" in window) || Notification.permission!=="granted") return false
  function next() {
    const current = list.shift()
    if (!current) return
    const alarm = current
    function fire() {
      const delay = alarm.at - Date.now()
      if (delay>0) {
        timers.set(owner,window.setTimeout(fire,Math.min(delay,86400000)))
        return
      }
      if (today(alarm.at)===today()) {
        void sendWeb(alarm.body,owner).catch(()=>window.dispatchEvent(new Event("zx-notify-error")))
      }
      next()
    }
    fire()
  }
  next()
  return true
}

export function DailyAlert({blocked}:{blocked:boolean}) {
  const { book, now, pop, fileLabel } = useApp()
  const [warning, warn] = useState("")
  useEffect(()=>{
    const failed=()=>warn("系统通知发送失败，请检查浏览器权限。")
    window.addEventListener("zx-notify-error",failed)
    return ()=>window.removeEventListener("zx-notify-error",failed)
  },[])
  const [owner, identify] = useState("")
  useEffect(()=>{
    if(!owner)return
    function clear(){
      clearTimeout(timers.get(owner))
      timers.delete(owner)
      try { localStorage.removeItem("zx.daily."+owner) } catch { /* 浏览器禁止存储 */ }
      if(window.zxNotify) void window.zxNotify.update(owner,[]).catch(()=>alert("请检查系统中是否仍有待发送的提醒。"))
    }
    window.addEventListener("zx-clear-reminders",clear)
    return ()=>window.removeEventListener("zx-clear-reminders",clear)
  },[owner])
  useEffect(()=>{
    let active = true
    crypto.subtle.digest("SHA-256",new TextEncoder().encode("zx-reminder:"+fileLabel)).then(bytes=>{
      if (active) identify(Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join(""))
    })
    return ()=>{active=false}
  },[fileLabel])
  const time = book.profile.reviewTime || ""
  useEffect(()=>{
    if (!owner) return
    let active = true
    const list = notices(book.rows,now,time,book.profile.tone).filter(n=>n.at>Date.now())
    const update = window.zxNotify ? window.zxNotify.update(owner,list) : Promise.resolve(scheduleWeb(owner,list))
    update.then(ok=>{
      if (active) warn(time && !ok ? "系统通知不可用，已保留应用内回顾。" : "")
    }).catch(()=>{ if(active) warn("系统提醒更新失败，请检查通知权限并重新设置。") })
    return ()=>{ active=false }
  },[book,now,owner,time])
  useEffect(()=>{
    if (blocked || !owner) return
    const open = ()=>pop({type:"daily"})
    const check = ()=>{
      if (!time || document.hidden || today()!==now) return
      const key = "zx.daily."+owner
      const at = Date.parse(now+"T"+time+":00+08:00")
      if (!(Date.now()>=at) || !book.rows.some(r=>r.kind==="task" && r.day===now)) return
      try {
        if (localStorage.getItem(key)===now+time) return
        localStorage.setItem(key,now+time)
      } catch { return }
      open()
    }
    check()
    const timer = setInterval(check,10000)
    return ()=>clearInterval(timer)
  },[book,blocked,now,owner,time])
  return warning ? <p role="status" className="notice">{warning}</p> : null
}

export function DailyReview() {
  const {book,now,save,error,busy,edit} = useApp()
  const [time,set] = useState(book.profile.reviewTime || "21:00")
  const [message,note] = useState("")
  const {items,done} = daily(book.rows,now)
  const pending = items.filter(t=>!t.doneOn)
  const tomorrow = shift(now,1)
  async function testNotification() {
    try {
      if (!("Notification" in window) || await Notification.requestPermission()!=="granted")
        return note("请在系统和浏览器中允许通知。")
      await sendWeb("测试通知 · 点击打开今日回顾。","zx-test")
      note("已提交通知，请查看系统通知栏。")
    } catch { note("当前浏览器无法发送系统通知，请使用应用内回顾。") }
  }
  async function configure(value:string) {
    let allowed = false
    if (value) {
      try {
        allowed = window.zxNotify ? await window.zxNotify.allow()
          : "Notification" in window && await Notification.requestPermission()==="granted"
      } catch { allowed=false }
    }
    if (await save({...book,profile:{...book.profile,reviewTime:value}},"已更新提醒"))
      note(!value ? "已关闭" : allowed ? "已保存提醒时间" : "系统通知未授权或不受支持，仅应用内提醒。")
  }
  async function move(task:Item) {
    try {
      const {item,conflict} = moveTask(book.rows,task,tomorrow)
      if (conflict && !confirm("与「"+conflict.title+"」时间冲突，仍要移到明天？")) return
      if (await save(insert(book,item,[],now),"已移到明天")) note("已移到明天："+task.title)
    } catch(e) { note(e instanceof Error ? e.message : "改期失败") }
  }
  return <Modal title="今日回顾">
    <div className="content stack">
      <div className="actions">
        <label>每日提醒 · 北京时间<input type="time" value={time} onChange={e=>set(e.target.value)}/></label>
        <button disabled={busy || !time} className="primary" onClick={()=>configure(time)}>{book.profile.reviewTime ? "更新时间" : "开启提醒"}</button>
        {book.profile.reviewTime && <button disabled={busy} className="soft" onClick={()=>configure("")}>关闭提醒</button>}
        {!window.zxNotify && <button disabled={busy} className="outline" onClick={testNotification}>测试通知</button>}
      </div>
      <small>{window.zxNotify ? "预排最近 30 个有计划的日期，打开应用时刷新。" : "网页需保持打开，后台休眠可能延迟。"} 无计划不提醒，系统通知不显示任务名。</small>
      {document.querySelector('meta[content="phone"]') && <small>iPhone 请先添加到主屏幕，从主屏幕打开并配对后再允许通知。</small>}
      {(message || error) && <p role="status" className="notice">{error || message}</p>}
      <h3>{dailyMessage(book.profile.tone,done,items.length)}</h3>
      {pending.length>0 && <small>移到明天会保留时段并顺延截止日。重新安排可修改日期和时间。</small>}
      {pending.map(t=><div key={t.id}>
        <Task r={t}/>
        <div className="actions">
          <button className="soft" disabled={busy} onClick={()=>move(t)}>移到明天</button>
          <button className="outline" disabled={busy} onClick={()=>edit(t)}>重新安排</button>
        </div>
      </div>)}
      {done>0 && <><h3>已完成 {done} 项</h3>{items.filter(t=>t.doneOn).map(t=><Task key={t.id} r={t}/>)}</>}
    </div>
  </Modal>
}
