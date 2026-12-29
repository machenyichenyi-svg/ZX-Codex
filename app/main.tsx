import { useEffect, useState, type FormEvent } from "react"
import { createRoot } from "react-dom/client"
import { ArrowRight, Eye, EyeOff, KeyRound, ShieldCheck, UserRound } from "lucide-react"
import { APP_NAME, BRAND_COLOR, isPhoneApp } from "./config"
import { browserStore, safeMessage, type Session } from "./storage"
import { login, register } from "./accounts"
import Journal from "./journal"
import { connect, logout, signUp } from "./sync"
import { derive, seal, unlock } from "./vault"

// 仅保留当前页面的一份加密口令；刷新、关闭或主动忘记后重新输入。
let quick: {name:string; raw:string} | undefined

const role = document.querySelector<HTMLMetaElement>('meta[name="zx-sync"]')?.content
const server = !!role

const remembered = "zhixing.lastAccount"
function lastAccount() {
  try { return localStorage.getItem(remembered) || "" } catch { return "" }
}

function Landscape() {
  return <div className="auth-art">
    <div className="auth-brand"><img src="/favicon.svg" alt="" />知行</div>
    <svg viewBox="0 0 460 600" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <defs>
        <radialGradient id="mist"><stop stopColor="#69dfc0" stopOpacity=".35"/><stop offset="1" stopColor="#286158" stopOpacity="0"/></radialGradient>
        <linearGradient id="dawn" x2="0" y2="1"><stop stopColor="#effff0"/><stop offset="1" stopColor="#89d8bd"/></linearGradient>
      </defs>
      <circle cx="292" cy="330" r="267" fill="url(#mist)"/>
      <circle cx="292" cy="330" r="55" fill="url(#dawn)"/>
      {["M-10 354 Q42 371 123 321 T252 332 T470 294",
        "M-10 368 Q88 278 203 383 T470 333",
        "M-10 463 Q97 393 182 421 T347 389 T470 366",
        "M-10 417 Q92 376 206 467 T470 435",
        "M-10 580 Q129 455 250 513 T470 472"].map((path,i)=>
        <g key={path}>
          <path d={path+" V640 H-10Z"} fill={["#285750","#1c413f","#143534","#102a2c","#0b2023"][i]}/>
          {Array.from({length:42},(_,j)=><path key={j} d={path} fill="none" stroke="#80dac1"
            strokeWidth=".8" opacity={.58/(1+j*.13)} transform={`translate(0 ${j*4}) skewX(${j*.19})`}/>)}
        </g>)}
    </svg>
    <div className="auth-motto">想清楚，<br/>做出来。</div>
  </div>
}

function Secret({label,value,on,creating=false}:{label:string;value:string;on:(s:string)=>void;creating?:boolean}) {
  const [show,toggle] = useState(false)
  return <div className="auth-field">
    <KeyRound size={18}/>
    <input aria-label={label} placeholder={label} required type={show?"text":"password"}
      autoComplete={creating?"new-password":"current-password"} value={value} onChange={e=>on(e.target.value)}/>
    <button type="button" aria-label={(show?"隐藏":"显示")+label} onClick={()=>toggle(!show)}>
      {show?<EyeOff size={18}/>:<Eye size={18}/>}
    </button>
  </div>
}

function Gate({start}:{start:(s:Session)=>void}) {
  const [creating,setCreating]=useState(false)
  const [mode,modeTo]=useState(server?"sync":"local")
  const [secret,secretTo]=useState("")
  const [copy,copyTo]=useState(false)
  const [full,setFull]=useState(false)
  const [trust,setTrust]=useState(!!quick)
  const [name,setName]=useState(lastAccount)
  const shortcut=mode==="sync" && !creating && trust && quick?.name===name.trim()
  const [remember,setRemember]=useState(!!name)
  const [password,setPassword]=useState("")
  const [repeat,setRepeat]=useState("")
  const [legacy,setLegacy]=useState(false)
  const [source,setSource]=useState("empty")
  const [old,setOld]=useState("")
  const [file,setFile]=useState<File>()
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState("")
  const [notice,setNotice]=useState("")
  useEffect(()=>{
    browserStore.read().then(raw=>setLegacy(!!raw)).catch(()=>setError("本机存储不可用，请使用常规浏览器窗口。"))
  },[])
  function switchMode(create:boolean,from="empty"){
    setCreating(create)
    setSource(from)
    setError("")
    setNotice("")
    setPassword("")
    setRepeat("")
    setOld("")
    setFile(undefined)
    secretTo("")
    copyTo(false)
    setFull(false)
  }
  async function submit(e:FormEvent){
    e.preventDefault()
    if(busy)return
    setError("")
    setNotice("")
    setBusy(true)
    try {
      if(creating){
        if(password!==repeat)throw Error("两次密码不一致。")
        if(source==="file" && !file)throw Error("请选择加密备份。")
        if(mode==="sync") await signUp(name,password,secret)
        else await register(name,password,source==="empty"?undefined:{password:old,file:source==="file"?file:undefined})
        switchMode(false)
        setNotice("注册成功，请输入新密码登录。")
      }else{
        const phrase=shortcut && quick ? (await unlock(quick.raw,password).catch(()=>{
          throw Error("登录密码错误，或请取消快捷登录并重新输入口令。")
        })).data : secret
        const session:Session=mode==="local" ? await login(name,password)
          : await connect(name,password,phrase,mode==="offline",copy && file ? {file,password:old,full}:undefined)
        if(session.link && trust && !shortcut)
          quick={name:name.trim(),raw:await seal(phrase,await derive(password))}
        try {
          if(remember)localStorage.setItem(remembered,name.trim())
          else localStorage.removeItem(remembered)
        } catch { /* 记住账号不是解锁的必要条件 */ }
        start(session)
      }
    }catch(e){
      setError(safeMessage(e,e instanceof Error && e.name==="Error"?e.message:"操作未完成，请检查浏览器存储权限。"))
    }finally{setBusy(false)}
  }
  return <main className="auth-page">
    <div className="auth-shell">
      <Landscape/>
      <div className="auth-side">
        <form onSubmit={submit} key={String(creating)}>
          <fieldset disabled={busy}>
            {server && <select aria-label="账号模式" value={mode} onChange={e=>{modeTo(e.target.value);switchMode(false)}}>
              <option value="sync">档案同步 · {role==="phone"?"已配对 · 登录电脑端同一账号":role==="desktop"?"电脑端":"本机测试"}</option>
              <option value="offline">离线解锁同步副本</option>
              <option value="local">仅本机账号</option>
            </select>}
            <div className="auth-tabs">
              <button type="button" aria-pressed={!creating} onClick={()=>creating&&switchMode(false)}>登录</button>
              {mode!=="offline" && <button type="button" aria-pressed={creating} onClick={()=>!creating&&switchMode(true)}>注册</button>}
            </div>
            <div className="auth-field">
              <UserRound size={18}/>
              <input required aria-label="账号" placeholder="账号" autoComplete="username"
                value={name} onChange={e=>setName(e.target.value)} />
            </div>
            {mode!=="offline" && <Secret label={creating?"设置密码（至少 10 位）":"密码"} value={password} on={setPassword} creating={creating}/>}
            {mode!=="local" && <>
              {!shortcut && <Secret label="同步口令" value={secret} on={secretTo} creating={creating}/>}
              {creating && <small>另设至少 10 位同步口令，两端一致，不可找回。</small>}
              {!creating && mode==="sync" && <>
                <label className="rowcheck"><input type="checkbox" checked={trust} onChange={e=>{
                  setTrust(e.target.checked)
                  if(!e.target.checked) quick=undefined
                }}/>本页快捷登录 · 锁定后只需登录密码</label>
                <label className="rowcheck"><input type="checkbox" checked={copy} onChange={e=>{copyTo(e.target.checked);setFull(false)}}/>首次登录迁入加密备份</label>
                {copy && <><input type="file" required accept=".json" onChange={e=>setFile(e.target.files?.[0])}/>
                  <select aria-label="迁入范围" value={full?"full":"plans"} onChange={e=>setFull(e.target.value==="full")}>
                    <option value="plans">仅目标和行动</option><option value="full">全部记录和个人资料，并开启完整同步</option>
                  </select>
                  <Secret label="原备份密码" value={old} on={setOld}/></>}
              </>}
            </>}
            {creating ? <>
              <Secret label="确认密码" value={repeat} on={setRepeat} creating/>
              {mode==="local" && <select aria-label="初始数据" value={source} onChange={e=>{setSource(e.target.value);setFile(undefined);setOld("");setError("")}}>
                <option value="empty">从空白开始</option>
                {legacy && <option value="legacy">复制本机旧档案</option>}
                <option value="file">从加密备份导入</option>
              </select>}
              {source==="file" && <input type="file" required aria-label="加密备份" accept=".json,application/json"
                onChange={e=>setFile(e.target.files?.[0])}/>}
              {source!=="empty" && <Secret key={source} label={source==="file"?"原备份密码":"原档案密码"} value={old} on={setOld}/>}
              <small>密码无法找回，请妥善保管并定期备份。</small>
            </> : <div className="auth-options">
              <label><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/>记住账号</label>
              {mode==="local" && <button type="button" onClick={()=>switchMode(true,legacy?"legacy":"file")}>{legacy?"绑定本机旧档案":"用旧备份注册"}</button>}
            </div>}
            {notice && <small role="status">{notice}</small>}
            {error && <div role="alert" className="error">{error}</div>}
            <button className="auth-submit" type="submit">{busy?"处理中…":creating?"注册账号":"登录"}<ArrowRight size={18}/></button>
          </fieldset>
        </form>
        {role==="desktop" && <a className="more" href="/devices" target="_blank" rel="noopener">连接手机 · 设备配对</a>}
        <small className="auth-local"><ShieldCheck size={15}/>{mode==="sync"?"同步范围可在设置中调整 · 仅用虚构数据":mode==="offline"?"本机副本 · 联网登录后同步":"本机加密保存 · 不跨设备同步"}</small>
      </div>
    </div>
  </main>
}
function App(){
  const [session,set]=useState<Session|null>(null)
  return session?<Journal initial={session} leave={()=>{if(session.link) void logout(session.link);set(null)}}/>:<Gate start={set}/>
}
document.documentElement.style.setProperty("--green", BRAND_COLOR)
document.title = APP_NAME + " · 本地版"
if (server && "serviceWorker" in navigator) {
  navigator.serviceWorker.addEventListener("message",event=>{
    if (event.data==="zx-review") window.dispatchEvent(new Event("zx-review"))
  })
}
window.addEventListener("zx-review",()=>{
  if (document.querySelector(".auth-submit")) location.hash="daily"
})
createRoot(document.getElementById("root")!).render(<App />)
