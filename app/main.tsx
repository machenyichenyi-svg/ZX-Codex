import { useState, type FormEvent } from "react"
import { createRoot } from "react-dom/client"
import {
  LockKeyhole,
  FolderOpen,
  FilePlus2,
  Monitor,
  ChevronRight,
  ArrowLeft,
  HardDrive,
  FlaskConical,
} from "lucide-react"
import { APP_NAME, BRAND_COLOR, isPhoneApp } from "./config"
import { preview } from "./demo"
import Journal from "./journal"
import {
  type Store,
  type Session,
  canPick,
  pickNew,
  pickExisting,
  newVault,
  importBackup,
  readVault,
  browserStore,
  safeMessage,
} from "./storage"

const quickKey = "zhixing.quickBrowser"
function quickStore() {
  try {
    return localStorage.getItem(quickKey) === "yes" ? browserStore : null
  } catch {
    return null
  }
}
type Choice = "start" | "newfile" | "newbrowser" | "unlock" | "import"
function Gate({ last, start }: { last: Store | null; start: (s: Session) => void }) {
  const [store, select] = useState<Store | null>(last)
  const [mode, go] = useState<Choice>(last ? "unlock" : "start")
  const [backup, setBackup] = useState<File>()
  const importing = mode === "import"
  const [password, pw] = useState(""),
    [repeat, pw2] = useState(""),
    [busy, work] = useState(false),
    [error, issue] = useState("")
  const file = !isPhoneApp && canPick(),
    cryptoOK = !!globalThis.crypto?.subtle
  const creating = mode === "newfile" || mode === "newbrowser"
  function reset(m: Choice) {
    setBackup(undefined)
    issue("")
    pw("")
    pw2("")
    go(m)
  }
  async function choose(browser: boolean) {
    work(true)
    issue("")
    try {
      if (browser) {
        select(browserStore)
        reset((await browserStore.read()) ? "unlock" : "newbrowser")
      } else {
        const f = await pickExisting()
        select(f)
        reset("unlock")
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        issue(
          browser
            ? "此环境无法使用浏览器存储，请换用常规窗口，或使用文件模式。"
            : "没能读取文件。请在独立的 Edge 或 Chrome 窗口打开并授予访问权限。",
        )
    } finally {
      work(false)
    }
  }
  async function enter(event: FormEvent) {
    event.preventDefault()
    if (busy) return
    if (creating && (password.length < 10 || !password.trim() || repeat !== password)) {
      issue("请设置至少 10 个字符的密码，两次输入要一致。")
      return
    }
    work(true)
    issue("")
    try {
      if (importing && backup) {
        const session = await importBackup(backup, password)
        try {
          localStorage.setItem(quickKey, "yes")
        } catch {
          // 无法记住入口时仍可以手动选择浏览器档案。
        }
        start(session)
      } else if (creating) {
        const st = mode === "newfile" ? await pickNew() : browserStore
        start(await newVault(st, password))
      } else if (store) {
        start(await readVault(store, password))
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError")
        issue(
          safeMessage(
            e,
            importing ? "未能导入，请检查文件读取权限和浏览器存储空间。" : creating
              ? "未能创建。请换一个允许写入的文件夹和新文件名，或改用浏览器档案。"
              : "无法解锁。请检查文件和密码，确认文件未被移动或损坏。",
          ),
        )
    } finally {
      work(false)
    }
  }
  return (
    <main className="entry">
      <div className="entry-box">
        <div className="entry-heading">
          <img src="/favicon.svg" alt="" />
          {APP_NAME}
          <small>本地版</small>
        </div>
        {mode === "start" ? (
          <>
            <h1>打开我的档案</h1>
            <p>记录生活，回顾进展，安排下一步。</p>
            <div className="entry-actions">
              {cryptoOK && !isPhoneApp && (
                <button className="outline" disabled={busy} onClick={() => reset("import")}>
                  <FolderOpen size={19} />从备份建立浏览器档案
                </button>
              )}
              {cryptoOK && file && (
                <>
                  <button disabled={busy} className="primary" onClick={() => choose(false)}>
                    <FolderOpen size={19} />
                    打开档案文件
                  </button>
                  <button disabled={busy} className="outline" onClick={() => reset("newfile")}>
                    <FilePlus2 size={19} />
                    新建档案文件
                  </button>
                </>
              )}
              {cryptoOK && (
                <button
                  className={file ? "entry-choice" : "primary"}
                  disabled={busy}
                  onClick={() => choose(true)}
                >
                  <Monitor size={18} />
                  {isPhoneApp ? "使用本机档案" : "使用浏览器档案"}
                  {file && <ChevronRight size={16} />}
                </button>
              )}
              <button
                className="entry-choice"
                disabled={busy}
                onClick={() => start({ book: preview(), key: null, store: null, raw: "" })}
              >
                <FlaskConical size={18} />
                体验示例<small>退出即清空</small>
              </button>
            </div>
            {!cryptoOK ? (
              <p className="error">
                当前环境无法加密。请在电脑上用新版 Edge 或 Chrome
                打开本地文件，或按教程启动本机服务。
              </p>
            ) : (
              <div className="entry-info">
                <HardDrive size={18} />
                <span>
                  {isPhoneApp
                    ? "加密档案保存在本机。卸载或清理应用前，请先另存加密备份。"
                    : file
                      ? "推荐新建加密文件，保存在项目文件夹之外。下次打开同一个文件即可继续。"
                      : "当前浏览器未提供文件选择接口。浏览器档案只保存在此浏览器中，请定期导出备份。"}
                </span>
              </div>
            )}
          </>
        ) : (
          <>
            <h1>
              {importing ? "导入加密备份" : creating
                ? mode === "newfile"
                  ? "新建档案文件"
                  : isPhoneApp
                    ? "新建本机档案"
                    : "新建浏览器档案"
                : "解锁档案"}
            </h1>
            <p>
              {importing
                ? "只在本机创建加密副本，不修改原文件或覆盖已有档案。下次在同一浏览器打开此网页，只需输入备份密码。清理浏览器数据前请导出新备份。"
                : creating
                ? mode === "newfile"
                  ? "设置密码后，请选择一个新的 JSON 文件。以后的修改会直接写进它。"
                  : isPhoneApp
                    ? "档案仅保存在此设备的应用内，卸载前请另存备份。"
                    : "只存于当前浏览器与地址。清理浏览器数据、移动网页或退出隐私窗口可能导致记录丢失。"
                : store?.type === "file"
                  ? "网站下载的备份，请输入导出时设置的备份密码，不一定是网站登录密码。建议打开副本，保存修改会写入所选文件。"
                  : "输入本机的档案密码。"}
            </p>
            {mode === "unlock" && (
              <div className="file-label">
                <LockKeyhole size={16} />
                {isPhoneApp ? "本机档案" : store?.name}
              </div>
            )}
            <form className="entry-form" onSubmit={enter}>
              {importing && (
                <label>选择网站导出的 JSON 备份
                  <input type="file" accept=".json,application/json" required disabled={busy}
                    onChange={e => setBackup(e.target.files?.[0])} />
                </label>
              )}
              <label>
                {importing ? "导出时设置的备份密码" : creating ? "设置档案密码" : store?.type === "file" ? "档案密码或备份密码" : "档案密码"}
                <input
                  type="password"
                  autoFocus
                  required
                  value={password}
                  disabled={busy}
                  onChange={(e) => pw(e.target.value)}
                  autoComplete={creating ? "new-password" : "current-password"}
                  placeholder={creating ? "至少 10 个字符" : "请输入档案密码"}
                />
              </label>
              {creating && (
                <>
                  <label>
                    再次输入密码
                    <input
                      type="password"
                      required
                      autoComplete="new-password"
                      disabled={busy}
                      value={repeat}
                      onChange={(e) => pw2(e.target.value)}
                    />
                  </label>
                  <p className="gate-tip">没有密码找回服务。请保管好密码，并定期另存加密备份。</p>
                </>
              )}
              <button className="primary" disabled={busy}>
                {busy
                  ? "处理中…"
                  : importing ? "导入并打开" : mode === "newfile"
                    ? "选择位置并创建"
                    : creating
                      ? isPhoneApp
                        ? "创建本机档案"
                        : "创建浏览器档案"
                      : "解锁"}
              </button>
              <button
                className="ghost"
                disabled={busy}
                type="button"
                onClick={() => {
                  if (store === browserStore) {
                    try { localStorage.removeItem(quickKey) } catch {}
                  }
                  select(null)
                  reset("start")
                }}
              >
                <ArrowLeft size={16} />
                返回
              </button>
            </form>
          </>
        )}
        {error && (
          <div role="alert" className="error">
            {error}
          </div>
        )}
      </div>
      <div className="local-mark">
        <LockKeyhole size={14} />
        本地加密 · 不自动同步
      </div>
    </main>
  )
}

function App() {
  const [session, set] = useState<Session | null>(null)
  const [last, remember] = useState<Store | null>(quickStore)
  return session ? (
    <Journal
      initial={session}
      leave={() => {
        remember(session.store)
        set(null)
      }}
    />
  ) : (
    <Gate last={last} start={set} />
  )
}
document.documentElement.style.setProperty("--green", BRAND_COLOR)
document.title = APP_NAME + " · 本地版"
createRoot(document.getElementById("root")!).render(<App />)
