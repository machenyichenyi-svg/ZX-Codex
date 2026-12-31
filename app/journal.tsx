import { clock } from "./planner"
import { retryDelay, connectionError, syncDelay } from "./reconnect"
import { DailyAlert, DailyReview } from "./reminder-ui"
import { exchange, type Choice, type Conflict } from "./sync"
import { useState, useRef, useEffect, useCallback } from "react"
import { TrainingWeek } from "./training-ui"
import {
  LayoutDashboard,
  MessagesSquare,
  PanelLeft,
  History,
  Search,
  Menu,
  Settings,
  LockKeyhole,
  NotebookPen,
  Wallet,
  HeartPulse,
  UsersRound,
  Layers3,
  BookOpenCheck,
  Plus,
  CheckCircle2,
  Ellipsis,
  Target,
  ScanText,
} from "lucide-react"
import { type Book, type Field, type Kind, type Item, today, draft, insert } from "./model"
import type { Key } from "./vault"
import { State, pages, Quick, Find, Day, verbs, type Page, type Layer } from "./ui"
import { Capture } from "./capture"
import { Quick as QuickChat, QuickButton } from "./quick"
import { FocusSettings } from "./focus"
import { Coach, Habits, Retry } from "./coach-ui"
import { Growth } from "./growth"
import { Assistant, Experiment, MemoryForm } from "./assistant-ui"
import { isMemory, isTrial } from "./assistant"
import { type Session, persist, safeMessage } from "./storage"
import { APP_NAME, LOCK_MINUTES, isPhoneApp } from "./config"
import { AchievementEditor } from "./progress-ui"
import { Home, Stream } from "./home"
import { Profile, Editor, Detail } from "./forms"
import { Goals, People, Skills, Resume, HealthMoney } from "./sections"
import { Settings as Preferences } from "./settings"
const sets: [string, Page[]][] = [
  ["", ["home", "stream"]],
  ["个人档案", ["body", "money", "note", "person", "skill"]],
  ["成长与规划", ["review", "goal"]],
]
const glyph = {
  home: LayoutDashboard,
  stream: History,
  body: HeartPulse,
  money: Wallet,
  note: NotebookPen,
  person: UsersRound,
  skill: Layers3,
  review: BookOpenCheck,
  goal: Target,
}
const hashPage = () => (Object.keys(pages).find((k) => location.hash === "#" + k) as Page) || "home"
export default function Journal({ initial, leave }: { initial: Session; leave: () => void }) {
  const [session, update] = useState(initial)
  const book = session.book,
    demo = !session.store
  const [busy, working] = useState(false),
    [error, fault] = useState("")
  const [notice, notify] = useState(""),
    [page, nav] = useState<Page>(hashPage),
    [layer, put] = useState<Layer | null>(null),
    [hide, hidden] = useState(true),
    [collapsed, collapse] = useState(false),
    [drawer, show] = useState(false),
    [now, stamp] = useState(() => today())
  const [, refreshMinute] = useState(new Date().getMinutes())
  const wait = useRef(false),
    idle = useRef(Date.now())
  const [status, setStatus] = useState("等待同步")
  const [alertLogin,alertState]=useState(!!initial.link?.securityNotice)
  useEffect(()=>{
    const warn=()=>alertState(true), clear=()=>alertState(false)
    window.addEventListener("zx-security",warn)
    window.addEventListener("zx-ack",clear)
    return ()=>{
      window.removeEventListener("zx-security",warn)
      window.removeEventListener("zx-ack",clear)
    }
  },[])
  const [conflict, setConflict] = useState<Conflict>()
  const [reviewRequested,requestReview] = useState(false)
  useEffect(()=>{
    const request=()=>requestReview(true)
    window.addEventListener("zx-review",request)
    return ()=>window.removeEventListener("zx-review",request)
  },[])
  useEffect(()=>{
    if (!reviewRequested || busy || (layer && layer.type!=="daily")) return
    requestReview(false)
    show(false)
    put({type:"daily"})
  },[reviewRequested,busy,layer])
  const [retry, refreshSync] = useState(0)
  const decision = useRef<Choice | undefined>(undefined)
  const syncing = useRef(false)
  const failures = useRef(0)
  const lastSync = useRef<{session:Session;at:number;retry:number}|undefined>(undefined)
  const pendingSettings = useRef(false)
  useEffect(()=>{
    if (!session.link || layer || conflict) return
    const link=session.link
    const last=lastSync.current
    let pending=last?.session!==session || !!decision.current
    let stopped=false
    let timer:number
    function schedule(ms:number) {
      clearTimeout(timer)
      if (!stopped && (!document.hidden || pending)) timer=window.setTimeout(run,ms)
    }
    function offline() {
      setStatus("网络已断开 · 本机保留修改，联网后自动同步")
      schedule(3000)
    }
    function resume() {
      if (!document.hidden) schedule(100)
      else if (!pending) clearTimeout(timer)
    }
    async function run() {
      if (stopped) return
      if (wait.current) return schedule(1000)
      // 即使系统报告无互联网，专用 Wi-Fi 内仍可能连到电脑。
      syncing.current=true
      wait.current=true
      working(true)
      setStatus("同步中…")
      try {
        if (await session.store?.read()!==session.raw) throw Error("其他窗口已修改档案，请锁定后重新登录。")
        const result=await exchange(session.book,link,decision.current,()=>stopped)
        if(stopped) return
        const latest=result.book===session.book ? session : await persist(session,result.book)
        if (latest!==session) update(latest)
        pending=false
        lastSync.current={session:latest,at:performance.now(),retry}
        decision.current=undefined
        failures.current=0
        setConflict(result.conflict)
        setStatus(result.conflict?"有修改冲突":result.book.sync?.full?"完整档案已同步":"目标与行动已同步")
      } catch(e) {
        if (connectionError(e)) {
          failures.current++
          setStatus("连接中断 · 已保留本机副本，"+retryDelay(failures.current)/1000+" 秒后重试")
        } else setStatus(safeMessage(e,e instanceof Error && e.name==="Error" ? e.message : "同步未完成，保留本机副本，稍后重试"))
      } finally {
        schedule(retryDelay(failures.current))
        syncing.current=false
        wait.current=false
        working(false)
        if (pendingSettings.current) {
          pendingSettings.current=false
          if (!stopped) pop({type:"settings"})
        }
      }
    }
    const delay=syncDelay(document.hidden,pending,last?.retry!==retry,performance.now()-(last?.at??0))
    if (delay!==null) schedule(delay)
    window.addEventListener("online",resume)
    window.addEventListener("offline",offline)
    window.addEventListener("focus",resume)
    document.addEventListener("visibilitychange",resume)
    return ()=>{
      stopped=true
      clearTimeout(timer)
      window.removeEventListener("online",resume)
      window.removeEventListener("offline",offline)
      window.removeEventListener("focus",resume)
      document.removeEventListener("visibilitychange",resume)
    }
  },[session,layer,conflict,retry])
  const pop = (x: Layer | null) => {
    if (syncing.current && x?.type==="settings") pendingSettings.current=true
    if (wait.current) return
    show(false)
    fault("")
    put(x)
  }
  const lock = useCallback(() => {
    if (!wait.current || syncing.current) leave()
  }, [leave])
  useEffect(() => {
    const onRoute = () => {
      nav(hashPage())
      show(false)
      window.scrollTo(0, 0)
      if (location.hash === "#daily") {
        put({type:"daily"})
        history.replaceState(null,"",location.href.split("#")[0])
      } else if (location.hash === "#capture") {
        put({ type: "capture" })
        history.replaceState(null, "", location.href.split("#")[0])
      } else put(null)
    }
    onRoute()
    window.addEventListener("hashchange", onRoute)
    return () => window.removeEventListener("hashchange", onRoute)
  }, [])
  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => notify(""), 2600)
    return () => clearTimeout(timer)
  }, [notice])
  useEffect(() => {
    function checkIdle() {
      if (Date.now() - idle.current >= LOCK_MINUTES * 60000) {
        lock()
        return true
      }
      return false
    }
    const heartbeat = () => {
      if (!checkIdle()) idle.current = Date.now()
    }
    const close = () => {
      hidden(true)
      leave()
    }
    const refresh = () => {
      stamp(today())
      refreshMinute(new Date().getMinutes())
      checkIdle()
    }
    const shortcut = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault()
        if (!layer) pop({ type: "search" })
      }
      if (e.key === "Escape") show(false)
    }
    const events = ["keydown", "pointerdown", "mousemove", "touchstart", "scroll"]
    events.forEach((t) => window.addEventListener(t, heartbeat, { passive: true }))
    window.addEventListener("keydown", shortcut)
    window.addEventListener("pagehide", close)
    document.addEventListener("visibilitychange", refresh)
    const timer = setInterval(refresh, 5000)
    return () => {
      events.forEach((t) => window.removeEventListener(t, heartbeat))
      window.removeEventListener("keydown", shortcut)
      window.removeEventListener("pagehide", close)
      document.removeEventListener("visibilitychange", refresh)
      clearInterval(timer)
    }
  }, [layer, lock, leave])
  const save = async (b: Book, msg = "已保存", pass: Key | null = session.key) => {
    if (wait.current) return false
    wait.current = true
    working(true)
    fault("")
    try {
      const latest = await persist(session, b, pass)
      if (session.book.sync?.full!==b.sync?.full) {
        setConflict(undefined)
        decision.current=undefined
      }
      if(session.link) setStatus("本机已保存，等待同步")
      update(latest)
      notify(demo ? "已更新示例，退出后清空" : msg)
      idle.current = Date.now()
      return true
    } catch (e) {
      fault(safeMessage(e, "未能保存。请检查写入权限与磁盘空间，复制未保存的内容后重试。"))
      return false
    } finally {
      working(false)
      wait.current = false
    }
  }
  const go = (p: Page) => {
    if (wait.current) return
    pop(null)
    nav(p)
    location.hash = p
    window.scrollTo(0, 0)
  }
  const edit = (v: Item) => isTrial(v)?pop({type:"trial",id:v.id}):pop({ type: "edit", draft: v })
  const add = (kind: Kind, init: Field = {}, day = now) => edit(draft(kind, day, init))
  const view = (r: Item) => pop({ type: "detail", id: r.id })
  const mask = () => hidden(!hide)
  const toggle = (r: Item) => {
    save(
      insert(book, { ...r, doneOn: r.doneOn ? "" : now, doneTime: r.doneOn ? "" : clock() }, [], now),
      r.doneOn ? "已移回待办" : "已完成计划",
    )
  }
  const chosen = layer?.id ? book.rows.find((r) => r.id === layer.id) : undefined
  const all = page === "home" || page === "stream"
  return (
    <State.Provider
      value={{
        book,
        go,
        pop,
        add,
        edit,
        view,
        save,
        toggle,
        hide,
        mask,
        busy,
        secret: !demo,
        lock,
        storage: session.store?.type || "demo",
        fileLabel: session.store?.name || "",
        now,
        error,
      }}
    >
      <div className={"shell" + (collapsed ? " collapsed" : "") + (drawer ? " drawer" : "")}>
        {drawer && <button aria-label="关闭侧栏" className="veil" onClick={() => show(false)} />}
        <aside>
          <button className="brand" onClick={() => go("home")}>
            <img alt="" src="/favicon.svg" />
            <span>{APP_NAME}</span>
          </button>
          <nav>
            {sets.map(([name, links]) => (
              <div className="navset" key={name}>
                {name && <small>{name}</small>}
                {links.map((k) => {
                  const Icon = glyph[k]
                  return (
                    <button
                      key={k}
                      className={"navitem" + (page === k ? " current" : "")}
                      onClick={() => go(k)}
                      aria-current={page === k ? "page" : undefined}
                      title={pages[k]}
                    >
                      <Icon size={20} strokeWidth={1.8} />
                      <span>{pages[k]}</span>
                    </button>
                  )
                })}
              </div>
            ))}
          </nav>
          <div className="side-end">
            <button className="navitem" onClick={lock} title={demo ? "退出示例" : "锁定档案"}>
              <LockKeyhole size={19} />
              <span>{demo ? "退出示例" : "锁定档案"}</span>
            </button>
            <button
              className="navitem"
              title="设置与备份"
              onClick={() => pop({ type: "settings" })}
            >
              <Settings size={20} />
              <span>设置与备份</span>
            </button>
            <button
              className="account"
              title="编辑个人档案"
              onClick={() => pop({ type: "profile" })}
            >
              <div className="portrait">
                {(book.profile.nick || book.profile.name || "我").slice(-1)}
              </div>
              <div>
                <b>{book.profile.name || "我的档案"}</b>
                <small>
                  {demo
                    ? "体验示例"
                    : session.store?.type === "file"
                      ? "本地文件"
                      : isPhoneApp
                        ? "本机档案"
                        : session.store?.name}
                </small>
              </div>
              <Ellipsis size={19} />
            </button>
          </div>
        </aside>
        <main>
          <header>
            <div className="header-inner">
              <div className="head-left">
                <button
                  aria-label="切换侧栏"
                  className="ghost desktop"
                  onClick={() => collapse(!collapsed)}
                >
                  <PanelLeft size={20} />
                </button>
                <button className="ghost mobile" aria-label="打开导航" onClick={() => show(true)}>
                  <Menu size={22} />
                </button>
                <span className="vert" />
                <h2>{pages[page]}</h2>
              </div>
              <div className="tools">
                <button
                  className="qsearch"
                  onClick={() => pop({ type: "search" })}
                  aria-label="搜索档案"
                >
                  <Search size={17} />
                  <span>搜索档案</span>
                  <kbd>Ctrl K</kbd>
                </button>
                <button className="privacy" title={demo ? "退出示例" : "锁定档案"} onClick={lock}>
                  <LockKeyhole size={17} />
                  <span>{demo ? "退出示例" : "锁定档案"}</span>
                </button>
                <button
                  className="outline create"
                  aria-label={all ? "新建记录" : verbs[page as Kind]}
                  onClick={() => (all ? pop({ type: "create" }) : add(page as Kind))}
                >
                  <Plus size={19} strokeWidth={2.2} />
                  <span>{all ? "新建记录" : verbs[page as Kind]}</span>
                  <span className="short">{all ? "记录" : "新增"}</span>
                </button>
                <button className="primary open-capture" onClick={() => pop({ type: "capture" })}>
                  <ScanText size={17} />
                  长文录入
                </button>
              </div>
            </div>
          </header>
          <div className="body">
            {book.sync && <section className="panel sync-panel">
              {alertLogin && <p role="alert">检测到其他登录会话或近期密码错误。<button className="more" onClick={()=>pop({type:"settings"})}>检查登录设备</button></p>}
              <div className="actions">
                <span role="status">{session.link ? status : "离线副本 · 重新联网登录后同步"}</span>
                {session.link && !conflict && <button className="more" disabled={busy} onClick={()=>refreshSync(n=>n+1)}>立即同步</button>}
              </div>
              {conflict && <div className="stack">
                <strong>同一记录有两份修改，选择要保留的版本</strong>
                {(["local","remote"] as const).map(keep=>{
                  const row=conflict[keep]
                  const label=keep==="local"?"本机":"服务器"
                  return <div key={keep}>
                    <p>{label}：{row ? [row.title,row.day].filter(Boolean).join(" · ") : "已删除"}</p>
                    {row && <details><summary>查看字段详情</summary>
                      {Object.entries(row).filter(([k,v])=>k!=="id" && v).map(([k,v])=><p key={k}>{k}：{v}</p>)}
                    </details>}
                    <button className="soft" disabled={busy} onClick={()=>{
                      if(!confirm("保留"+label+"版本并同步到其他设备？")) return
                      decision.current={conflict,keep}
                      setConflict(undefined)
                    }}>保留{label}版本</button>
                  </div>
                })}
              </div>}
            </section>}
            {!demo && <DailyAlert blocked={!!layer || busy || drawer}/>}
            {demo && (
              <div className="demo-bar">
                <span>示例档案 · 退出后清空，请勿填写真实隐私</span>
                <button className="more" onClick={lock}>
                  退出示例
                </button>
              </div>
            )}
            {error && !layer && (
              <p className="error" role="alert">
                {error}
              </p>
            )}
            {page === "home" ? (
              <Home />
            ) : page === "stream" ? (
              <Stream />
            ) : page === "note" || page === "review" ? (
              <Stream key={page} kind={page} />
            ) : page === "body" || page === "money" ? (
              <HealthMoney key={page} kind={page} />
            ) : page === "goal" ? (
              <Goals />
            ) : page === "person" ? (
              <People />
            ) : (
              <Skills />
            )}
          </div>
        </main>
        <button className="assistant-launch primary" onClick={()=>pop({type:"assistant"})}><MessagesSquare size={18}/>问知行</button>
        <div className="phone-dock" role="navigation" aria-label="常用功能">
          <button aria-current={page==="home"?"page":undefined} onClick={()=>go("home")}><LayoutDashboard/>首页</button>
          <button aria-current={page==="goal"?"page":undefined} onClick={()=>go("goal")}><Target/>计划</button>
          <QuickButton/>
          <button onClick={()=>pop({type:"assistant"})}><MessagesSquare/>问知行</button>
          <button onClick={()=>show(true)}><Menu/>更多</button>
        </div>
        {notice && (
          <div className="toast" role="status">
            <CheckCircle2 size={19} />
            {notice}
          </div>
        )}
      </div>
      {layer?.type === "achievement" && <AchievementEditor />}
      {layer?.type === "daily" && <DailyReview />}
      {layer?.type === "capture" && <Capture initial={layer.text}/>}
      {layer?.type === "focus" && <FocusSettings/>}
      {layer?.type === "coach" && <Coach initial={layer.day||now} onScheduled={layer.onScheduled}/>}
      {layer?.type === "retry" && <Retry onScheduled={layer.onScheduled}/>}
      {layer?.type === "growth" && <Growth/>}
      {layer?.type === "assistant" && <Assistant/>}
      {layer?.type === "trial" && <Experiment initial={layer.id}/>}
      {layer?.type === "habits" && <Habits/>}
      {(layer?.type === "quick" || layer?.type === "voice") && <QuickChat voice={layer.type==="voice"} day={layer.day} token={session.link?.token} initial={layer.text}/>}
      {layer?.type === "training" && chosen && <TrainingWeek goal={chosen} />}
      {layer?.type === "create" && <Quick day={layer.day} />}
      {layer?.type === "search" && <Find />}
      {layer?.type === "profile" && <Profile />}
      {layer?.type === "day" && <Day day={layer.day!} />}
      {layer?.type === "resume" && <Resume />}
      {layer?.type === "settings" && <Preferences store={session.store} link={session.link} raw={session.raw} />}
      {layer?.type === "detail" && chosen && <Detail key={chosen.id} r={chosen} />}
      {layer?.type === "edit" && layer.draft && (isMemory(layer.draft)
        ? <MemoryForm original={layer.draft}/> : <Editor original={layer.draft} />)}
    </State.Provider>
  )
}
