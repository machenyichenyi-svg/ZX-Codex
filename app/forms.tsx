import { resumeFields } from "./progress"
import { useState, FormEvent, ReactNode } from "react"
import { Check, Link2, Trash2, Pencil, Eye } from "lucide-react"
import { clock, quadrants } from "./planner"
import { breakdown, modes, overlaps, series } from "./agenda"
import {
  validate,
  prepare,
  insert,
  removeRow,
  accounts,
  areas,
  bio,
  body,
  units,
  other,
  named,
  metric,
  tags,
  labels,
  interval,
  has,
  linked,
  sortRows,
  pretty,
  monthLabel,
  month,
  shift,
  brief,
  categories,
  levelList,
  Item,
  Field,
} from "./model"
import { useApp, Modal, verbs, Pick, Badge, Feed, Task } from "./ui"

function leave(dirty: boolean, pop: (a: null) => void) {
  if (!dirty || window.confirm("放弃本次尚未保存的修改？")) pop(null)
}
function Footer({
  cancel,
  error,
  children,
}: {
  cancel: () => void
  error?: string
  children?: ReactNode
}) {
  const { busy, error: remote } = useApp()
  return (
    <div className="dialog-foot">
      {(error || remote) && (
        <div role="alert" className="error">
          {error || remote}
        </div>
      )}
      {children}
      <button type="button" className="outline" disabled={busy} onClick={cancel}>
        取消
      </button>
      <button type="submit" className="primary" disabled={busy}>
        <Check size={18} />
        {busy ? "保存中…" : "保存"}
      </button>
    </div>
  )
}
export function Profile() {
  const { book, save, pop } = useApp()
  const [val, set] = useState(book.profile)
  const cancel = () => leave(val !== book.profile, pop)
  return (
    <Modal title="编辑个人档案" onExit={cancel}>
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          if (await save({ ...book, profile: val }, "已更新个人档案")) pop(null)
        }}
      >
        <div className="content gridform">
          {Object.entries(bio).map(([k, n]) => (
            <label
              key={k}
              className={
                ["motto", "about", "interests", "more", "jobPlan", "schoolStatus"].includes(k)
                  ? "full"
                  : ""
              }
            >
              {n}
              {["about", "more", "jobPlan"].includes(k) ? (
                <textarea
                  value={val[k] || ""}
                  rows={3}
                  onChange={(e) => set({ ...val, [k]: e.target.value })}
                />
              ) : (
                <input
                  type={k === "birthday" ? "date" : k === "email" ? "email" : "text"}
                  value={val[k] || ""}
                  required={k === "name"}
                  maxLength={k === "motto" ? 80 : 100}
                  onChange={(e) => set({ ...val, [k]: e.target.value })}
                />
              )}
            </label>
          ))}
        </div>
        <Footer cancel={cancel} />
      </form>
    </Modal>
  )
}
const titleLabel: Field = {
  note: "标题",
  review: "复盘主题",
  goal: "目标名称",
  task: "具体行动",
  resume: "学校、公司或项目名称",
  skill: "技能名称",
  person: "姓名或称呼",
  body: "记录名称",
  money: "记录名称",
}
const textLabel: Field = {
  note: "发生了什么，有什么想法？",
  review: "发生了什么？结果如何？",
  goal: "怎样才算完成？",
  task: "行动说明",
  skill: "能做什么？有哪些作品或例子？",
  resume: "职责、方法与成果",
  body: "训练与身体感受",
  money: "余额变动说明",
  person: "近况与相处细节",
}
export function Editor({ original }: { original: Item }) {
  const { book, save, pop, hide, now } = useApp()
  const [repeat, cycle] = useState("")
  const [count, times] = useState("7")
  const [gap, space] = useState("2")
  const [spread, distribute] = useState(false)
  const [v, put] = useState(original),
    [err, fault] = useState(""),
    [steps, plan] = useState(""),
    [when, schedule] = useState(v.day || now)
  const k = v.kind,
    editing = !!original.id
  const change = (key: string, value: string) => {
    const next = { ...v, [key]: value }
    if (k === "review" && (key === "day" || key === "type") && next.day)
      next.fromDay = interval(next.type, next.day)
    if (k === "goal" && key === "day") schedule(value)
    put(next)
    fault("")
  }
  const cancel = () => leave(v !== original || !!steps, pop)
  const inp = (
    key: string,
    name: string,
    typ = "text",
    placeholder = "",
    req = false,
    full = false,
    unit = "",
  ) => (
    <label className={full ? "full" : ""} key={key}>
      {name}
      {req && <i> *</i>}
      <div className="input-with">
        {typ === "area" ? (
          <textarea
            value={v[key] || ""}
            rows={key === "text" && ["note", "review", "resume"].includes(k) ? 5 : 3}
            maxLength={50000}
            onChange={(e) => change(key, e.target.value)}
            required={req}
            placeholder={placeholder}
          />
        ) : (
          <input
            type={typ}
            value={v[key] || ""}
            maxLength={key === "title" ? 160 : 800}
            min={typ === "number" ? "0" : typ === "date" ? "1000-01-01" : undefined}
            step={typ === "number" ? (k === "money" ? "0.01" : "any") : undefined}
            max={
              typ === "date"
                ? ["body", "note", "money", "review"].includes(k)
                  ? now
                  : "9998-12-31"
                : undefined
            }
            placeholder={placeholder}
            required={req}
            onChange={(e) => change(key, e.target.value)}
          />
        )}
        {unit && <span>{unit}</span>}
      </div>
    </label>
  )
  const sel = (key: string, name: string, opts: (string | [string, string])[], full = false) => (
    <label key={key} className={full ? "full" : ""}>
      {name}
      <Pick label={name} value={v[key] || ""} choices={opts} on={(value) => change(key, value)} />
    </label>
  )
  const link = (key: string, filter: (r: Item) => boolean = (r) => r.kind === key) => {
    const list = sortRows(book.rows).filter((r) => filter(r) && r.id !== v.id)
    if (!list.length) return null
    return sel(key, named[key], [
      ["", "不关联"],
      ...list.map(
        (r) =>
          [r.id, (r.kind === "money" && hide ? "余额快照" : r.title).slice(0, 40)] as [
            string,
            string,
          ],
      ),
    ])
  }
  const related = v.origin && book.rows.find((x) => x.id === v.origin)
  const dateLabel: Field = {
    person: "最近联系日",
    task: "计划日期",
    goal: "开始日期",
    review: "复盘结束日",
    skill: "更新日期",
    resume: "归档日期",
  }
  const optional = ["body", "money", "review", "note"].includes(k)
  const day = v.monthOnly ? (
    <label>
      记录月份
      <input
        type="month"
        required
        value={v.monthOnly}
        max={now.slice(0, 7)}
        onChange={(e) => {
          const mo = e.target.value
          if (!mo) return
          const end = shift(month(mo + "-01", 1), -1)
          put({
            ...v,
            monthOnly: mo,
            day: end > now ? now : end,
            ...(k === "review" ? { fromDay: mo + "-01" } : {}),
          })
        }}
      />
    </label>
  ) : (
    inp(
      "day",
      dateLabel[k] || "记录日期",
      "date",
      "",
      !["task", "goal", "skill", "resume", "person"].includes(k) &&
        !(editing && original.day === ""),
      false,
    )
  )
  const heading = inp(
    "title",
    titleLabel[k],
    "text",
    optional ? "选填，可自动生成" : "",
    !optional,
    true,
  )
  const text = inp(
    "text",
    v.template === "achievement" ? "我亲自做了什么？" : textLabel[k],
    "area",
    k === "note"
      ? "从今天最想记住的一个细节开始…"
      : k === "goal"
        ? "写下能衡量的结果或完成标准"
        : "",
    false,
    true,
  )
  const cat = categories[k]
    ? sel(
        "type",
        (
          {
            person: "关系分组",
            goal: "状态",
            resume: "经历类型",
            skill: "技能分类",
            review: "复盘类型",
          } as Field
        )[k] || "分类",
        categories[k]!,
      )
    : null
  const recalled =
    k === "review" && v.day
      ? sortRows(
          book.rows.filter(
            (r) =>
              r.id !== v.id &&
              r.day &&
              r.day >= (v.fromDay || v.day) &&
              r.day <= v.day &&
              (!v.goal || r.goal === v.goal || r.id === v.goal),
          ),
        )
      : []
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const issue = validate(v)
    if (issue) {
      fault(issue)
      return
    }
    const r = prepare(v)
    if (k === "task" && r.doneOn !== original.doneOn) r.doneTime = r.doneOn ? clock() : ""
    if (k === "money" && r.flow) {
      r.title = r.flow + " · " + r.category.trim()
      if (r.flow !== "支出") delete r.motive
    }
    if (k === "goal" && r.type === "已完成" && !r.doneOn) r.doneOn = now
    if (k === "goal" && r.type !== "已完成") delete r.doneOn
    const next = insert(book, r, [], when || now)
    let message = ""
    try {
      if (k === "goal" && steps.trim()) {
        const parts = breakdown(book.rows,r,steps,when,spread)
        next.rows.unshift(...parts)
        message = "目标已保存，新增 " + parts.length + " 项行动"
      }
      if (k === "task") {
        let items = [r]
        if (!editing && repeat) {
          const batch = series(book.rows,r,repeat,+count,+gap)
          items = batch.items
          if (!items.length) return fault("这些计划已存在，无需重复添加。")
          next.rows = [...items,...book.rows]
          message = "新增 " + items.length + " 项，跳过重复 " + batch.skipped + " 项"
        }
        const clashes = items.flatMap(t => {
          const other = book.rows.find(x=>overlaps(t,x))
          return other ? [t.day + " · " + other.title] : []
        })
        if (message || clashes.length) {
          const preview = message ? [message,items[0].day + " 至 " + items[items.length-1].day] : []
          if (clashes.length) preview.push(clashes.length + " 项时间冲突：",...clashes.slice(0,4))
          if (!window.confirm([...preview,"确认保存？"].join("\n"))) return
        }
      }
    } catch (e) {
      return fault(e instanceof Error ? e.message : "请检查排期。")
    }
    if (await save(next, message || (editing ? "已保存修改" : "已添加" + labels[k])))
      pop(!editing && (r.next || k === "review") ? { type: "detail", id: r.id } : null)
  }
  return (
    <Modal title={k === "money" && v.flow ? "收支流水" : editing ? "编辑" + labels[k] : verbs[k]} onExit={cancel} wide={k === "body"}>
      <form onSubmit={submit} autoComplete="off">
        <div className="content gridform">
          {related && (
            <div className="notice full">
              <Link2 size={16} />
              来自{labels[related.kind]} ·{" "}
              {hide && related.kind === "money" ? "余额快照" : related.title}
            </div>
          )}
          {k !== "body" && k !== "money" && heading}
          {cat}
          {k === "review" && !v.monthOnly && inp("fromDay", "复盘开始日", "date", "", true)}
          {day}
          {k === "money" && v.flow ? (
            <>
              {sel("flow","类型",["支出","收入","转账"])}
              {inp("amount","金额（元）","number","0.00",true)}
              {inp("category","分类","text","如餐饮、交通、工资",true)}
              {v.flow==="支出" && sel("motive","消费动机",["未判断","刚需","欲望"])}
              {inp("text","备注","area","记录用途",false,true)}
              <small className="full">流水不修改账户余额，转账不计入收支。</small>
            </>
          ) : k === "body" || k === "money" ? (
            <>
              <p className="full notice">
                {k === "body"
                  ? "只填本次测量的项目。体重按公斤记录，围度按厘米记录。"
                  : "记录账户总余额（元）。空白保留该账户上次的余额，清零请填 0。负债填正数，汇总时会扣除。"}{" "}
              </p>
              <div className={"full numbers " + k}>
                {Object.entries(k === "body" ? body : accounts).map(([a, n]) =>
                  inp(a, n, "number", "—", false, false, k === "money" ? "元" : units[a] || "cm"),
                )}
              </div>
              {k === "body" &&
                inp(
                  "custom",
                  v.part ? v.part + " · 部位记录" : "其他指标",
                  "area",
                  "如左臂、右臂、体能表现，写上数值和单位",
                  false,
                  true,
                )}
              {text}
              {heading}
            </>
          ) : null}
          {k === "note" && (
            <>
              {text}
              {inp("gain", "感悟与收获", "area", "这件事改变了我的哪些想法？", false, true)}
              {inp("mood", "心情", "text", "如平静、欣喜、困惑")}
              {inp("next", "接下来想做什么")}
            </>
          )}
          {k === "review" && (
            <>
              {recalled.length > 0 && (
                <details className="full recall">
                  <summary>回看这段时间的 {recalled.length} 条记录</summary>
                  {recalled.map((x) => (
                    <div key={x.id}>
                      <b>
                        {pretty(x.day, false)}　{hide && x.kind === "money" ? "余额快照" : x.title}
                      </b>
                      <p>{brief(x, !hide)}</p>
                    </div>
                  ))}
                </details>
              )}
              {inp("aim", "核心目标", "area", "", false, true)}
              {text}
              {v.template === "achievement" &&
                inp("evidence", "核对依据（仅保存在档案）", "area", "", false, true)}
              {inp(
                "gain",
                v.template === "achievement" ? "已经确认的结果" : "做得好的地方、收获和体会",
                "area",
                "",
                false,
                true,
              )}
              {inp("change", "哪里需要改进？", "area", "", false, true)}
              {inp("next", "下一步行动", "area", "保存后可直接加入计划", false, true)}
            </>
          )}
          {k === "person" && (
            <>
              {inp("contact", "联系方式")}
              {inp("dob", "生日", "date")}
              {inp("nextDate", "下次联系", "date")}
              {inp("met", "如何认识的", "text", "", false, true)}
              {text}
              {link("person")}
            </>
          )}
          {k === "resume" && related && (
            <p className="notice full">
              请逐句核对，只保留真实、可公开的内容。这是独立草稿，后续修改原记录不会自动改写简历。
            </p>
          )}
          {k === "resume" && (
            <>
              {inp("period", "时间段", "text", "如 2026.07 — 2026.10")}
              {inp("role", "专业、职位或角色")}
              {text}
            </>
          )}
          {k === "skill" && (
            <>
              {sel("level", "掌握程度", levelList)}
              {text}
              {inp("learn", "下一步怎么练？", "area", "", false, true)}
            </>
          )}
          {k === "task" && (
            <>
              {inp("begin","开始时间","time")}
              {inp("finish","结束时间","time")}
              {!editing && <>
                <label>重复
                  <select value={repeat} onChange={e=>cycle(e.target.value)}>
                    <option value="">不重复</option>
                    {modes.map(m=><option key={m}>{m}</option>)}
                  </select>
                </label>
                {repeat && <label>总次数（含首次）
                  <input type="number" min="2" max="100" required value={count} onChange={e=>times(e.target.value)} />
                </label>}
                {repeat==="自定义" && <label>每隔多少天执行一次
                  <input type="number" min="1" max="365" required value={gap} onChange={e=>space(e.target.value)} />
                </label>}
                {repeat && <small className="full">生成独立行动，截止日期同步顺延。{repeat==="工作日" ? "按周一至周五安排。" : repeat==="每月" ? "当月无对应日期时排在月末。" : ""}</small>}
              </>}
              {inp("due","截止日期","date")}
              {inp("deadline","截止时刻","time")}
              {sel("quadrant","四象限",[["","未分类"],...quadrants])}
              {!v.doneOn && sel("stage","执行状态",[["","未开始"],"进行中"])}
              {link("goal")}
              {text}
              {inp("gain", "执行后的感受与收获", "area", "", false, true)}
              <label className="full rowcheck">
                <input
                  type="checkbox"
                  checked={!!v.doneOn}
                  onChange={(e) => change("doneOn", e.target.checked ? now : "")}
                />
                已完成
              </label>
            </>
          )}
          {k === "goal" && (
            <>
              {sel("area", "所属领域", areas)}
              {inp("due", "截止日期", "date")}
              {text}
              <label className="full">
                {editing ? "追加行动计划" : "拆成行动计划"}
                <textarea
                  value={steps}
                  rows={3}
                  placeholder="每行一件事，之后可以分别改期和勾选"
                  onChange={(e) => plan(e.target.value)}
                />
              </label>
              {steps.trim() && (
                <label className="full rowcheck">
                  <input type="checkbox" checked={spread} onChange={e=>distribute(e.target.checked)} />
                  每天安排一步
                </label>
              )}
              {steps.trim() && (
                <label>
                  {spread ? "首项日期" : "计划日期"}
                  <input
                    type="date"
                    value={when}
                    onChange={(e) => schedule(e.target.value)}
                    required
                  />
                </label>
              )}
            </>
          )}
          {k !== "task" && k !== "goal" && link("goal")}
          {["note", "review", "task"].includes(k) && link("person")}
          {["resume", "note", "review", "task", "goal"].includes(k) && link("skill")}
          {inp("tags", "标签", "text", "用空格分隔，可自定义", false, true)}
          {v.source && <small className="full">资料来源 · {v.source}</small>}
        </div>
        <Footer error={err} cancel={cancel} />
      </form>
    </Modal>
  )
}
export function Detail({ r }: { r: Item }) {
  const { book, edit, add, save, pop, hide, mask, busy, error, now } = useApp()
  const [del, setDel] = useState(false)
  const masked = r.kind === "money" && hide
  const metrics = r.kind === "body" ? body : r.kind === "money" ? accounts : {}
  const rel = sortRows(book.rows.filter((x) => linked(x, r) && x.id !== r.id))
  const tasks = rel.filter((x) => x.kind === "task" && (x.goal === r.id || x.origin === r.id))
  const rest = rel.filter((x) => !tasks.includes(x))
  const next = () =>
    add(
      "task",
      {
        title: r.next?.includes("\n") ? "" : r.next || r.learn || "",
        origin: r.id,
        goal: r.kind === "goal" ? r.id : r.goal || "",
        person: r.kind === "person" ? r.id : r.person || "",
        skill: r.kind === "skill" ? r.id : r.skill || "",
      },
      r.nextDate || now,
    )
  return (
    <Modal title={labels[r.kind] + "详情"}>
      <div className="content stack">
        <div className="line">
          <Badge kind={r.kind}>{r.type || labels[r.kind]}</Badge>
          <small>
            {r.monthOnly
              ? monthLabel(r.monthOnly)
              : !r.day && r.kind === "task"
                ? "待安排"
                : r.period || pretty(r.day)}
          </small>
          {r.doneOn && <Badge kind="body">已完成</Badge>}
        </div>
        <h2 className="entrytitle">{masked ? "账户余额" : r.title}</h2>
        {masked ? (
          <button className="outline" onClick={mask}>
            <Eye size={17} />
            显示财务详情
          </button>
        ) : (
          <>
            {Object.keys(metrics).length > 0 && (
              <div className="values">
                {Object.entries(metrics).map(([key, n]) =>
                  has(r[key]) ? (
                    <div key={key}>
                      <small>{n}</small>
                      <b>{metric(r, key)}</b>
                    </div>
                  ) : null,
                )}
              </div>
            )}
            {r.aim && (
              <div className="point">
                <small>核心目标</small>
                <p className="prose">{r.aim}</p>
              </div>
            )}
            {r.text &&
              (r.kind === "review" ? (
                <div className="point">
                  <small>{r.template === "achievement" ? "我亲自做了什么" :
                    r.template==="lifeDecision" ? "决策原因" : r.template==="lifeEvent" ? "经历详情" :
                    r.template==="sleepTrial" ? "实验内容" : "完成情况"}</small>
                  <p className="prose">{r.text}</p>
                </div>
              ) : (
                <p className="prose">{r.text}</p>
              ))}
            {Object.entries(other).map(
              ([key, label]) =>
                !["tags", "aim", "period"].includes(key) && !(key==="stage" && r.doneOn) &&
                !(r.monthOnly && key === "fromDay") &&
                r[key] && (
                  <div key={key} className="point">
                    <small>
                      {r.template === "achievement" && key === "gain" ? "已确认结果" :
                        key==="gain"&&["lifeDecision","sleepTrial"].includes(r.template)?"结果":label}
                    </small>
                    <p className="prose">{r[key]}</p>
                  </div>
                ),
            )}
            {r.tags && (
              <div className="actions">
                {tags(r.tags).map((t, i) => (
                  <span className="hash" key={i}>
                    # {t}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
        {tasks.length > 0 && (
          <div>
            <h3>行动计划</h3>
            {tasks.map((t) => (
              <Task key={t.id} r={t} />
            ))}
          </div>
        )}
        {rest.length > 0 && (
          <div>
            <h3>关联记录</h3>
            <Feed items={rest} />
          </div>
        )}
        <div className="actions">
          {r.kind !== "review" && (
            <button
              className="soft"
              onClick={() =>
                add("review", {
                  origin: r.id,
                  goal: r.kind === "goal" ? r.id : r.goal || "",
                  title: "复盘 · " + (masked ? "财务" : r.title).slice(0, 140),
                  type: "事件复盘",
                  fromDay: r.day && r.day <= now ? r.day : now,
                })
              }
            >
              写复盘
            </button>
          )}
          {r.kind !== "task" && !(r.template === "achievement" && tasks.length > 0) && (
            <button className="soft" onClick={next}>
              {(r.next && !r.next.includes("\n")) || r.learn ? "把下一步加入计划" : "添加计划"}
            </button>
          )}
          {["goal", "person", "skill", "task"].includes(r.kind) && (
            <button
              className="soft"
              onClick={() =>
                add("note", {
                  origin: r.id,
                  goal: r.kind === "goal" ? r.id : r.goal || "",
                  person: r.kind === "person" ? r.id : r.person || "",
                  skill: r.kind === "skill" ? r.id : r.skill || "",
                })
              }
            >
              记下感受
            </button>
          )}
          {["skill", "review", "task", "note"].includes(r.kind) && (
            <button className="soft" onClick={() => add("resume", resumeFields(r))}>
              整理到简历
            </button>
          )}
        </div>
      </div>
      <div className="dialog-foot">
        {error && <div className="error">{error}</div>}
        {del ? (
          <>
            <div className="error">确认删除这条记录？关联内容会保留，关联关系会解除。</div>
            <button className="outline" onClick={() => setDel(false)}>
              取消
            </button>
            <button
              className="danger"
              disabled={busy}
              onClick={async () => {
                if (await save(removeRow(book, r.id), "已删除记录")) pop(null)
              }}
            >
              确认删除
            </button>
          </>
        ) : (
          <>
            <button className="ghost dangertext" onClick={() => setDel(true)}>
              <Trash2 size={17} />
              删除
            </button>
            <div className="grow" />
            <button className="primary" onClick={() => edit(r)}>
              <Pencil size={16} />
              编辑
            </button>
          </>
        )}
      </div>
    </Modal>
  )
}
