import { createContext, useContext, useEffect, useRef, ReactNode, useState } from "react"
import { Lightbulb, X, ChevronRight, Check, Plus, ChevronDown, Search, Inbox } from "lucide-react"
import { late } from "./planner"
import {
  labels,
  type Book,
  type Item,
  type Kind,
  type Field,
  brief,
  pretty,
  monthLabel,
  activeOn,
  sortRows,
} from "./model"
import { Emblem, palette } from "./assets"
import type { Key } from "./vault"
export type Page =
  | "home"
  | "stream"
  | "body"
  | "money"
  | "note"
  | "person"
  | "skill"
  | "review"
  | "goal"
export const pages: Record<Page, string> = {
  home: "生活总览",
  stream: "时间轴",
  body: "身体健康",
  money: "个人财务",
  note: "思想随笔",
  person: "社交关系",
  skill: "能力与简历",
  review: "复盘总结",
  goal: "目标规划",
}
export type Layer = {
  type:
    | "daily"
    | "focus"
    | "assistant"
    | "trial"
    | "habits"
    | "coach"
    | "growth"
    | "retry"
    | "quick"
    | "voice"
    | "capture"
    | "training"
    | "achievement"
    | "create"
    | "search"
    | "profile"
    | "settings"
    | "day"
    | "detail"
    | "resume"
    | "edit"
  day?: string
  onScheduled?: (day:string) => void
  id?: string
  draft?: Item
  text?: string
}
export interface UI {
  book: Book
  go: (p: Page) => void
  pop: (l: Layer | null) => void
  edit: (r: Item) => void
  add: (kind: Kind, init?: Field, day?: string) => void
  view: (r: Item) => void
  save: (b: Book, msg?: string, pass?: Key | null) => Promise<boolean>
  toggle: (r: Item) => void
  hide: boolean
  mask: () => void
  busy: boolean
  secret: boolean
  lock: () => void
  storage: "browser" | "file" | "demo"
  fileLabel: string
  now: string
  error: string
}
export const State = createContext<UI | null>(null)
export const useApp = () => useContext(State)!
export const desc: Record<Kind, string> = {
  body: "体重、围度与训练",
  money: "现金、微信、支付宝",
  note: "经历、思考与感受",
  person: "关系与最近联系",
  skill: "专业与职业能力",
  resume: "教育、实习与项目",
  review: "回顾、得失与改进",
  goal: "方向与衡量标准",
  task: "安排一件具体的事",
}
export const verbs: Record<Kind, string> = {
  note: "写随笔",
  body: "记录身体数据",
  money: "更新余额",
  person: "添加联系人",
  skill: "添加技能",
  resume: "添加简历经历",
  review: "写复盘",
  goal: "新建目标",
  task: "添加计划",
}
export function Modal({
  title,
  children,
  wide = false,
  small = false,
  onExit,
}: {
  title: string
  children: ReactNode
  wide?: boolean
  small?: boolean
  onExit?: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const { pop, busy } = useApp()
  const exit = () => {
    if (!busy) {
      if (onExit) onExit()
      else pop(null)
    }
  }
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    document.body.classList.add("noscroll")
    return () => {
      el.close()
      document.body.classList.remove("noscroll")
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      className={wide ? "wide" : small ? "small" : ""}
      onCancel={(e) => {
        e.preventDefault()
        exit()
      }}
      onMouseDown={(e) => {
        if (e.target === ref.current) {
          const b = ref.current.getBoundingClientRect()
          if (
            e.clientX < b.left ||
            e.clientX > b.right ||
            e.clientY < b.top ||
            e.clientY > b.bottom
          )
            exit()
        }
      }}
    >
      <div className="dialog-head">
        <h2>{title}</h2>
        <button type="button" className="ghost" aria-label="关闭" onClick={exit}>
          <X size={21} />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Empty({
  title,
  note,
  kind,
  action,
}: {
  title: string
  note?: string
  kind?: Kind
  action?: () => void
}) {
  const { add } = useApp()
  return (
    <div className="empty">
      {kind ? <Emblem kind={kind} size={25} /> : <Inbox size={28} />}
      <b>{title}</b>
      {note && <p>{note}</p>}
      {kind && (
        <button className="soft" onClick={action || (() => add(kind))}>
          <Plus size={16} />
          {verbs[kind]}
        </button>
      )}
    </div>
  )
}
export function Section({
  title,
  icon: Icon,
  action,
  children,
}: {
  title: string
  icon?: typeof X
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="panel">
      <div className="section-h">
        <h2>
          {Icon && <Icon size={20} />} {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  )
}
export function Pick({
  value,
  on,
  choices,
  label,
}: {
  value: string
  on: (x: string) => void
  choices: (string | [string, string])[]
  label: string
}) {
  return (
    <div className="select">
      <select aria-label={label} value={value} onChange={(e) => on(e.target.value)}>
        {choices.map((c) =>
          typeof c === "string" ? (
            <option key={c} value={c}>
              {c}
            </option>
          ) : (
            <option key={c[0]} value={c[0]}>
              {c[1]}
            </option>
          ),
        )}
      </select>
      <ChevronDown size={16} />
    </div>
  )
}
export function Tabs({
  items,
  value,
  on,
}: {
  items: string[]
  value: string
  on: (x: string) => void
}) {
  return (
    <div className="tabs">
      {items.map((t) => (
        <button key={t} className={value === t ? "sel" : ""} onClick={() => on(t)}>
          {t}
        </button>
      ))}
    </div>
  )
}
export function Badge({ kind, children }: { kind: Kind; children?: ReactNode }) {
  return <span className={"badge " + palette[kind]}>{children || labels[kind]}</span>
}
export const stamp = (d: string, now: string) =>
  d === now ? "今天" : d ? pretty(d, d.slice(0, 4) !== now.slice(0, 4)) : "日期待补"
export function Feed({ items, limit = 24 }: { items: Item[]; limit?: number }) {
  const { view, hide, now } = useApp(),
    [cap, setCap] = useState(limit)
  if (!items.length) return <Empty title="没有符合条件的记录" />
  return (
    <div className="feed">
      {items.slice(0, cap).map((r) => (
        <button key={r.id} onClick={() => view(r)} className="feed-row">
          {r.kind === "note" && r.type === "灵感" ? (
            <span className="emblem gold">
              <Lightbulb size={21} />
            </span>
          ) : (
            <Emblem kind={r.kind} />
          )}
          <div className="feed-text">
            <div className="line">
              <strong>{r.kind === "money" && hide ? (r.flow ? "收支流水" : "账户余额") : r.title}</strong>
              <Badge kind={r.kind === "note" && r.type === "灵感" ? "money" : r.kind}>
                {r.kind === "money"
                  ? "财务"
                  : r.kind === "note"
                    ? r.type || "随笔"
                    : r.kind === "review"
                      ? "复盘"
                      : r.kind === "body"
                        ? "身体"
                        : r.kind === "task" && r.doneOn
                          ? "已完成"
                          : labels[r.kind]}
              </Badge>
            </div>
            <div className="sub">{brief(r, !hide) || r.period || labels[r.kind]}</div>
          </div>
          <time>
            {r.monthOnly
              ? monthLabel(r.monthOnly)
              : r.day
                ? stamp(r.day, now)
                : r.period || (r.kind === "task" ? "待安排" : "日期待补")}
          </time>
        </button>
      ))}
      {items.length > cap && (
        <button className="load" onClick={() => setCap(cap + limit)}>
          加载更多 · 还剩 {items.length - cap} 条
        </button>
      )}
    </div>
  )
}
export function Task({ r, timeline=false }: { r: Item; timeline?:boolean }) {
  const { view, toggle, book, busy, now } = useApp()
  const goal = book.rows.find((g) => g.id === r.goal)
  return (
    <div className={"task" + (r.doneOn ? " checked" : "")}>
      <button
        className="checkbox"
        role="checkbox"
        aria-checked={!!r.doneOn}
        disabled={busy}
        aria-label={(r.doneOn ? "取消完成" : "完成") + r.title}
        onClick={() => toggle(r)}
      >
        {r.doneOn && <Check size={15} />}
      </button>
      <button className="task-info" onClick={() => view(r)}>
        <span>{r.title}</span>
        <small className={late(r,now) ? "warn" : ""}>
          {late(r,now) && "已逾期 · "}
          {r.doneOn
            ? "完成于 " + stamp(r.doneOn, now) + (r.doneTime ? " " + r.doneTime : "")
            : !r.day
              ? "待安排"
              : stamp(r.day, now)}
          {!timeline && (r.begin || r.slot) && (r.doneOn ? " · 计划 " + r.day + " " : " ") + (r.begin || r.slot) + (r.finish ? "–" + r.finish : "")}
          {!r.doneOn && " · " + (r.stage || "未开始")}
          {goal && <span className="task-context"> · {goal.title}</span>}
        </small>
        {(r.quadrant || r.due) && <small>{r.quadrant} {r.due && "截止 " + r.due + " " + (r.deadline || "23:59")}</small>}
      </button>
      <button className="ghost" aria-label="计划详情" onClick={() => view(r)}>
        <ChevronRight size={18} />
      </button>
    </div>
  )
}
export function Quick({ day }: { day?: string }) {
  const { add, now, pop } = useApp()
  const date = day || now
  return (
    <Modal title={day ? pretty(day, false) + " · 新建记录" : "新建记录"}>
      <div className="content quick">
        <button className="to-capture" onClick={() => pop({ type: "capture" })}>
          <b>长文录入</b>
          <small>一次更新多个栏目</small>
        </button>
        {(
          ["note", "body", "money", "review", "task", "goal", "person", "skill", "resume"] as Kind[]
        ).map((k) => (
          <button key={k} onClick={() => add(k, {}, date)}>
            <Emblem kind={k} />
            <b>{verbs[k]}</b>
            <small>{desc[k]}</small>
          </button>
        ))}
      </div>
    </Modal>
  )
}
export function Day({ day }: { day: string }) {
  const { book, add, pop, now } = useApp()
  const items = book.rows.filter((r) => activeOn(r, day)),
    tasks = items.filter((r) => r.kind === "task"),
    rest = items.filter((r) => r.kind !== "task")
  return (
    <Modal title={pretty(day)}>
      <div className="content stack">
        <div className="actions">
          <button className="primary" onClick={() => add("task", {}, day)}>
            <Plus size={17} />
            添加计划
          </button>
          {day <= now && (
            <>
              <button className="outline" onClick={() => pop({ type: "create", day })}>
                补充记录
              </button>
              <button className="outline" onClick={() => add("review", {}, day)}>
                当天复盘
              </button>
            </>
          )}
        </div>
        {tasks.map((t) => (
          <Task r={t} key={t.id} />
        ))}
        {rest.length > 0 && <Feed items={rest} />}
        {!items.length && <Empty title="这一天还没有记录或计划" />}
      </div>
    </Modal>
  )
}
export function matches(rows: Item[], query: string) {
  const keywords = query.toLowerCase().trim().split(/\s+/)
  return rows.filter((r) => {
    const s = [labels[r.kind], ...Object.values(r)].join(" ").toLowerCase()
    return keywords.every((k) => s.includes(k))
  })
}
export function Find() {
  const { book } = useApp(),
    [q, query] = useState("")
  const list = matches(sortRows(book.rows), q)
  return (
    <Modal title="搜索档案">
      <div className="content">
        <label className="find">
          <Search size={20} />
          <input
            autoFocus
            placeholder="搜索标题、正文、人物、技能或日期"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
        </label>
        <p className="hint">{q ? "找到 " + list.length + " 条记录" : "最近的记录"}</p>
        <Feed items={q ? list : list.slice(0, 6)} />
      </div>
    </Modal>
  )
}
