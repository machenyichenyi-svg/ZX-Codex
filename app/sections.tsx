import { orderTasks, quadrants } from "./planner"
import { Ledger, BodyMap } from "./insights"
import { goalHistory } from "./progress"
import { isPhoneApp } from "./config"
import { Achievements } from "./progress-ui"
import { useState } from "react"
import {
  Plus,
  ChevronRight,
  Pencil,
  Printer,
  Eye,
  EyeOff,
  Search,
  FileText,
  Wallet,
  HeartPulse,
} from "lucide-react"
import {
  accounts,
  totals,
  sum,
  has,
  pretty,
  dateOf,
  Item,
  body,
  money,
  sortRows,
  metric,
  series,
  units,
  categories,
} from "./model"
import {
  Section,
  Feed,
  useApp,
  Task,
  verbs,
  Empty,
  Pick,
  Tabs,
  matches,
  stamp,
  Modal,
  Badge,
} from "./ui"

function Trend({ rows, field, cash }: { rows: Item[]; field: string; cash: boolean }) {
  const data = series(rows, field),
    [at, set] = useState<number | null>(null)
  if (!data.length)
    return <Empty title="还没有带日期的数据" note="为记录补充日期后，趋势会显示在这里。" />
  const max = Math.max(...data.map((d) => d.v)),
    min = Math.min(...data.map((d) => d.v)),
    last = data[data.length - 1]
  const f = (n: number) =>
    cash ? "¥" + money(n) : Number(n.toFixed(3)) + " " + (units[field] || "cm")
  const low = min - (max - min || 1) * 0.2,
    high = max + (max - min || 1) * 0.2
  const x = (i: number) =>
    data.length === 1
      ? 300
      : 10 +
        (580 * (+dateOf(data[i].day) - +dateOf(data[0].day))) /
          (+dateOf(last.day) - +dateOf(data[0].day))
  const y = (n: number) => 160 - (150 * (n - low)) / (high - low)
  const points = data.map((d, i) => x(i) + "," + y(d.v)).join(" "),
    index = at === null ? data.length - 1 : Math.min(at, data.length - 1)
  return (
    <div className="trend">
      <div className="readout">
        <b>{f(data[index].v)}</b>
        <small>{pretty(data[index].day)}</small>
        {data.length >= 2 && (
          <span>
            较首次 {last.v - min >= 0 && last.v - data[0].v > 0 ? "+" : ""}
            {f(last.v - data[0].v)}
          </span>
        )}
      </div>
      {data.length === 1 ? (
        <div className="one">
          <span>已记录 1 天，再记录一天就能看到变化趋势。</span>
        </div>
      ) : (
        <>
          <svg
            role="img"
            aria-label="数据变化曲线"
            viewBox="0 0 600 174"
            preserveAspectRatio="none"
            onPointerLeave={() => set(null)}
            onPointerMove={(e) => {
              const rect = e.currentTarget.getBoundingClientRect(),
                px = ((e.clientX - rect.left) * 600) / rect.width
              let n = 0
              for (let i = 1; i < data.length; i++)
                if (Math.abs(x(i) - px) < Math.abs(x(n) - px)) n = i
              set(n)
            }}
          >
            <defs>
              <linearGradient id="area" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#4ec3a9" stopOpacity=".24" />
                <stop offset="100%" stopColor="#4ec3a9" stopOpacity="0" />
              </linearGradient>
            </defs>
            {[10, 60, 110, 160].map((t) => (
              <path key={t} d={"M0 " + t + " H600"} stroke="#e0e9e6" strokeDasharray="4 5" />
            ))}
            <polygon points={"10,167 " + points + " 590,167"} fill="url(#area)" />
            <polyline
              points={points}
              stroke="#259b85"
              strokeWidth="2.5"
              vectorEffect="non-scaling-stroke"
              fill="none"
              strokeLinejoin="round"
            />
            {data.map((d, i) =>
              i === index || data.length < 45 ? (
                <circle
                  key={i}
                  cx={x(i)}
                  cy={y(d.v)}
                  r={i === index ? 5 : 3}
                  fill="#21a890"
                  stroke="white"
                  strokeWidth="1.5"
                />
              ) : null,
            )}
          </svg>
          <div className="between">
            <small>{data[0].day}</small>
            <small>{data.length} 天有记录</small>
            <small>{last.day}</small>
          </div>
        </>
      )}
    </div>
  )
}
export function HealthMoney({ kind }: { kind: "body" | "money" }) {
  const { book, add, hide, mask, view, now } = useApp(),
    cash = kind === "money",
    obj = cash ? accounts : body
  const rows = sortRows(book.rows.filter((r) => r.kind === kind && !(cash && r.flow))),
    vals = totals(rows, obj),
    count = Object.keys(vals).length
  const [field, setField] = useState(cash ? "total" : "weight")
  const hidden = cash && hide
  const opts: [string, string][] = Object.entries(cash ? { total: "净资产", ...obj } : obj)
  return (
    <div className="stack">
      {cash ? <Ledger /> : <BodyMap rows={rows} />}
      <section className="panel">
        <div className="section-h">
          <h2>
            {cash ? <Wallet /> : <HeartPulse />}
            {cash ? "账户余额" : "最近一次测量"}
          </h2>
          {cash ? (
            <button className="more" onClick={mask}>
              {hide ? <Eye size={17} /> : <EyeOff size={17} />}
              {hide ? "显示金额" : "隐藏金额"}
            </button>
          ) : (
            <small>
              {book.profile.targetWeight
                ? "目标体重 " + book.profile.targetWeight + " kg"
                : "各项取最近填写值"}
            </small>
          )}
        </div>
        {cash && (
          <div className="balance">
            <span>已记录净资产</span>
            <b>{hidden ? "¥ ••••••" : count ? "¥" + money(sum(vals)) : "待录入"}</b>
            <p>
              已填写 {count} / {Object.keys(accounts).length}{" "}
              项。只汇总有记录的账户，余额需手动更新。
            </p>
          </div>
        )}
        <div className="values statslist">
          {Object.entries(obj).map(([k, name]) => {
            const last = rows.find((r) => has(r[k]))
            return (
              <button key={k} onClick={() => (last ? view(last) : add(kind))}>
                <small>{name}</small>
                <b>{last ? (hidden ? "••••" : metric(vals, k)) : "—"}</b>
                <small>{last ? stamp(last.day, now) : "未记录"}</small>
              </button>
            )
          })}
        </div>
      </section>
      {!hidden && (
        <Section
          title="变化趋势"
          action={<Pick label="趋势指标" choices={opts} value={field} on={setField} />}
        >
          <Trend rows={rows} field={field} cash={cash} />
        </Section>
      )}
      <Section
        title={cash ? "余额更新记录" : "测量记录"}
        action={
          <button className="more" onClick={() => add(kind)}>
            <Plus size={17} />
            {verbs[kind]}
          </button>
        }
      >
        {rows.length ? <Feed items={rows} /> : <Empty title="还没有数据" kind={kind} />}
      </Section>
    </div>
  )
}
function GoalHistory({ id }: { id: string }) {
  const { book, now } = useApp()
  const x = goalHistory(book.rows, id, now)
  return (
    <section className="goal-history" aria-label="近七天行动记录">
      <div aria-live="polite">
        <strong>今天完成 {x.today} 项</strong>
        <span>近 7 天 · {x.active} 天有行动</span>
      </div>
      <ol>
        {x.days.map((d) => (
          <li
            key={d.date}
            className={d.count ? "acted" : ""}
            title={d.date + " 完成 " + d.count + " 项"}
          >
            <small>{d.date === now ? "今天" : d.date.slice(5).replace("-", "/")}</small>
            <b>{d.count || "–"}</b>
          </li>
        ))}
      </ol>
      <small>
        {x.total
          ? "近 7 天共完成 " + x.total + " 项关联计划"
          : "勾选完成一项关联计划，就能在这里看到变化。"}
      </small>
    </section>
  )
}

export function Goals() {
  const [priority, choosePriority] = useState("")
  const { book, add, view, edit, now, pop } = useApp(),
    [tab, set] = useState("全部"),
    [taskTab, filt] = useState("待完成")
  const goals = book.rows.filter((r) => r.kind === "goal"),
    list = goals.filter((g) => tab === "全部" || g.type === tab)
  const tasks = book.rows
    .filter((r) => r.kind === "task")
    .sort(orderTasks)
  const filtered = tasks.filter((t) =>
    taskTab === "已完成" ? !!t.doneOn : taskTab === "今天" ? t.day === now : !t.doneOn,
  )
  return (
    <div className="cols plan">
      <div className="stack">
        <Section
          title="我的目标"
          action={
            <button className="more" onClick={() => add("goal")}>
              <Plus size={17} />
              新建目标
            </button>
          }
        >
          <Tabs
            items={["全部", ...categories.goal!.filter((t) => goals.some((r) => r.type === t))]}
            value={tab}
            on={set}
          />
          {list.map((g) => {
            const steps = tasks.filter((t) => t.goal === g.id),
              done = steps.filter((x) => x.doneOn).length
            return (
              <div className="goal" key={g.id}>
                <button className="grow goal-open" onClick={() => view(g)}>
                  <div className="between">
                    <div className="line">
                      <Badge kind={g.type === "已完成" ? "body" : "goal"}>{g.type}</Badge>
                      <small>{g.area}</small>
                    </div>
                    <ChevronRight size={18} />
                  </div>
                  <h3>{g.title}</h3>
                  <p>{g.text}</p>
                </button>
                {steps.length > 0 && (
                  <>
                    <div className="between">
                      <small>
                        行动进度　{done} / {steps.length}
                      </small>
                      <small>{Math.round((done / steps.length) * 100)}%</small>
                    </div>
                    <div className="track">
                      <div style={{ width: (done / steps.length) * 100 + "%" }} />
                    </div>
                  </>
                )}
                {steps.length > 0 && <GoalHistory id={g.id} />}
                <div className="between goal-foot">
                  <small>
                    {g.due
                      ? "截止 " + g.due
                      : g.type === "待确认"
                        ? "来自以前的计划"
                        : "未设截止日期"}
                  </small>
                  <div className="actions">
                    {g.type === "待确认" ? (
                      <button
                        className="soft"
                        onClick={() => edit({ ...g, type: "进行中", day: now })}
                      >
                        确认目标
                      </button>
                    ) : (
                      <button className="more" onClick={() => add("note", { goal: g.id })}>
                        记感受
                      </button>
                    )}
                    {g.type === "进行中" && (
                      <button className="more" onClick={() => pop({ type: "training", id: g.id })}>
                        排一周
                      </button>
                    )}
                    <button className="more" onClick={() => add("task", { goal: g.id })}>
                      <Plus size={15} />
                      计划
                    </button>
                  </div>
                </div>
              </div>
            )
          })}
          {!list.length && <Empty kind="goal" title="这里还没有目标" />}
        </Section>
      </div>
      <div className="stack">
        <Section
          title="行动计划"
          action={
            <button className="more" onClick={() => add("task")}>
              <Plus size={16} />
              添加
            </button>
          }
        >
          <Tabs value={taskTab} on={filt} items={["待完成", "今天", "已完成"]} />
          <div className="matrix">
            {quadrants.map(q=><button key={q} aria-pressed={priority===q} onClick={()=>choosePriority(priority===q?"":q)}>
              {q} · {filtered.filter(t=>t.quadrant===q).length}
            </button>)}
          </div>
          {filtered.filter(t=>!priority || t.quadrant===priority).map((t) => (
            <Task key={t.id} r={t} />
          ))}
          {priority && <button className="more" onClick={()=>choosePriority("")}>清除象限筛选</button>}
          {!filtered.length && (
            <Empty
              title={taskTab === "已完成" ? "还没有完成的计划" : "这里没有待办事项"}
              kind="task"
            />
          )}
        </Section>
        <Section title="执行感悟">
          <div className="hint">在目标里记下的随笔和复盘会汇总到这里。</div>
          <Feed
            items={sortRows(book.rows.filter((r) => r.goal && ["note", "review"].includes(r.kind)))}
          />
        </Section>
      </div>
    </div>
  )
}
export function People() {
  const { book, view, add, now } = useApp()
  const [q, query] = useState(""),
    [tab, set] = useState("全部"),
    [offset, page] = useState(0)
  const all = sortRows(book.rows.filter((r) => r.kind === "person"))
  const list = matches(
    all.filter((r) => tab === "全部" || r.type === tab),
    q,
  )
  const nodes = list.slice(offset * 9, offset * 9 + 9)
  const xy = (i: number) => ({
    x: 50 + 36 * Math.cos((2 * Math.PI * i) / nodes.length - Math.PI / 2),
    y: 50 + 36 * Math.sin((2 * Math.PI * i) / nodes.length - Math.PI / 2),
  })
  const contact = all
    .filter((r) => r.nextDate && r.nextDate >= now)
    .sort((a, b) => a.nextDate.localeCompare(b.nextDate))
  return (
    <div className="stack">
      <div className="cols people">
        <Section
          title="关系网"
          action={
            <button className="more" onClick={() => add("person")}>
              <Plus size={16} />
              添加联系人
            </button>
          }
        >
          <div className="network">
            {nodes.length > 0 && (
              <svg viewBox="0 0 100 100" preserveAspectRatio="none">
                {nodes.map((r, i) => {
                  const p = xy(i),
                    j = nodes.findIndex((x) => x.id === r.person)
                  return (
                    <g key={r.id}>
                      <line
                        x1="50"
                        y1="50"
                        x2={p.x}
                        y2={p.y}
                        strokeWidth=".38"
                        stroke="#acdad1"
                        strokeDasharray="1.5 1"
                      />
                      {j >= 0 && (
                        <line
                          x1={p.x}
                          y1={p.y}
                          x2={xy(j).x}
                          y2={xy(j).y}
                          strokeWidth=".5"
                          stroke="#64b7a7"
                        />
                      )}
                    </g>
                  )
                })}
              </svg>
            )}
            <span className="me">我</span>
            {nodes.map((r, i) => (
              <button
                key={r.id}
                className="node"
                style={{ top: xy(i).y + "%", left: xy(i).x + "%" }}
                onClick={() => view(r)}
              >
                {r.title.slice(0, 5)}
                <small>{r.type}</small>
              </button>
            ))}
            {!nodes.length && <p className="nodehint">添加联系人后，在这里查看彼此的联系。</p>}
          </div>
          {list.length > 9 && (
            <div className="between">
              <button className="more" disabled={!offset} onClick={() => page(offset - 1)}>
                上一组
              </button>
              <small>
                {offset + 1} / {Math.ceil(list.length / 9)}
              </small>
              <button
                className="more"
                disabled={(offset + 1) * 9 >= list.length}
                onClick={() => page(offset + 1)}
              >
                下一组
              </button>
            </div>
          )}
        </Section>
        <div className="stack">
          <Section title="联系计划">
            {all
              .filter((r) => r.nextDate && r.nextDate < now)
              .concat(contact)
              .map((r) => (
                <button className="contact" onClick={() => view(r)} key={r.id}>
                  <b>{r.title}</b>
                  <span className={r.nextDate < now ? "warn" : ""}>{stamp(r.nextDate, now)}</span>
                </button>
              ))}
            {!all.some((r) => r.nextDate) && (
              <p className="hint">给联系人填上「下次联系」，日期会同时出现在日历中。</p>
            )}
          </Section>
          <Section
            title="交往记录"
            action={
              <button className="more" onClick={() => add("note")}>
                <Plus size={17} />
                写随笔
              </button>
            }
          >
            {book.rows.some((r) => r.kind === "note" && r.person) ? (
              <Feed items={sortRows(book.rows.filter((r) => r.kind === "note" && r.person))} />
            ) : (
              <p className="hint">在随笔中关联一个人，就能从这里回看你们的故事。</p>
            )}
          </Section>
        </div>
      </div>
      <Section
        title={"联系人 · " + list.length}
        action={
          <div className="find">
            <Search size={16} />
            <input
              placeholder="搜索姓名或关系"
              value={q}
              onChange={(e) => {
                query(e.target.value)
                page(0)
              }}
            />
          </div>
        }
      >
        <Tabs
          items={["全部", ...Array.from(new Set(all.map((r) => r.type).filter(Boolean)))]}
          value={tab}
          on={(s) => {
            set(s)
            page(0)
          }}
        />
        {list.length ? (
          <Feed items={list} />
        ) : (
          <Empty kind="person" title={all.length ? "没有符合条件的联系人" : "记录第一位重要的人"} />
        )}
      </Section>
    </div>
  )
}
export function Skills() {
  const { book, view, add, pop } = useApp(),
    p = book.profile,
    skills = book.rows.filter((r) => r.kind === "skill"),
    exp = book.rows.filter((r) => r.kind === "resume")
  return (
    <div className="stack">
      <section className="panel profile">
        <div className="portrait">{(p.nick || p.name || "我").slice(-1)}</div>
        <div className="grow">
          <div className="line">
            <h2>{p.name || "我的档案"}</h2>
            <small>{p.headline}</small>
          </div>
          <p>{p.about || p.interests}</p>
          {p.jobPlan && <p>{p.jobPlan}</p>}
        </div>
        <div className="actions">
          <button className="outline" onClick={() => pop({ type: "profile" })}>
            <Pencil size={16} />
            个人资料
          </button>
          <button className="soft" onClick={() => pop({ type: "resume" })}>
            <FileText size={16} />
            预览简历
          </button>
        </div>
      </section>
      <Achievements />
      <div className="cols equal">
        <div className="stack">
          <Section
            title="简历经历"
            action={
              <button className="more" onClick={() => add("resume")}>
                <Plus size={17} />
                添加经历
              </button>
            }
          >
            {categories.resume!.map((t) => {
              const rows = exp.filter((r) => r.type === t)
              return rows.length ? (
                <div key={t} className="resume-group">
                  <h3>{t}</h3>
                  {rows.map((r) => (
                    <button className="resume-item" onClick={() => view(r)} key={r.id}>
                      <div className="between">
                        <b>{r.title}</b>
                        <ChevronRight size={17} />
                      </div>
                      <small>{[r.role, r.period].filter(Boolean).join(" · ")}</small>
                      <p>{r.text}</p>
                    </button>
                  ))}
                </div>
              ) : null
            })}
            {!exp.length && <Empty title="添加教育、实习和项目经历" kind="resume" />}
          </Section>
        </div>
        <div className="stack">
          <Section
            title={"技能清单 · " + skills.length}
            action={
              <button className="more" onClick={() => add("skill")}>
                <Plus size={16} />
                添加技能
              </button>
            }
          >
            {categories.skill!.map((t) => {
              const rows = skills.filter((r) => r.type === t)
              return rows.length ? (
                <div key={t} className="resume-group">
                  <h3>{t}</h3>
                  {rows.map((r) => (
                    <button className="resume-item" key={r.id} onClick={() => view(r)}>
                      <div className="between">
                        <b>{r.title}</b>
                        <Badge kind={r.level === "待评估" ? "goal" : "body"}>
                          {r.level || "待评估"}
                        </Badge>
                      </div>
                      <p>{r.text}</p>
                      {r.learn && <small>练习计划 · {r.learn}</small>}
                    </button>
                  ))}
                </div>
              ) : null
            })}
            {!skills.length && <Empty kind="skill" title="记下你已经会做的事" />}
          </Section>
        </div>
      </div>
    </div>
  )
}
export function Resume() {
  const [personal, include] = useState(false)
  const { book } = useApp(),
    p = book.profile,
    skills = book.rows.filter(
      (r) => r.kind === "skill" && (personal || !["生活技能", "兴趣特长"].includes(r.type)),
    ),
    exp = book.rows.filter((r) => r.kind === "resume")
  const [all, setAll] = useState(false)
  return (
    <Modal title="简历预览" wide>
      <div className="content">
        <div className="between noprint resume-prefs">
          <label className="rowcheck">
            <input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} />
            包含联系方式
          </label>
          <label className="rowcheck">
            <input type="checkbox" checked={personal} onChange={(e) => include(e.target.checked)} />
            包含生活技能和兴趣
          </label>
          {isPhoneApp ? (
            <small>如需打印，请在电脑端打开备份副本。</small>
          ) : (
            <button className="primary" onClick={() => window.print()}>
              <Printer size={17} />
              打印 / 存为 PDF
            </button>
          )}
        </div>
        <article id="cv">
          <h1>{p.name}</h1>
          <p>
            {[p.headline, p.targetCity || p.place, all && p.phone, all && p.email]
              .filter(Boolean)
              .join("　|　")}
          </p>
          <p>{p.about}</p>
          {categories.resume!.map((t) => {
            const list = exp.filter((r) => r.type === t)
            return list.length ? (
              <div key={t}>
                <h2>{t}</h2>
                {list.map((r) => (
                  <section key={r.id}>
                    <div className="between">
                      <b>{r.title}</b>
                      <span>{r.period}</span>
                    </div>
                    <strong>{r.role}</strong>
                    <p>{r.text}</p>
                  </section>
                ))}
              </div>
            ) : null
          })}
          {skills.length > 0 && (
            <>
              <h2>技能</h2>
              {categories.skill!.map((t) => {
                const list = skills.filter((r) => r.type === t)
                return list.length ? (
                  <p key={t}>
                    <b>{t}　</b>
                    {list
                      .map((r) => r.title + (r.level === "学习中" ? "（学习中）" : ""))
                      .join("、")}
                  </p>
                ) : null
              })}
            </>
          )}
        </article>
      </div>
    </Modal>
  )
}
