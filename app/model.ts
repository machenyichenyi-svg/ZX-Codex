import { taskError, cents } from "./planner.ts"
import { EXTRA_METRICS } from "./config.ts"
export const types = [
  "note",
  "body",
  "money",
  "person",
  "skill",
  "resume",
  "review",
  "goal",
  "task",
] as const
export type Kind = (typeof types)[number]
export type Field = Record<string, string>
export type Item = Field & { kind: Kind; id: string; day: string; title: string; text: string }
export interface Book {
  sync?: import("./sync.ts").Index
  schema: 1 | 2
  archiveId?: string
  profile: Field
  rows: Item[]
  receipts?: string[]
  imports?: string[]
  quickHistory?: import("./quick-entry.ts").QuickLog[]
  quickHistoryOff?: boolean
}
export const labels: Record<Kind, string> = {
  body: "身体数据",
  money: "账户余额",
  person: "联系人",
  skill: "技能",
  note: "随笔",
  review: "复盘",
  resume: "简历经历",
  goal: "目标",
  task: "计划",
}
export const categories: Partial<Record<Kind, string[]>> = {
  note: ["日常", "思考", "灵感", "读书", "工作", "学习", "运动", "美食", "心情", "其他"],
  person: ["朋友", "家人", "同学", "同事", "师长", "合作伙伴", "其他"],
  resume: ["教育经历", "工作实习", "项目经历", "荣誉证书", "其他经历"],
  skill: ["专业技能", "职业技能", "通用技能", "生活技能", "兴趣特长"],
  review: ["日复盘", "周复盘", "月复盘", "年复盘", "事件复盘", "项目复盘", "阶段复盘"],
  goal: ["进行中", "计划中", "已完成", "已暂停", "待确认"],
}
export const body: Field = {
  weight: "体重",
  height: "身高",
  waist: "腰围",
  chest: "胸围",
  arm: "臂围",
  hip: "臀围",
  thigh: "大腿围",
  shoulder: "肩宽",
  fat: "体脂率",
  muscle: "肌肉量",
  sleep: "睡眠",
  workout: "运动时长",
  pulse: "静息心率",
  ...Object.fromEntries(Object.entries(EXTRA_METRICS).map(([id, m]) => [id, m.label])),
}
export const units: Field = {
  weight: "kg",
  muscle: "kg",
  fat: "%",
  sleep: "小时",
  workout: "分钟",
  pulse: "次/分",
  ...Object.fromEntries(Object.entries(EXTRA_METRICS).map(([id, m]) => [id, m.unit])),
}
export const accounts: Field = {
  cash: "现金",
  wechat: "微信",
  alipay: "支付宝",
  bank: "银行卡",
  invest: "投资理财",
  other: "其他资产",
  debt: "负债",
}
export const other: Field = {
  aim: "核心目标",
  role: "专业 / 职位 / 角色",
  period: "时间段",
  level: "熟练程度",
  contact: "联系方式",
  nextDate: "下次联系",
  area: "领域",
  due: "截止日期",
  begin: "开始时间", finish: "结束时间", deadline: "截止时刻", quadrant: "四象限",
  stage: "执行状态", part: "身体部位", flow: "流水类型", amount: "金额（元）",
  category: "收支分类", motive: "消费动机",
  mood: "心情",
  gain: "收获与感受",
  change: "哪里可以改进",
  next: "下一步",
  tags: "标签",
  source: "来源",
  doneOn: "完成于",
  doneTime: "完成时刻",
  evidence: "核对依据",
  custom: "其他指标",
  fromDay: "复盘开始日",
  learn: "提升计划",
  met: "认识的契机",
  dob: "生日",
}
export const bio: Field = {
  name: "姓名",
  nick: "称呼",
  motto: "首页寄语",
  birthday: "生日",
  place: "所在城市",
  headline: "职业或求职方向",
  targetCity: "求职城市",
  jobPlan: "求职时间与计划",
  schoolStatus: "学籍情况",
  targetWeight: "目标体重（kg）",
  phone: "手机",
  email: "邮箱",
  about: "个人简介",
  interests: "兴趣爱好",
  more: "其他个人信息",
}
export const named: Field = {
  person: "关联人物",
  goal: "关联目标",
  skill: "关联技能",
  origin: "关联记录",
}
export const levelList = ["待评估", "学习中", "入门", "能独立完成", "熟练", "精通"]
export const areas = ["学习", "职业", "财务", "身体", "社交", "生活", "创作", "其他"]
export const has = (v: unknown) => v !== undefined && v !== null && v !== ""
export const money = (n: number) =>
  n.toLocaleString("zh-CN", { maximumFractionDigits: 2, minimumFractionDigits: 2 })
export const dateOf = (d: string) => new Date(d + "T12:00:00Z")
export const shift = (d: string, n: number) =>
  new Date(+dateOf(d) + n * 86400000).toISOString().slice(0, 10)
export const today = (t = Date.now()) => new Date(t + 28800000).toISOString().slice(0, 10)
export const month = (d: string, n: number) => {
  const dt = dateOf(d.slice(0, 7) + "-01")
  dt.setUTCMonth(dt.getUTCMonth() + n)
  return dt.toISOString().slice(0, 10)
}
export const pretty = (day: string, year = true) =>
  day
    ? (year ? day.slice(0, 4) + "年" : "") +
      Number(day.slice(5, 7)) +
      "月" +
      Number(day.slice(8, 10)) +
      "日"
    : "日期待补"
export const monday = (day: string) => shift(day, -((dateOf(day).getUTCDay() + 6) % 7))
export function interval(type: string, d: string) {
  if (!d) return ""
  return type === "周复盘"
    ? monday(d)
    : type === "月复盘"
      ? d.slice(0, 7) + "-01"
      : type === "年复盘"
        ? d.slice(0, 4) + "-01-01"
        : d
}
export const sortRows = (rows: Item[]) => [...rows].sort((a, b) => b.day.localeCompare(a.day))
export function metric(r: Field, key: string) {
  const val = r[key]
  return key in accounts ? "¥" + money(+val) : val + " " + (units[key] || "cm")
}
export function totals(rows: Item[], fields: Field) {
  const result: Field = {}
  for (const item of sortRows(rows))
    for (const key of Object.keys(fields))
      if (has(item[key]) && !has(result[key])) result[key] = item[key]
  return result
}
export const sum = (v: Field) =>
  Object.keys(accounts).reduce(
    (a, b) => a + Math.round(Number(v[b] || 0) * 100) * (b === "debt" ? -1 : 1),
    0,
  ) / 100
export function series(rows: Item[], field: string) {
  const data: { day: string; v: number }[] = []
  const acc: Field = {}
  for (const r of sortRows(rows).reverse()) {
    if (field === "total")
      for (const key of Object.keys(accounts)) if (has(r[key])) acc[key] = r[key]
    if (!r.day || (field !== "total" && !has(r[field]))) continue
    const v = field === "total" ? sum(acc) : Number(r[field])
    if (data.length && data[data.length - 1].day === r.day) data.pop()
    data.push({ day: r.day, v })
  }
  return data
}
export function brief(r: Item, show = true) {
  if (r.kind === "money" && r.flow) return show ? "¥" + r.amount + " " + r.text : "流水已隐藏"
  if (r.kind === "money" && !show) return "余额已隐藏"
  const f = r.kind === "body" ? body : r.kind === "money" ? accounts : null
  if (f)
    return (
      Object.keys(f)
        .filter((k) => has(r[k]))
        .map((k) => f[k] + " " + metric(r, k))
        .join("　") ||
      r.custom ||
      r.text
    )
  return [
    r.role,
    (r.text === r.title ? r.gain || r.text : r.text) ||
      r.gain ||
      r.next ||
      r.met ||
      r.area ||
      r.type,
  ]
    .filter(Boolean)
    .join(" · ")
}
export const linked = (a: Item, b: Item) =>
  Object.keys(named).some((k) => a[k] === b.id || b[k] === a.id)
export function tags(s: string) {
  return (s || "").split(/[\s,，#、]+/).filter(Boolean)
}
export const calendarDay = (r: Item) =>
  r.kind === "goal" ? r.due : r.kind === "person" ? r.nextDate || r.day : r.day
export function activeOn(r: Item, d: string) {
  return (
    (!r.monthOnly && (calendarDay(r) === d || r.day === d)) ||
    r.doneOn === d ||
    r.due === d ||
    r.nextDate === d
  )
}
export const monthLabel = (s: string) => s.slice(0, 4) + "年" + Number(s.slice(5, 7)) + "月"
export function draft(kind: Kind, day: string, init: Field = {}): Item {
  return {
    kind,
    id: "",
    day,
    title: "",
    text: "",
    type: categories[kind]?.[0] || "",
    ...(kind === "skill"
      ? { level: "待评估" }
      : kind === "goal"
        ? { area: "生活" }
        : kind === "review"
          ? { fromDay: day }
          : {}),
    ...init,
  } as Item
}
export function validate(r: Item) {
  if (r.kind === "task" && taskError(r)) return taskError(r)
  if (r.kind === "money" && r.flow) {
    if (!isDay(r.day) || r.day > today()) return "请选择今天或之前的日期。"
    if (!["收入","支出","转账"].includes(r.flow) || !r.category?.trim()) return "请填写收支分类。"
    if (!cents(r.amount)) return "金额须大于零，整数最多十位，最多两位小数。"
    return ""
  }
  if (!r.title.trim() && !["money", "body", "review", "note"].includes(r.kind))
    return "请填写名称。"
  if (r.kind === "note" && !r.text.trim() && !r.title.trim() && !r.gain?.trim())
    return "写下标题、正文或一条感悟就能保存。"
  if (r.kind === "review" && ![r.text, r.aim, r.gain, r.next, r.change].some((x) => x?.trim()))
    return "至少记录一项复盘内容。"
  if (["body", "money"].includes(r.kind)) {
    const obj = r.kind === "money" ? accounts : body
    if (!Object.keys(obj).some((k) => has(r[k])) && !(r.kind === "body" && (r.custom?.trim() || (r.part && r.text.trim()))))
      return "请先填写一项数据。"
    for (const k of Object.keys(obj)) {
      if (!has(r[k])) continue
      const n = Number(r[k])
      if (
        !Number.isFinite(n) ||
        n < 0 ||
        (k === "fat" && n > 100) ||
        (k === "sleep" && n > 24) ||
        n > 999999999999 ||
        ([
          "weight",
          "height",
          "waist",
          "arm",
          "chest",
          "pulse",
          "hip",
          "thigh",
          "shoulder",
        ].includes(k) &&
          n === 0)
      )
        return "请检查" + obj[k] + "的数值。"
    }
  }
  if (r.kind === "review" && r.fromDay > r.day) return "开始日期要早于或等于结束日期。"
  if (r.kind === "goal" && r.due && r.day && r.due < r.day) return "截止日期不能早于开始日期。"
  if (["body", "money", "review", "note"].includes(r.kind) && r.day > today())
    return "这条记录的日期还没到。未来的安排可以添加为计划。"
  return ""
}
export function prepare(r: Item): Item {
  const row = {
    ...r,
    id:
      r.id ||
      Array.from(crypto.getRandomValues(new Uint8Array(16)), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join(""),
    title:
      r.title.trim() ||
      ({ body: "身体测量", money: r.flow ? r.flow + " · " + r.category : "余额快照", review: r.type } as Field)[r.kind] ||
      (r.text.trim() || r.gain?.trim() || "随笔").split("\n")[0].slice(0, 32),
  }
  return row
}
export function insert(book: Book, row: Item, tasks: string[], taskDate: string) {
  const rows = book.rows.slice(),
    idx = rows.findIndex((x) => x.id === row.id)
  if (idx !== -1) rows[idx] = row
  else rows.unshift(row)
  if (row.kind === "goal")
    for (const s of tasks.slice().reverse()) {
      if (s.trim())
        rows.unshift(prepare(draft("task", taskDate, { goal: row.id, title: s.trim() })))
    }
  return { ...book, rows }
}
export function removeRow(book: Book, id: string) {
  const rows = book.rows
    .filter((r) => r.id !== id)
    .map((r) => {
      const o = { ...r }
      for (const k of Object.keys(named)) if (o[k] === id) delete o[k]
      return o
    })
  return { ...book, rows }
}
function fields(x: any) {
  return (
    x &&
    typeof x === "object" &&
    !Array.isArray(x) &&
    Object.entries(x).every(
      ([k, v]) =>
        /^[A-Za-z][a-zA-Z0-9]{0,40}$/.test(k) &&
        !["constructor", "toString", "prototype"].includes(k) &&
        typeof v === "string",
    )
  )
}
export function isDay(s: string) {
  return (
    /^\d{4}-\d\d-\d\d$/.test(s) &&
    s >= "1000-01-01" &&
    s <= "9998-12-31" &&
    !isNaN(+dateOf(s)) &&
    dateOf(s).toISOString().slice(0, 10) === s
  )
}
export function parseBook(s: string): Book {
  const b = JSON.parse(s)
  const ids = new Set()
  if (![1,2].includes(b?.schema) || !fields(b.profile) || !Array.isArray(b.rows)) throw Error("格式错误")
  if (b.quickHistoryOff!==undefined && typeof b.quickHistoryOff!=="boolean") throw Error("快记偏好格式错误")
  if (b.quickHistory!==undefined) {
    if(!Array.isArray(b.quickHistory)) throw Error("快记历史格式错误")
    for(const log of b.quickHistory) {
      if(!log || typeof log.id!=="string" || !isDay(log.day) || typeof log.text!=="string" ||
        !Array.isArray(log.changes) || !log.changes.length) throw Error("快记历史格式错误")
      for(const change of log.changes) {
        if(!change || !fields(change.after) || !change.after.id ||
          (change.before!==undefined && (!fields(change.before) || change.before.id!==change.after.id)))
          throw Error("快记记录格式错误")
      }
    }
  }
  if (b.schema === 2 && (typeof b.archiveId !== "string" ||
      !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(b.archiveId)))
    throw Error("档案编号错误")
  for (const k of ["receipts", "imports"])
    if (
      b[k] !== undefined &&
      (!Array.isArray(b[k]) || b[k].some((x: unknown) => typeof x !== "string"))
    )
      throw Error("批次格式错误")
  for (const row of b.rows) {
    if (
      !fields(row) ||
      !row.id?.trim() ||
      ids.has(row.id) ||
      !types.includes(row.kind) ||
      !["day", "text", "title"].every((k) => typeof row[k] === "string")
    )
      throw Error("记录格式错误")
    for (const k of ["day", "fromDay", "due", "nextDate", "doneOn", "dob"])
      if (row[k] && !isDay(row[k])) throw Error("日期错误")
    if (row.kind === "money" && row.flow &&
      (!cents(row.amount) || !row.category?.trim() || !["收入","支出","转账"].includes(row.flow)
        || Object.keys(accounts).some(k=>has(row[k])))) throw Error("流水格式错误")
    if (row.kind === "body" || row.kind === "money")
      for (const k of Object.keys(row.kind === "body" ? body : accounts))
        if (has(row[k]) && !Number.isFinite(+row[k])) throw Error("数字错误")
    ids.add(row.id)
  }
  return b
}
