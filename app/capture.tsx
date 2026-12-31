import { useMemo, useRef, useState } from "react"
import { Check, ClipboardPaste, FileText, RotateCcw, TextSearch } from "lucide-react"
import { type Book, labels } from "./model"
import { scanText, applyScan, originalNote, type Change } from "./intake"
import { Modal, useApp } from "./ui"

const example =
  "今天体重 68.5 kg，腰围 77 cm。做了 45 分钟训练。游泳距离 500 米。\n开始学习 Python，明天整理本周练习。\n感悟：先做完一个小项目，再补不熟悉的细节。"
const desc = (c: Change) => (c.kind === "profile" ? "个人资料" : labels[c.kind])
const stamp = (c: Change) => (c.updated ? "更新" : "新增")
type Receipt = { before: Book; entries: Change[] }

export function Capture({initial=""}:{initial?:string}) {
  const { book, save, pop, now, busy, error, hide } = useApp()
  const [text, set] = useState(initial),
    [base, date] = useState(now),
    [skip, ignore] = useState<Set<string>>(new Set())
  const [local, hint] = useState(""),
    [receipt, finish] = useState<Receipt | null>(null),
    [show, amounts] = useState(!hide)
  const [keep, keepSource] = useState(false)
  const ref = useRef<HTMLTextAreaElement>(null)
  const isSample = text === example
  const scan = useMemo(
    () => scanText(text, receipt?.before || book, base || now, now),
    [text, book, base, now, receipt],
  )
  const chosen = scan.changes.filter((c) => !skip.has(c.key))
  const entries = keep && chosen.length ? [...chosen, originalNote(text, base)] : chosen
  const updates = chosen.filter((c) => c.updated).length
  function update(t: string) {
    set(t)
    if (!t) keepSource(false)
    ignore(new Set())
    hint("")
  }
  function close() {
    if (
      receipt ||
      !text.trim() ||
      isSample ||
      scan.duplicate ||
      window.confirm("关闭后会丢弃尚未录入的文字。继续吗？")
    )
      pop(null)
  }
  async function record() {
    if (!chosen.length || busy || !base || isSample || base > now) return
    try {
      const after = applyScan(book, scan, entries)
      if (await save(after, "长文已录入")) finish({ before: book, entries })
    } catch {
      hint("有资料格式不正确，请修改原文后重试。")
    }
  }
  async function paste() {
    try {
      const content = await navigator.clipboard.readText()
      if (!content.trim()) throw Error()
      if (content.length > 50000) {
        hint("每次最多 5 万字，请分段粘贴。")
        return
      }
      update(content)
    } catch {
      ref.current?.focus()
      hint("请在文字框内直接粘贴。电脑可用 Ctrl + V，手机可长按粘贴。")
    }
  }
  const toggle = (key: string) => {
    const copy = new Set(skip)
    if (copy.has(key)) copy.delete(key)
    else copy.add(key)
    ignore(copy)
  }
  return (
    <Modal title="长文录入" wide onExit={close}>
      {receipt ? (
        <div className="capture-done">
          <span className="done-icon">
            <Check size={26} />
          </span>
          <h2>已录入 {receipt.entries.length} 项</h2>
          <p>
            {Array.from(new Set(receipt.entries.map(desc))).join("、")}
            已更新。关闭后可在对应栏目继续修改。
          </p>
          <div className="done-list">
            {receipt.entries.map((c) => (
              <div className="between" key={c.key}>
                <span>{c.label}</span>
                <small>
                  {desc(c)} · {stamp(c)}
                </small>
              </div>
            ))}
          </div>
          {error && <p className="error">{error}</p>}
          <div className="actions">
            <button
              className="outline"
              disabled={busy}
              onClick={async () => {
                if (await save(receipt.before, "已撤销本次录入")) {
                  finish(null)
                  hint("已撤销，你可以修改原文后重新录入。")
                }
              }}
            >
              <RotateCcw size={16} />
              撤销本次
            </button>
            <button className="primary" disabled={busy} onClick={() => pop(null)}>
              完成
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="capture-main">
            <div className="capture-input">
              <div className="between">
                <label htmlFor="essay">原文</label>
                <div className="actions">
                  {!text ? (
                    <>
                      <button className="more" onClick={() => update(example)}>
                        看示例
                      </button>
                      <button className="more" onClick={paste}>
                        <ClipboardPaste size={15} />
                        粘贴
                      </button>
                    </>
                  ) : (
                    <button className="more" onClick={() => update("")}>
                      清空
                    </button>
                  )}
                </div>
              </div>
              <textarea
                id="essay"
                ref={ref}
                autoFocus
                maxLength={50000}
                placeholder={
                  "写下今天的经历，或粘贴一份复盘。\n\n今天体重 69 kg，微信零钱还剩 320 元，明天修改简历。"
                }
                value={text}
                onChange={(e) => update(e.target.value)}
                spellCheck={false}
              />
              <div className="capture-meta">
                <label>
                  默认日期
                  <input
                    aria-label="默认日期"
                    type="date"
                    required
                    min="1000-01-01"
                    max={now}
                    value={base}
                    onChange={(e) => {
                      date(e.target.value)
                      ignore(new Set())
                    }}
                  />
                </label>
                <small>{text.length.toLocaleString()} / 50,000</small>
              </div>
              <label className="rowcheck keep-source">
                <input
                  type="checkbox"
                  checked={keep}
                  onChange={(e) => keepSource(e.target.checked)}
                />
                同时保存原文到随笔
              </label>
              <p>
                {keep
                  ? "随笔会保留全部原文，包含未勾选内容和金额。"
                  : "浏览器按中文语句和标题识别。写明日期、单位和余额，结果会更准确。"}
              </p>
            </div>
            <div className="capture-output">
              <div className="between">
                <strong>识别结果{scan.changes.length ? " · " + scan.changes.length : ""}</strong>
                <div className="actions">
                  {scan.changes.some((c) => c.kind === "money") && (
                    <button className="more" onClick={() => amounts(!show)}>
                      {show ? "隐藏金额" : "显示金额"}
                    </button>
                  )}
                  {scan.changes.length > 0 && (
                    <button
                      className="more"
                      onClick={() =>
                        ignore(new Set(skip.size ? [] : scan.changes.map((c) => c.key)))
                      }
                    >
                      {skip.size ? "全选" : "取消全选"}
                    </button>
                  )}
                </div>
              </div>
              <div aria-live="polite" className="capture-results">
                {isSample && <p className="notice">示例仅供预览。清空后粘贴你自己的内容。</p>}
                {scan.warnings.map((s) => (
                  <p key={s} className="notice">
                    {s}
                  </p>
                ))}
                {!scan.changes.length ? (
                  <div className="no-results">
                    {scan.duplicate ? <Check /> : <TextSearch size={29} />}
                    <strong>
                      {scan.duplicate
                        ? "这段文字已录入"
                        : !text.trim()
                          ? "等待输入"
                          : "没有新的变动"}
                    </strong>
                    <p>
                      {scan.duplicate
                        ? "已跳过重复内容。"
                        : !text.trim()
                          ? "这里会实时列出可以写入的内容。"
                          : "已有的资料不会重复添加。"}
                    </p>
                  </div>
                ) : (
                  scan.changes.map((c) => {
                    const masked = c.kind === "money" && !show
                    return (
                      <div className={"proposal" + (skip.has(c.key) ? " ignored" : "")} key={c.key}>
                        <label>
                          <input
                            type="checkbox"
                            checked={!skip.has(c.key)}
                            onChange={() => toggle(c.key)}
                          />
                          <span>
                            <span className="between">
                              <b>{c.label}</b>
                              <small>
                                {desc(c)} · {stamp(c)}
                              </small>
                            </span>
                            {c.previous && !masked && <s>{c.previous}</s>}
                            <span className="proposal-value">
                              {masked ? "金额已隐藏" : c.description}
                            </span>
                          </span>
                        </label>
                        {c.row?.kind === "review" && (
                          <details>
                            <summary>查看复盘内容</summary>
                            <p>
                              {[c.row.aim, c.row.text, c.row.gain, c.row.change, c.row.next]
                                .filter(Boolean)
                                .join("\n")}
                            </p>
                          </details>
                        )}
                      </div>
                    )
                  })
                )}
                {scan.skipped > 0 && <p className="hint">已跳过 {scan.skipped} 项重复内容。</p>}
              </div>
            </div>
          </div>
          <div className="dialog-foot capture-actions">
            {(error || local) && (
              <p className="error" role="alert">
                {error || local}
              </p>
            )}
            <small className="grow">
              {chosen.length
                ? "新增 " + (entries.length - updates) + " 项 · 更新 " + updates + " 项"
                : "仅保存勾选项"}
            </small>
            <button
              className="primary"
              disabled={!chosen.length || busy || isSample || !base || base > now}
              onClick={record}
            >
              <FileText size={17} />
              {busy ? "保存中…" : "一键录入" + (entries.length ? " " + entries.length + " 项" : "")}
            </button>
          </div>
        </>
      )}
    </Modal>
  )
}
