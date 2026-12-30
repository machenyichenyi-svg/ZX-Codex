import { LOCK_MINUTES, isPhoneApp } from "./config"
import { useEffect, useState, FormEvent } from "react"
import {
  KeyRound,
  LockKeyhole,
  LogOut,
  ChevronRight,
  Download,
  Upload,
  ShieldCheck,
  UserRoundPen,
} from "lucide-react"
import { Book, today } from "./model"
import { openArchive, readArchiveFile, safeMessage, type Store, type Snapshot } from "./storage"
import { derive, seal } from "./vault"
import { useApp, Modal } from "./ui"
import { revokeOthers, trash, restorePlan, type Link } from "./sync"
import { AccountPanel, Policies } from "./security"
type Mode = "main" | "protect" | "export" | "import"
export function Settings({store,link,raw}: {store: Store | null;link?:Link;raw:string}) {
  const role=document.querySelector<HTMLMetaElement>('meta[name="zx-sync"]')?.content
  const [deleted,showDeleted]=useState<Awaited<ReturnType<typeof trash>>>()
  const { book, save, secret, lock, storage, fileLabel, pop, error, busy } = useApp()
  const [history, list] = useState<Snapshot[] | null>(null)
  const [selected, select] = useState(0)
  const [lowSpace, warn] = useState(false)
  useEffect(() => {
    if (store?.type !== "browser") return
    navigator.storage?.estimate?.().then(({usage, quota}) => {
      if (quota !== undefined && usage !== undefined)
        warn(quota - usage < 2 * Math.max(1024 * 1024, JSON.stringify(book).length))
    }).catch(() => {}) // 估算不可用时仍以写入事务结果为准。
  }, [store, book])
  const [mode, set] = useState<Mode>("main"),
    [working, work] = useState(false),
    [err, fault] = useState(""),
    [pw, password] = useState(""),
    [repeat, retype] = useState(""),
    [file, choose] = useState<File | null>(null),
    [incoming, stage] = useState<Book | null>(null),
    [sure, agree] = useState(false),
    [done, note] = useState("")
  function go(v: Mode) {
    list(null)
    select(0)
    set(v)
    fault("")
    password("")
    retype("")
    choose(null)
    stage(null)
    agree(false)
    note("")
  }
  const action = async (e: FormEvent) => {
    e.preventDefault()
    if (!crypto.subtle) {
      fault("请在支持本地加密的浏览器中打开。")
      return
    }
    if (mode !== "import" && (pw.length < 10 || !pw.trim() || pw !== repeat)) {
      fault("请使用至少 10 个字符，两次输入需一致。")
      return
    }
    work(true)
    fault("")
    try {
      if (mode === "export") {
        const raw = await seal(JSON.stringify({...book,sync:undefined}), await derive(pw))
        if (window.zhixingSaveEncrypted) {
          await window.zhixingSaveEncrypted(raw, "知行备份-" + today() + "-" + Date.now() + ".json")
          go("main")
          note("请确认已将加密备份另存到自己保管的位置。")
          return
        }
        const url = URL.createObjectURL(new Blob([raw], { type: "application/json" }))
        const a = document.createElement("a")
        a.href = url
        a.download = "知行备份-" + today() + ".json"
        document.body.appendChild(a)
        a.click()
        a.remove()
        setTimeout(() => URL.revokeObjectURL(url), 15000)
        go("main")
        note("加密备份已生成，请确认下载完成并保管好备份密码。")
      }
      if (mode === "import") {
        if (!incoming) {
          const raw = history && store?.snapshot
            ? await store.snapshot(history[selected])
            : file && await readArchiveFile(file)
          if (!raw) throw Error()
          stage((await openArchive(raw, pw, true)).book)
          password("")
        } else if (sure) {
          if (
            await save(
              {
                ...incoming,
                sync:book.sync,
                receipts: Array.from(
                  new Set([...(book.receipts || []), ...(incoming.receipts || [])]),
                ),
              },
              "已恢复备份",
            )
          )
            pop(null)
        }
      }
      if (mode === "protect") {
        if (await save(book, "已启用档案密码", await derive(pw))) pop(null)
      }
    } catch (e) {
      fault(
        mode === "import"
          ? safeMessage(e, "无法读取备份。请重新选择文件，现有记录没有变动。")
          : "未能完成操作。若取消了文件选择，请重新导出。",
      )
    } finally {
      work(false)
    }
  }
  const title = {
    main: "设置与备份",
    export: "导出加密备份",
    import: history ? "历史快照" : "恢复备份",
    protect: secret ? "修改登录密码" : "启用档案密码",
  }[mode]
  const disabled = working || busy
  async function security(action:()=>Promise<void>) {
    work(true)
    fault("")
    note("")
    try { await action() }
    catch(e) { fault(e instanceof Error && e.name==="Error" ? e.message : "操作未完成，请检查连接后重试。") }
    finally { work(false) }
  }
  return (
    <Modal title={title} small>
      {mode === "main" ? (
        <div className="content settings">
          <div className="privacy-box">
            <ShieldCheck size={24} />
            <div>
              <h3>
                {storage === "file"
                  ? "本地加密文件"
                  : secret
                    ? isPhoneApp
                      ? "本机档案"
                      : book.sync ? fileLabel : "本机账号 · " + fileLabel
                    : "示例档案"}
              </h3>
              <p>
                {storage === "file"
                  ? "保存时需允许编辑「" + fileLabel + "」。请另外保留备份。"
                  : book.sync
                    ? book.sync.full ? "完整同步已开启。关闭后仅同步目标和行动，不删除已有副本。" : "当前仅同步目标和行动。完整同步需在各设备分别开启。"
                  : secret && isPhoneApp
                    ? "仅保存在当前应用中。清理应用或卸载前请另存一份加密备份。"
                    : secret
                      ? "仅保存在此地址和浏览器中。清理缓存或更换地址可能丢失数据，请导出加密备份。"
                      : "仅用虚构数据体验，退出即清空。正式档案支持密码设置、加密备份和恢复。"}
              </p>
            </div>
          </div>

          {role==="desktop" && <a className="more" href="/devices" target="_blank" rel="noopener">连接手机 · 管理配对</a>}
          {role && <button disabled={disabled} onClick={()=>security(async()=>{
            const res=await fetch("/health",{cache:"no-store",signal:AbortSignal.timeout(5000)})
            if(res.status===403) return fault("配对已失效，请刷新并重新配对。")
            if(!res.ok || (await res.json()).status!=="ok") return fault(role==="cloud"?"云端连接失败，请稍后重试。":"服务不可用，请检查电脑端。")
            note(role==="phone"?"HTTPS 配对有效，数据库连接正常。":"同步服务与数据库连接正常。")
          })}><ShieldCheck/>检测连接<ChevronRight/></button>}
          {link && <>
            <button disabled={disabled} onClick={()=>security(async()=>{
              if(!book.sync) return
              const full=!book.sync.full
              if(!confirm(full ? "将合并并加密同步本机的健康、财务、随笔、联系人、技能、简历、复盘、个人资料及提醒时间，仅使用虚构数据。确认开启？" : "仅保留目标和行动同步？已有数据不会清除。")) return
              if(await save({...book,sync:{...book.sync,full}},"同步范围已更新")) pop(null)
            })}><ShieldCheck/>{book.sync?.full?"关闭完整同步":"开启完整同步"}<ChevronRight/></button>
            <button disabled={disabled} onClick={()=>security(async()=>{
              if(!confirm("退出其他设备的同步登录？不会删除其本地副本。")) return
              await revokeOthers(link)
              note("已撤销其他设备的同步登录。")
            })}><LogOut/>退出其他设备<ChevronRight/></button>
            <button disabled={disabled} onClick={()=>security(async()=>{
              showDeleted(deleted ? undefined : await trash(link,book.sync?.full))
            })}><ShieldCheck/>同步回收站<ChevronRight/></button>
            {deleted && <div className="stack">
              <small>{deleted.length ? "近 30 天，最多显示最近 50 条。仅恢复所选记录。" : "暂无可恢复的同步记录。"}</small>
              {deleted.map(entry=><button key={entry.id} disabled={disabled} onClick={()=>security(async()=>{
                if(!confirm("恢复「"+entry.row.title+"」并同步至其他设备？")) return
                await restorePlan(link,entry)
                showDeleted(deleted.filter(x=>x.id!==entry.id))
                note("已恢复到服务器，关闭设置后同步。")
              })}>{entry.row.day} · {entry.row.title} · 恢复</button>)}
            </div>}
          </>}
          <button onClick={() => pop({ type: "profile" })}>
            <UserRoundPen />
            个人资料
            <ChevronRight />
          </button>
          {secret && (
            <>
              {!book.sync && <button onClick={() => go("protect")}>
                <KeyRound />
                {secret ? "修改登录密码" : "启用档案密码"}
                <ChevronRight />
              </button>}
              {secret && (
                <button onClick={lock}>
                  <LockKeyhole />
                  立即锁定
                  <ChevronRight />
                </button>
              )}
              <button onClick={() => go("export")}>
                <Download />
                导出加密备份
                <ChevronRight />
              </button>
              <button onClick={() => go("import")}>
                <Upload />
                从备份恢复
                <ChevronRight />
              </button>
              {store?.history && <button disabled={disabled} onClick={async () => {
                work(true)
                try {
                  const items = await store.history!()
                  if (!items.length) return note("暂无快照。下次保存时会保留修改前的档案。")
                  go("import")
                  list(items)
                } catch { fault("读取快照失败，请重试。") }
                finally { work(false) }
              }}>
                <ShieldCheck />历史快照<ChevronRight />
              </button>}
            </>
          )}
          {store && (link || store.erase) && <AccountPanel link={link} store={store} raw={raw} onExport={()=>go("export")}/>}
          <Policies/>
          <p className="hint">
            当前共 {book.rows.length} 条记录。
            {secret
              ? "已启用密码。闲置 " +
                LOCK_MINUTES +
                " 分钟将锁定，未保存的修改会丢失。日期按北京时间显示。"
              : ""}
          </p>
          {lowSpace && <p className="error" role="alert">预计可用空间较少，请先导出加密备份并释放空间。不要清除本站数据。</p>}
          {done && <p className="notice">{done}</p>}
          {err && <p className="error" role="alert">{err}</p>}
          {!secret && (
            <button onClick={lock}>
              <LogOut />
              退出示例
            </button>
          )}
        </div>
      ) : (
        <form onSubmit={action}>
          <div className="content stack">
            {mode === "protect" && (
              <p className="notice">
                设置后，当前档案会在浏览器中加密后保存。下次打开请使用新密码。请妥善保管，忘记后无法找回。建议先单独导出一份备份。
              </p>
            )}
            {mode === "export" && (
              <p className="notice">
                为这份备份设置独立密码，忘记后无法恢复该文件。
                {isPhoneApp ? "请在系统菜单中选择你自己的存储位置，勿发给他人。" : ""}
              </p>
            )}
            {history && !incoming && <label>选择快照（最近 5 次保存前及迁移原件）
              <select disabled={disabled} value={selected} onChange={e=>select(Number(e.target.value))}>
                {history.map((item,i)=><option key={item.id} value={i}>
                  {item.original ? "迁移原件 · " : ""}{new Date(item.time).toLocaleString()}
                </option>)}
              </select>
            </label>}
            {mode === "import" && !history && !incoming && (
              <label>
                选择知行备份文件
                <input
                  type="file"
                  disabled={disabled}
                  accept=".json,application/json"
                  required
                  onChange={(e) => choose(e.target.files?.[0] || null)}
                />
              </label>
            )}
            {!incoming && (
              <label>
                {history ? (book.sync ? "同步口令" : "快照生成时的登录密码") : mode === "protect" ? "新档案密码" : "备份密码"}
                <input
                  autoComplete={mode === "import" ? "current-password" : "new-password"}
                  type="password"
                  value={pw}
                  onChange={(e) => password(e.target.value)}
                  required
                  placeholder={history ? (book.sync ? "输入同步口令" : "改密前的快照需用旧密码") : mode === "import" ? "输入导出时设置的密码" : "至少 10 个字符"}
                />
              </label>
            )}
            {mode !== "import" && (
              <label>
                再输入一次
                <input
                  type="password"
                  autoComplete="new-password"
                  value={repeat}
                  onChange={(e) => retype(e.target.value)}
                  required
                />
              </label>
            )}
            {incoming && (
              <>
                <div className="notice">
                  将用「{incoming.profile.name || "未命名档案"}」的 {incoming.rows.length}{" "}
                  条记录替换当前的 {book.rows.length}{" "}
                  条记录及个人资料，保留当前登录密码。请先另存备份。
                  {book.sync && "同步范围内的替换、删除也会同步至其他设备。"}
                </div>
                <label className="rowcheck">
                  <input
                    type="checkbox"
                    checked={sure}
                    onChange={(e) => agree(e.target.checked)}
                    required
                  />
                  已确认要替换当前档案
                </label>
              </>
            )}
            {(err || error) && (
              <p className="error" role="alert">
                {err || error}
              </p>
            )}
          </div>
          <div className="dialog-foot">
            <button
              type="button"
              className="outline"
              onClick={() => go("main")}
              disabled={disabled}
            >
              返回
            </button>
            <button
              className={incoming ? "danger" : "primary"}
              disabled={disabled || (!!incoming && !sure)}
            >
              {disabled
                ? "处理中…"
                : mode === "import"
                  ? incoming
                    ? "确认替换"
                    : history ? "检查快照" : "检查备份"
                  : mode === "protect"
                    ? "保存密码"
                    : isPhoneApp
                      ? "另存加密备份"
                      : "下载备份"}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
