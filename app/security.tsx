import {useState} from "react"
import {useApp} from "./ui"
import {acknowledge,changePassword,devices,personalData,removeAccount,revokeDevice,type Device,type Link} from "./sync"
import type {Store} from "./storage"
import {unlock} from "./vault"

export function Policies() {
  return <div className="zx-policies">
    <details><summary>隐私政策 · 测试版</summary>
      <p>本机档案和快照保存在当前浏览器或指定文件中。同步服务保存账号、密码哈希、登录设备类型和时间、加密记录及其编号和修改时间。登录时服务器可见来源地址，用于限流。启用邮件验证时，邮箱和验证码交由邮件服务投递。</p>
      <p>默认同步目标和行动。完整同步还包含个人资料、健康、财务等记录。关闭同步范围不会删除已有副本。通知可在今日回顾中关闭，浏览器权限可在系统设置中撤回。</p>
      <p>登录会话有效 12 小时。回收站保留最多 30 天供恢复，过期内容访问回收站时清理。注销删除在线账号、会话和记录，不会抹去其他设备、导出文件或历史灾备副本。灾备副本由部署者另行管理。</p>
    </details>
    <details><summary>用户协议 · 测试版</summary>
      <p>仅供使用虚构数据测试。请勿上传他人资料、真实健康或支付信息。请保管密码和同步口令，定期验证备份。重置登录密码不能找回同步口令。测试服务可能中断，不应作为唯一存储。</p>
    </details>
  </div>
}

export function AccountPanel({link,store,raw,onExport}:{link?:Link;store:Store|null;raw:string;onExport:()=>void}) {
  const {book,lock}=useApp()
  const [mode,set]=useState<"devices"|"password"|"remove"|"clear"|null>(null)
  const [list,update]=useState<Device[]>([])
  const [busy,work]=useState(false)
  const [message,note]=useState("")
  const [password,pw]=useState(""), [next,change]=useState(""), [repeat,again]=useState("")
  function reset(){
    pw("");change("");again("");set(null);note("");update([])
  }
  async function run(fn:()=>Promise<void>){
    work(true);note("")
    try { await fn() }
    catch(e){note(e instanceof Error && e.name==="Error"?e.message:"操作未完成，请检查网络后重试。")}
    finally{work(false)}
  }
  function finish(){
    if(mode!=="password")window.dispatchEvent(new Event("zx-clear-reminders"))
    window.dispatchEvent(new Event("zx-forget"))
    lock()
  }
  async function submit(){
    if(mode==="clear" && store?.erase){
      if(!confirm("清除本浏览器中此账号的档案和全部快照？此操作不可撤销。"))return
      await store.erase(raw)
      finish()
    } else if(link && mode==="password"){
      if(next.length<10 || next.length>128 || !next.trim() || next!==repeat || next===password)
        throw Error("新密码须为 10–128 位、与原密码不同且两次一致。")
      if(await unlock(raw,next).then(()=>true,()=>false)) throw Error("新密码不能与同步口令相同。")
      await changePassword(link,password,next)
      finish()
    } else if(link && mode==="remove"){
      if(next!=="注销同步账号") throw Error("请完整输入注销同步账号。")
      if(!confirm("永久注销同步账号及其在线数据？无法撤销。当前浏览器副本也将清除。"))return
      await removeAccount(link,password,next)
      try {await store?.erase?.(raw)}
      catch {alert("在线账号已删除。本机副本发生变化，请离线解锁后单独清理。")}
      finish()
    }
  }
  return <fieldset disabled={busy} className="zx-security">
    <legend>账号与数据</legend>
    {!mode && <>
      {link && <>
        <button onClick={()=>run(async()=>{update(await devices(link));set("devices")})}>登录设备与安全提醒</button>
        <button onClick={()=>set("password")}>修改同步登录密码</button>
        <button onClick={()=>run(async()=>{
          if(!confirm("导出未加密 JSON？包含本机资料、全部同步记录、可恢复记录及登录设备。仅供查看，不是恢复备份。请妥善保管。"))return
          const data=await personalData(link,book)
          const a=document.createElement("a")
          a.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}))
          a.download="知行个人数据-"+Date.now()+".json"
          a.click()
          setTimeout(()=>URL.revokeObjectURL(a.href),15000)
          note("已请求下载，请检查下载目录。")
        })}>导出个人数据（明文）</button>
        <button className="danger" onClick={()=>set("remove")}>注销同步账号</button>
      </>}
      {store?.erase && <button onClick={()=>set("clear")}>{book.sync?"清除本机同步副本":"删除本机账号与快照"}</button>}
    </>}
    {mode==="devices" && link && <>
      <small>每次登录独立显示。退出会话不会擦除设备上的离线副本。</small>
      {list.map(d=><div key={d.id}>
        <strong>{d.device} {d.current?"· 当前登录":""}</strong>
        <small>{new Date(d.started).toLocaleString("zh-CN")}</small>
        {!d.current && <button onClick={()=>run(async()=>{
          if(!confirm("退出此登录会话？"))return
          await revokeDevice(link,d.id)
          update(await devices(link))
        })}>退出此会话</button>}
      </div>)}
      <button onClick={()=>run(async()=>{
        await acknowledge(link)
        window.dispatchEvent(new Event("zx-ack"))
        note("已确认登录情况。")
      })}>确认已查看安全提醒</button>
    </>}
    {mode && mode!=="devices" && <>
      {mode==="password" ? <small>修改后所有设备需重新登录，原同步口令不变。</small> :
        <><small>{mode==="clear"?"仅删除本浏览器中当前账号及快照，不影响服务器。":"删除在线账号、同步数据、回收站和当前浏览器副本。其他设备及历史灾备不会自动清除。"}</small>
        <button onClick={onExport}>先导出本机加密备份</button></>}
      {mode!=="clear" && <input aria-label="当前登录密码" type="password" autoComplete="current-password" placeholder="当前登录密码" value={password} onChange={e=>pw(e.target.value)}/>}
      {mode==="password" && <>
        <input type="password" autoComplete="new-password" aria-label="新密码" placeholder="新密码（至少 10 位）" value={next} onChange={e=>change(e.target.value)}/>
        <input type="password" autoComplete="new-password" aria-label="重复新密码" placeholder="重复新密码" value={repeat} onChange={e=>again(e.target.value)}/>
      </>}
      {mode==="remove" && <input aria-label="注销确认" placeholder="输入「注销同步账号」" value={next} onChange={e=>change(e.target.value)}/>}
      <button className={mode==="password"?"":"danger"} onClick={()=>run(submit)}>{mode==="password"?"保存并退出登录":mode==="clear"?"确认清除":"确认注销"}</button>
    </>}
    {mode && <button onClick={reset}>返回</button>}
    {message && <small role="status">{message}</small>}
  </fieldset>
}
