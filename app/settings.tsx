import { LOCK_MINUTES, isPhoneApp } from "./config"
import { useState, FormEvent } from "react"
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
import { Book, parseBook, today } from "./model"
import { LIMIT, checkParcel } from "./storage"
import { derive, seal, unlock } from "./vault"
import { useApp, Modal } from "./ui"
type Mode = "main" | "protect" | "export" | "import"
export function Settings() {
  const { book, save, secret, lock, storage, fileLabel, pop, error, busy } = useApp()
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
        const raw = await seal(JSON.stringify(book), await derive(pw))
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
          if (!file || file.size > LIMIT) throw Error()
          const raw = await file.text()
          checkParcel(raw)
          const b = parseBook((await unlock(raw, pw)).data)
          stage(b)
          password("")
        } else if (sure) {
          if (
            await save(
              {
                ...incoming,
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
    } catch {
      fault(
        mode === "import"
          ? "无法读取备份。请检查文件、版本和备份密码，现有记录没有变动。"
          : "未能完成操作。若取消了文件选择，请重新导出。",
      )
    } finally {
      work(false)
    }
  }
  const title = {
    main: "设置与备份",
    export: "导出加密备份",
    import: "恢复备份",
    protect: secret ? "修改档案密码" : "启用档案密码",
  }[mode]
  const disabled = working || busy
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
                      : "浏览器档案"
                    : "示例档案"}
              </h3>
              <p>
                {storage === "file"
                  ? "确认保存后直接写入「" + fileLabel + "」。请另外保留备份。"
                  : secret && isPhoneApp
                    ? "仅保存在当前应用中。清理应用或卸载前请另存一份加密备份。"
                    : secret
                      ? "仅保存在此地址和浏览器中。清理缓存或更换地址可能丢失数据，请导出加密备份。"
                      : "仅用虚构数据体验，退出即清空。正式档案支持密码设置、加密备份和恢复。"}
              </p>
            </div>
          </div>

          <button onClick={() => pop({ type: "profile" })}>
            <UserRoundPen />
            个人资料
            <ChevronRight />
          </button>
          {secret && (
            <>
              <button onClick={() => go("protect")}>
                <KeyRound />
                {secret ? "修改档案密码" : "启用档案密码"}
                <ChevronRight />
              </button>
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
            </>
          )}
          <p className="hint">
            当前共 {book.rows.length} 条记录。
            {secret
              ? "已启用密码。闲置 " +
                LOCK_MINUTES +
                " 分钟将锁定，未保存的修改会丢失。日期按北京时间显示。"
              : ""}
          </p>
          {done && <p className="notice">{done}</p>}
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
            {mode === "import" && !incoming && (
              <label>
                选择知行备份文件
                <input
                  type="file"
                  accept=".json,application/json"
                  required
                  onChange={(e) => choose(e.target.files?.[0] || null)}
                />
              </label>
            )}
            {!incoming && (
              <label>
                {mode === "protect" ? "新档案密码" : "备份密码"}
                <input
                  autoComplete={mode === "import" ? "current-password" : "new-password"}
                  type="password"
                  value={pw}
                  onChange={(e) => password(e.target.value)}
                  required
                  placeholder={mode === "import" ? "输入导出时设置的密码" : "至少 10 个字符"}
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
                  条记录及个人资料，保留当前档案的密码设置。请先另存备份，此操作不可撤销。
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
                    : "检查备份"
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
