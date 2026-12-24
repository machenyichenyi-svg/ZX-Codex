import { Weekly } from "./progress-ui"
import { DEFAULT_MOTTO } from "./config"
import { useState, useMemo } from "react"
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Plus,
  Search,
  Scale,
  Wallet,
  CalendarDays,
  Target,
  Notebook,
} from "lucide-react"
import {
  accounts,
  totals,
  sum,
  has,
  pretty,
  dateOf,
  monday,
  month,
  shift,
  Item,
  Kind,
  body,
  labels,
  money,
  sortRows,
} from "./model"
import { Section, Feed, useApp, Task, Empty, Pick, Page, matches } from "./ui"
import { Emblem } from "./assets"
function Calendar() {
  const { book, now, pop } = useApp(),
    [date, set] = useState(now)
  const first = date.slice(0, 7) + "-01",
    begin = monday(first),
    next = month(first, 1)
  const days = Array.from(
    { length: Math.ceil((+dateOf(next) - +dateOf(begin)) / 604800000) * 7 },
    (_, i) => shift(begin, i),
  )
  const marked = useMemo(() => {
    const set = new Set<string>()
    book.rows.forEach((r) =>
      [r.monthOnly ? "" : r.day, r.due, r.nextDate, r.doneOn]
        .filter(Boolean)
        .forEach((d) => set.add(d)),
    )
    return set
  }, [book])
  const list = days.filter((d) => d >= first && d < next && marked.has(d))
  return (
    <section className="panel cal">
      <div className="section-h">
        <h2>记录日历</h2>
        <div className="cal-nav">
          <button aria-label="上个月" className="ghost" onClick={() => set(month(first, -1))}>
            <ChevronLeft size={17} />
          </button>
          <button onClick={() => set(now)} title="回到本月">
            {first.slice(0, 4)}年{+first.slice(5, 7)}月
          </button>
          <button aria-label="下个月" className="ghost" onClick={() => set(next)}>
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      <div className="cal-grid">
        {Array.from("一二三四五六日").map((d) => (
          <span key={d}>{d}</span>
        ))}
        {days.map((d) => (
          <button
            className={
              (d === now ? "now " : "") +
              (d >= first && d < next ? "" : "out ") +
              (marked.has(d) ? "marked" : "")
            }
            aria-label={pretty(d) + (marked.has(d) ? "，有记录或计划" : "")}
            key={d}
            onClick={() => pop({ type: "day", day: d })}
          >
            <span>{+d.slice(-2)}</span>
          </button>
        ))}
      </div>
      <div className="cal-key">
        <span>
          <i />
          有记录或计划
        </span>
        {now.slice(0, 7) !== first.slice(0, 7) ? (
          <button onClick={() => set(now)}>回到本月</button>
        ) : (
          <span>本月 {list.length} 天</span>
        )}
      </div>
    </section>
  )
}
function Stat({
  kind,
  label,
  val,
  unit,
  page,
}: {
  kind: Kind
  label: string
  val: string | number
  unit?: string
  page: Page
}) {
  const { go, hide, mask } = useApp()
  const Icon =
    kind === "body" ? Scale : kind === "money" ? Wallet : kind === "goal" ? Target : Notebook
  return (
    <div className="stat">
      <button className="stat-body" onClick={() => go(page)}>
        <span>
          <Icon size={16} />
          {label}
        </span>
        <div className={"figure" + (String(val).length > 7 ? " compact" : "")}>
          {val}
          {unit && <small>{unit}</small>}
        </div>
      </button>
      {kind === "money" && (
        <button className="toggle-money" aria-label={hide ? "显示金额" : "隐藏金额"} onClick={mask}>
          {hide ? <EyeOff size={16} /> : <Eye size={16} />}
        </button>
      )}
    </div>
  )
}
export function Home() {
  const { book, add, go, hide, now } = useApp(),
    p = book.profile
  const hour = (new Date().getUTCHours() + 8) % 24,
    greet =
      hour < 5
        ? "夜深了"
        : hour < 9
          ? "早上好"
          : hour < 12
            ? "上午好"
            : hour < 14
              ? "中午好"
              : hour < 18
                ? "下午好"
                : "晚上好"
  const [tab, setTab] = useState("待办")
  const rows = sortRows(book.rows),
    recent = rows.filter((r) => r.day && r.day <= now)
  const kg = totals(
    rows.filter((r) => r.kind === "body"),
    body,
  ).weight
  const funds = totals(
    rows.filter((r) => r.kind === "money"),
    accounts,
  )
  const goals = rows.filter((r) => r.kind === "goal")
  const nDays = new Set(recent.filter((r) => !r.monthOnly).map((r) => r.day)).size
  const tasks = rows
    .filter((r) => r.kind === "task")
    .sort((a, b) => (a.day || "9999").localeCompare(b.day || "9999"))
  const selected = tasks.filter((r) =>
    tab === "已完成" ? !!r.doneOn : tab === "今天" ? r.day === now && !r.doneOn : !r.doneOn,
  )
  return (
    <div className="homegrid">
      <div className="welcome">
        <h1>
          {greet}，{p.nick || p.name || "朋友"}
        </h1>
        <div className="motto">{p.motto || DEFAULT_MOTTO}</div>
        <div className="today">
          <CalendarDays size={16} />
          {pretty(now)}
          <span>星期{"日一二三四五六"[dateOf(now).getUTCDay()]}</span>
        </div>
      </div>
      <div className="stats">
        <Stat
          kind="body"
          label="最近体重"
          val={
            has(kg)
              ? (+kg).toLocaleString("zh-CN", {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 2,
                })
              : "—"
          }
          unit="kg"
          page="body"
        />
        <Stat
          kind="money"
          label="净资产"
          val={hide ? "••••••" : Object.keys(funds).length ? "¥" + money(sum(funds)) : "待录入"}
          page="money"
        />
        <Stat
          kind="goal"
          label="进行中目标"
          val={goals.filter((g) => g.type === "进行中").length}
          unit="项"
          page="goal"
        />
        <Stat kind="note" label="累计记录" val={nDays} unit="天" page="stream" />
      </div>
      <div className="overview">
        <section className="panel action-panel">
          <div className="section-h">
            <h2>
              行动计划 <small>{tasks.filter((r) => !r.doneOn).length}</small>
            </h2>
            <button className="ghost" aria-label="添加计划" onClick={() => add("task")}>
              <Plus size={17} />
            </button>
          </div>
          <div className="plan-tabs">
            {["待办", "今天", "已完成"].map((t) => (
              <button key={t} onClick={() => setTab(t)} className={t === tab ? "chosen" : ""}>
                {t}
              </button>
            ))}
            <button onClick={() => go("goal")}>全部计划</button>
          </div>
          {selected.length ? (
            selected.slice(0, 6).map((r) => <Task key={r.id} r={r} />)
          ) : (
            <button className="first-task" onClick={() => add("task")}>
              <span className="checkbox" />
              {tab === "已完成" ? "还没有完成的计划" : "添加一件要做的事"}
              <Plus size={16} />
            </button>
          )}
          {selected.length > 6 && (
            <button className="more" onClick={() => go("goal")}>
              再看 {selected.length - 6} 项<ChevronRight size={14} />
            </button>
          )}
        </section>
        <Calendar />
        <Section
          title="最近记录"
          action={
            <button className="more" onClick={() => go("stream")}>
              时间轴 <ChevronRight size={16} />
            </button>
          }
        >
          {recent.length ? (
            <Feed items={recent.slice(0, 5)} />
          ) : (
            <Empty title="从今天的第一条随笔开始" kind="note" />
          )}
        </Section>
        <Section title="快速记录">
          <div className="quicklinks">
            {(["note", "body", "money", "review"] as const).map((k) => (
              <button key={k} onClick={() => add(k)}>
                <Emblem kind={k} size={17} />
                {{ body: "身体数据", money: "更新余额", note: "写随笔", review: "写复盘" }[k]}
              </button>
            ))}
          </div>
        </Section>
      </div>
    </div>
  )
}
export function Stream({ kind }: { kind?: "note" | "review" }) {
  const { book, add, now } = useApp()
  const [query, q] = useState(""),
    [type, filter] = useState(""),
    [from, setFrom] = useState(""),
    [to, setTo] = useState("")
  const all = sortRows(book.rows).filter((r) => !kind || r.kind === kind)
  const rows = matches(
    all.filter(
      (r) =>
        (!type || (kind ? r.type : r.kind) === type) &&
        (!from || r.day >= from) &&
        (!to || (r.day && r.day <= to)),
    ),
    query,
  )
  const choices: [string, string][] = [
    ["", "全部类型"],
    ...Array.from(new Set(all.map((r) => (kind ? r.type : r.kind)).filter(Boolean))).map(
      (k) => [k, kind ? k : labels[k as Kind]] as [string, string],
    ),
  ]
  const grouped: Record<string, Item[]> = {}
  rows.forEach((r) => {
    const m = r.day.slice(0, 7) || "日期待补"
    ;(grouped[m] ??= []).push(r)
  })
  return (
    <div className="stack">
      {kind === "review" && <Weekly />}
      {kind === "review" && (
        <section className="panel shortcuts">
          <div>
            <h2>回顾这一段时间</h2>
            <p>选一个周期，带着当时的记录一起回看。</p>
          </div>
          <div className="actions">
            {[
              ["日复盘", now],
              ["周复盘", monday(now)],
              ["月复盘", now.slice(0, 7) + "-01"],
            ].map(([type, fromDay]) => (
              <button key={type} className="soft" onClick={() => add("review", { type, fromDay })}>
                {type}
              </button>
            ))}
          </div>
        </section>
      )}
      <section className="panel filters">
        <div className="actions">
          <div className="find grow">
            <Search size={18} />
            <input
              aria-label="筛选"
              placeholder="搜索内容、标签或名称"
              value={query}
              onChange={(e) => q(e.target.value)}
            />
          </div>
          <Pick value={type} on={filter} choices={choices} label="类型" />
          <input
            type="date"
            aria-label="从"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
          <span>至</span>
          <input type="date" aria-label="到" value={to} onChange={(e) => setTo(e.target.value)} />
          {(query || type || to || from) && (
            <button
              className="more"
              onClick={() => {
                q("")
                filter("")
                setFrom("")
                setTo("")
              }}
            >
              清除
            </button>
          )}
        </div>
      </section>
      {Object.entries(grouped).map(([s, list]) => (
        <Section
          key={s}
          title={s === "日期待补" ? s : s.slice(0, 4) + " 年 " + Number(s.slice(-2)) + " 月"}
          action={<small>{list.length} 条</small>}
        >
          <Feed items={list} />
        </Section>
      ))}
      {!rows.length && (
        <section className="panel">
          <Empty title={all.length ? "没有匹配的记录" : "还没有记录"} kind={kind || "note"} />
        </section>
      )}
    </div>
  )
}
