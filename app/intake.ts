import { EXTRA_METRICS } from "./config.ts"
import {
  type Book,
  type Item,
  type Field,
  type Kind,
  accounts,
  body,
  bio,
  draft,
  sortRows,
  brief,
  prepare,
  validate,
  parseBook,
  shift,
  today,
  month,
  monday,
  interval,
} from "./model.ts"
export type Change = {
  kind: Kind | "profile"
  key: string
  label: string
  updated: boolean
  description: string
  previous?: string
  field?: string
  value?: string
  row?: Item
}
export type Scan = {
  changes: Change[]
  skipped: number
  warnings: string[]
  fingerprint: string
  duplicate: boolean
}
const clean = (s: string) =>
  s
    .normalize("NFKC")
    .trim()
    .replace(/^[>\s#*•✅✓·\-]+/u, "")
    .replace(/^\d{1,3}\s*[.)、](?!\d)\s*/, "")
    .replace(/\*\*|__/g, "")
    .trim()
const norm = (v: string) =>
  v
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[\s*#✅•·。！？,，:：|｜]/gu, "")
const short = (s: string, n = 36) => (s.length > n ? s.slice(0, n) + "…" : s)
const pad = (n: number) => String(n).padStart(2, "0")
function signature(s: string) {
  let a = 17,
    b = 23
  for (let i = 0; i < s.length; i++) {
    a = (Math.imul(a, 31) + s.charCodeAt(i)) | 0
    b = Math.imul(b, 131) ^ s.charCodeAt(i)
  }
  return s.length.toString(36) + "." + (a >>> 0).toString(36) + "." + (b >>> 0).toString(36)
}
function dayIn(s: string, base: string) {
  const m = s.match(
    /(?:^|[^\d])(?:(20\d\d)\s*[年./-]\s*)?(\d{1,2})\s*(月|[./-])\s*(\d{1,2})(?:日|号|(?=[^\d]|$))/,
  )
  if (
    !m ||
    (!m[1] &&
      (m[3] === "." ||
        (m[3] !== "月" &&
          /^\s*(?:元|米|斤|月|kg|cm|分钟|小时|次|%)/i.test(s.slice(m.index! + m[0].length)))))
  )
    return ""
  const gap = +m[2] - Number(base.slice(5, 7))
  const year = +base.slice(0, 4) + (gap <= -9 ? 1 : gap >= 9 ? -1 : 0)
  const d = (m[1] || year) + "-" + pad(+m[2]) + "-" + pad(+m[4]),
    date = new Date(d + "T00:00Z")
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === d ? d : "invalid"
}
function relIn(s: string, base: string) {
  const rel: Record<string, number> = {
    前天: -2,
    昨天: -1,
    昨日: -1,
    今天: 0,
    今天早上: 0,
    今早: 0,
    今日: 0,
    今晚: 0,
    明天: 1,
    明早: 1,
    明晚: 1,
    后天: 2,
  }
  for (const key in rel) if (s.includes(key)) return shift(base, rel[key])
  const m = s.match(/(下|上|这|本)?(?:周|星期)([一二三四五六日天])/)
  return m
    ? shift(
        monday(base),
        (m[1] === "下" ? 7 : m[1] === "上" ? -7 : 0) +
          "一二三四五六日天".indexOf(m[2].replace("天", "日")),
      )
    : ""
}
const stripDate = (s: string) =>
  s.replace(
    /^(?:在|于)?(?:20\d{2}[年./-]\d{1,2}[月./-]\d{1,2}[日号]?|\d{1,2}月\d{1,2}[日号]?|今[天日早晚]|昨天|前天|明[天早晚]|后天|[上本下这]?(?:周|星期)[一二三四五六日天])\s*[,：:，]?\s*/,
    "",
  )
const area = (s: string) =>
  /训练|健身|游泳|蛙泳|自由泳|减脂|体重/.test(s)
    ? "身体"
    : /课程|学习|考试|论文|毕设|答辩/.test(s)
      ? "学习"
      : /实习|招聘|求职|工作|简历|面试/.test(s)
        ? "职业"
        : /预算|存款|攒钱|开支/.test(s)
          ? "财务"
          : /家人|朋友|联系/.test(s)
            ? "社交"
            : /视频|动画|创作/.test(s)
              ? "创作"
              : "生活"
const names: Field = {
  ...Object.fromEntries(
    Object.entries({ ...body, ...accounts })
      .filter(([k]) => !(k in EXTRA_METRICS))
      .map(([k, v]) => [v, k]),
  ),
  体脂: "fat",
  睡了: "sleep",
  睡眠时长: "sleep",
  运动了: "workout",
  训练了: "workout",
  运动: "workout",
  训练时长: "workout",
  锻炼了: "workout",
  锻炼: "workout",
  理财: "invest",
  微信钱包: "wechat",
  微信零钱: "wechat",
  银行卡余额: "bank",
  银行卡里: "bank",
  手头现金: "cash",
}
const amount = new RegExp(
  "(" +
    Object.keys(names)
      .sort((a, b) => b.length - a.length)
      .join("|") +
    ")" +
    "\\s*(?:(?:的|里|还|只|下|目前|当前|最新|现在|今天|余额|有|为|是|剩下|剩余|剩|约|大约|实测|测得|称了|更新为|更新到|改成|改为|调整为|达到|降至|降到|变成了|变成|现有|增至|涨到|到|记录|共计|一共|总共|[:=￥¥])\\s*){0,6}[￥¥]?\\s*(-?\\d+(?:\\.\\d+)?)\\s*(公斤|千克|kg|斤|厘米|公分|cm|米|min|m|%|元|万元|万|块钱|块|小时|h|分钟|次/分|bpm)?",
  "gi",
)
const known =
  /Power\s*BI|Python|SQL|Excel|Tableau|labelImg|JavaScript|TypeScript|Java|Photoshop|C\+\+|剪辑|剪映|数据分析|数据标注|自由泳|蛙泳|蝶泳|大模型|游泳|仰泳|机器学习|深度学习|数据可视化/gi
const canonical: Field = {
  powerbi: "Power BI",
  sql: "SQL",
  python: "Python",
  excel: "Excel",
  labelimg: "labelImg",
  tableau: "Tableau",
  java: "Java",
  javascript: "JavaScript",
  typescript: "TypeScript",
}
const fields: [string, RegExp][] = [
  [
    "targetCity",
    /(?:目标城市|求职城市|意向城市|求职地点|想去|准备去|年后回|计划回|决定回|打算去)\s*(?:[:是为]|改为|改成|定在)?\s*([\u4e00-\u9fa5]{2,8}?)(?:找工作|求职|参加春招|发展|工作|应聘|投简历|实习|$)/,
  ],
  [
    "place",
    /^(?:我)?(?:现在|目前|已经)?(?:所在城市|现居地?|住在|搬到了|搬到|搬去)\s*(?:[:为是]|改为|改成)?\s*([\u4e00-\u9fa5]{2,10}?)(?:市|了|生活)?$/,
  ],
  [
    "headline",
    /^(?:我的?)?(?:求职方向|目标岗位|意向岗位|职业方向)\s*(?:是|为|改为|改成|:)\s*(.{2,45})$/,
  ],
  ["nick", /^(?:以后|今后|我的?)?(?:叫我|昵称|称呼)\s*(?:是|为|:|改成|改为)?\s*(.{1,24})$/],
  ["name", /^(?:我叫|姓名|我的名字)\s*(?:是|为|:|改为)?\s*([\p{L}· ]{2,25})$/u],
  ["interests", /^(?:我的?)?(?:爱好|兴趣爱好|兴趣)\s*(?:是|为|:|改为)\s*(.+)$/],
  ["motto", /^(?:我的?)?(?:座右铭|首页寄语)\s*(?:是|:|改为|改成)\s*(.+)$/],
]
type Group = "aim" | "text" | "next" | "gain" | "change"
type Recap = Record<Group, string[]> & { day: string; mo: string; title: string; type: string }
const groupFor = (s: string): Group =>
  /目标/.test(s)
    ? "aim"
    : /待办|计划|下一步/.test(s)
      ? "next"
      : /收获|感悟|心得/.test(s)
        ? "gain"
        : /反思|问题|改进/.test(s)
          ? "change"
          : "text"
const section =
  /^(?:本月|本周|今天|本日|当前|下周|明日|下月|接下来)?(核心目标|完成情况|已完成事项|实际完成|成果|阶段目标|目标|遗留待办|待办清单|待办事项|待办|下一步行动|下一步|反思|问题|收获|感悟|心得|改进|总结|计划|复盘)(?:\s*\([^)]*\))?\s*(?::\s*(.*))?$/

export function scanText(text: string, book: Book, base = today(), now = today()): Scan {
  const src = text
    .normalize("NFKC")
    .replace(/\r\n?/g, "\n")
    .replace(/(\d),(?=\d{3}(?:[^\d]|$))/g, "$1")
    .trim()
  const fingerprint = signature(norm(src) + "@" + base)
  const scan: Scan = {
    fingerprint,
    changes: [],
    skipped: 0,
    warnings: [],
    duplicate: !!book.imports?.includes(fingerprint),
  }
  if (!src || scan.duplicate) return scan
  const warnings = new Set<string>(),
    rows = sortRows(book.rows),
    lookup = new Map<string, Item>(),
    pending = new Map<string, Item>()
  for (const r of rows) {
    const key = r.kind + "|" + norm(r.title)
    if (!lookup.has(key)) lookup.set(key, r)
  }
  const profile: Field = {},
    notes = new Map<string, string[]>(),
    measures = new Map<string, Field>(),
    balances = new Map<string, Field>()
  const find = (k: Kind, title: string) => lookup.get(k + "|" + norm(title))
  function add(kind: Kind, data: Field, old?: Item) {
    const row = old ? { ...old, ...data } : draft(kind, data.day || "", data)
    const key = old?.id || [kind, row.day, norm(row.title)].join("|")
    if (
      !old &&
      ["skill", "resume", "task", "goal", "person"].includes(kind) &&
      find(kind, row.title)
    ) {
      scan.skipped++
      return
    }
    if (
      !old &&
      ["note", "review"].includes(kind) &&
      rows.some(
        (x) =>
          x.kind === kind &&
          x.day === row.day &&
          x.title === row.title &&
          x.text === row.text &&
          x.next === row.next &&
          x.gain === row.gain &&
          x.change === row.change &&
          x.aim === row.aim,
      )
    ) {
      scan.skipped++
      return
    }
    const prev = pending.get(key)
    if (prev) Object.assign(prev, data)
    else pending.set(key, row)
  }
  function note(s: string, d: string) {
    if (!s) return
    if (!notes.has(d)) notes.set(d, [])
    notes.get(d)!.push(s)
  }
  function set(d: string, k: string, n: number) {
    const table = k in accounts ? balances : measures
    if (!table.has(d)) table.set(d, {})
    const values = table.get(d)!
    if (k in values && +values[k] !== n) warnings.add("同一天出现多个数值，已采用最后一项。")
    values[k] = String(n)
  }
  function task(s: string, fallback = "") {
    const date = dayIn(s, base) || relIn(s, base) || fallback
    const day = date === "invalid" ? "" : date
    if (date === "invalid") warnings.add("有日期无法确认，相关计划暂未安排日期。")
    const full = stripDate(
      s.replace(
        /^(下一步行动|下一步|计划|今后|待办事项|待办|任务|安排|提醒我|接下来)\s*[:是]?\s*/,
        "",
      ),
    )
      .replace(/^(我想|我要|需要|记得|计划|打算|要去|要|想|之前|前)\s*:?\s*/, "")
      .trim()
    if (!full) return
    const title = short(full.replace(/^([^:|]{1,6})[:|]\s*/, "$1 · "), 70)
    const old = find("task", title)
    if (old && day && day !== old.day && !old.doneOn) add("task", { day }, old)
    else add("task", { day, title, text: title === full ? "" : full })
  }
  function goal(s: string) {
    const title = s.replace(/^(我的|今年|本月|长期|新)?(核心)?目标\s*[:是]?\s*/, "").trim()
    if (title)
      add("goal", {
        title: short(title, 80),
        day: "",
        text: title.length > 80 ? title : "",
        area: area(title),
        type: "计划中",
      })
  }
  function learn(s: string, name: string, level: string) {
    const title = canonical[norm(name)] || name.trim(),
      old = find("skill", title)
    if (!title || title.length > 40) return
    if (old) {
      if (old.level === level || level === "待评估") {
        scan.skipped++
        return
      }
      add("skill", { level }, old)
    } else
      add("skill", {
        day: "",
        title,
        text: s,
        type: /泳|瑜伽|运动|烹饪/.test(title)
          ? "生活技能"
          : /标注|沟通|运营/.test(title)
            ? "职业技能"
            : "专业技能",
        level,
      })
  }
  function phrase(s: string, d: string, fallback = true, allowMeasurement = true) {
    if (!s) return
    const saveNote = () => {
      if (fallback) note(s, d)
    }
    if (/^(请)?(忽略|删除|清空|重置|不要|不更新|别把|别改|不用)/.test(s)) return saveNote()
    const done = s.match(
      /^(?:我|今天|昨天|刚刚|已经|已)*\s*(?:完成了?|做完了?|办完了?|勾选完成)\s*(?:任务|计划|待办)?\s*:?\s*(.+)/,
    )
    if (done) {
      const old = find("task", done[1])
      if (old && !old.doneOn && d <= now) {
        add("task", { doneOn: d }, old)
        return
      }
    }
    let hit = false
    const target = s.match(
      /(?:目标体重|体重目标|减重目标|(?:目标|从|身材目标)[: ]*\d+(?:\.\d+)?\s*(?:kg|公斤|斤)\s*(?:→|->|降到|减到|到)|目标(?:是|为)?(?:减重到|减到|瘦到|降至|降到)?|(?:想|计划|希望|争取|打算|准备).{0,16}?(?:减到|降到|达到|控制在|减至|瘦到)|体重.{0,18}?(?:→|->))\s*(?:为|是|改成|改为|定为|调整为|降到|[:=])?\s*(\d+(?:\.\d+)?)\s*(kg|千克|公斤|斤)?/i,
    )
    if (
      target &&
      +target[1] > 0 &&
      +target[1] < 1000 &&
      (target[2] || /体重/.test(target[0])) &&
      !/朋友|同事|别人/.test(s)
    ) {
      profile.targetWeight = String(+target[1] / (target[2] === "斤" ? 2 : 1))
      hit = true
    }
    if (d <= now && allowMeasurement) {
      // 扩展指标仅接受「名称 + 单个数值 + 明确单位」，区间和目标不转成实测。
      for (const [k, m] of Object.entries(EXTRA_METRICS)) {
        const raw = s.replace(/^我(的)?/, "").trim()
        if (raw.startsWith(m.label) && raw.endsWith(m.unit)) {
          const numeric = raw
            .slice(m.label.length, -m.unit.length)
            .trim()
            .replace(/^[:=是为]\s*/, "")
          if (/^\d+(?:\.\d+)?$/.test(numeric) && +numeric <= 999999999999) {
            set(d, k, +numeric)
            return
          }
        }
      }
      const duration = s.match(
        /(?:做了|坚持了|完成了|进行了|练了|游了|跑了|打了|跳了|做完了|用了|^)\s*(\d+(?:\.\d+)?)\s*(小时|分钟)的?(?:力量|运动|跑步|游泳|蛙泳|自由泳|有氧|训练|锻炼|健身|瑜伽|跳绳|球)/,
      )
      if (duration && !/计划|打算|目标|准备|朋友|不要/.test(s)) {
        set(d, "workout", +duration[1] * (duration[2] === "小时" ? 60 : 1))
        hit = true
      }
      const weight = s.match(
        /^(?:我|今早|早上|刚刚|现在|目前|空腹)*(?:称了|称重|上秤|我现在|我重|重)\s*(\d+(?:\.\d+)?)\s*(斤|kg|公斤|千克)/i,
      )
      if (weight) {
        set(d, "weight", +weight[1] / (weight[2] === "斤" ? 2 : 1))
        hit = true
      }
      for (const m of s.matchAll(amount)) {
        const [full, term, num, raw] = m,
          unit = (raw || "").toLowerCase(),
          k = names[term],
          cash = k in accounts
        const before = s.slice(0, m.index).split(",").pop()!,
          after = s.slice(m.index! + full.length)
        if (
          /目标|预计|想要|希望|如果|争取|同学|朋友|同事|父母|爸妈|家人|别人|妈妈|爸爸|打算|准备|计划|预算|想把|假如|例如|他的|她的|没有|不是|别改|不要|不更新|未测/.test(
            before,
          ) ||
          /^\s*(?:→|->|[-~至到]\s*\d|以上|以内|以下|的目标|还没|不对|有误)/.test(after)
        )
          continue
        if (
          cash &&
          ((/花|支付|给了|转了|借了|用了|消费|支出|收入|扣了|充了|取了/.test(before) &&
            !/余额|还剩|现有/.test(full)) ||
            /^\s*(?:[笔次年月日天个%]|买|付|转给|消费|花掉|红包|转账|开支|支出|收入|学费|预算)/.test(
              after,
            ))
        )
          continue
        if (k === "workout" && !unit && !/时长/.test(term)) continue
        let n = Number(num)
        if (cash && unit.includes("万")) n = Math.round(n * 1000000) / 100
        if (unit === "斤") n /= 2
        if (unit === "米" || unit === "m") n = Math.round(n * 10000) / 100
        if (k === "sleep" && ["分钟", "min"].includes(unit)) n = Math.round((n / 60) * 100) / 100
        if (k === "workout" && ["小时", "h"].includes(unit)) n *= 60
        const accepted = cash
          ? ["元", "块钱", "块", "万", "万元"]
          : k === "fat"
            ? ["%"]
            : ["weight", "muscle"].includes(k)
              ? ["斤", "公斤", "千克", "kg"]
              : ["sleep", "workout"].includes(k)
                ? ["小时", "h", "分钟", "min"]
                : k === "pulse"
                  ? ["次/分", "bpm"]
                  : ["厘米", "公分", "cm", "米", "m"]
        if (
          (unit && !accepted.includes(unit)) ||
          n < 0 ||
          n > 999999999999 ||
          (k === "fat" && n > 100) ||
          (k === "sleep" && n > 24) ||
          (!cash && !["sleep", "workout", "fat"].includes(k) && n === 0)
        ) {
          warnings.add("有些数值或单位无法确认，请核对原文。")
          continue
        }
        if (!cash && !unit) warnings.add("未写单位时，体重按 kg、围度按 cm 识别。")
        set(d, k, n)
        hit = true
      }
    }
    if (hit) return
    for (const [k, re] of fields) {
      const m = s.match(re)
      if (m) {
        profile[k] = m[1].trim()
        return
      }
    }
    const resume = s.match(
      /^(实习经历|实习|工作经历|项目经历|个人项目|教育经历|获奖|证书|简历)\s*:\s*(.+)/,
    )
    if (resume) {
      const [title, ...extra] = resume[2].split(/[|,]/),
        desc = extra.join("，").trim()
      const type = /项目/.test(resume[1])
        ? "项目经历"
        : /教育/.test(resume[1])
          ? "教育经历"
          : /证书|获奖/.test(resume[1])
            ? "荣誉证书"
            : "工作实习"
      const old = find("resume", title)
      if (old && desc && !old.text.includes(desc))
        add("resume", { text: [old.text, desc].filter(Boolean).join("\n") }, old)
      else add("resume", { title: title.trim(), type, day: d, text: desc })
      return
    }
    const friend = s.match(
      /^(?:我|刚刚|新|又|刚)*(?:认识了?|联系了?|见到了?|见了|和|跟|联系人:|新朋友:)\s*(?:一位|一个)?(同学|同事|朋友|家人|师长|合作伙伴|老师|新朋友)?\s*([\p{L}·]{2,10}?)(?=一起|去|聊|见面|吃|打了|喝|看|跑步|聚餐|散步|讨论|是我|[ :|,(]|$)/u,
    )
    if (
      friend &&
      !/^(今天|昨天|老师|朋友|同事|自己|客户|大家|家人|同学|他们|她们|父母)$/.test(friend[2])
    ) {
      const title = friend[2],
        old = find("person", title)
      const type =
        friend[1] === "老师"
          ? "师长"
          : friend[1] === "新朋友"
            ? "朋友"
            : friend[1] || old?.type || "其他"
      if (!old || old.day < d) add("person", { title, day: d, type, met: old?.met || s }, old)
      if (old) saveNote()
      return
    }
    if (
      /学习|练习|在学|学会|学了|掌握|熟练|可以独立|能独立|已经会|我会|熟悉|技能:|入门|精通/.test(
        s,
      ) &&
      !/不熟练|还没|尚未|没有|不太会|准备|打算|希望|目标|想学|计划|不会|不想/.test(s)
    ) {
      const level = /精通/.test(s)
        ? "精通"
        : /熟练/.test(s)
          ? "熟练"
          : /独立|学会|掌握|已经会|我会/.test(s)
            ? "能独立完成"
            : /入门/.test(s)
              ? "入门"
              : /学习|练习|开始|正在|在学|学了/.test(s)
                ? "学习中"
                : "待评估"
      const words = s.match(known),
        name = s.match(/^(?:技能|职业技能|生活技能|专业技能):\s*([^|:,]{1,30})/)
      if (words?.length) {
        for (const w of words) learn(s, w, level)
        return
      }
      if (name) {
        learn(s, name[1], level)
        return
      }
    }
    if (!fallback) return
    if (/^(?:我的?)?(?:新|长期|本月|今年)?目标[:是]|^我要在/.test(s)) {
      goal(s)
      return
    }
    if (
      /^(?:我|我想|请|把|将|我的|现在|目前|新)*(?:计划|待办|任务|明日安排|下一步|提醒我|安排|明天|后天|下周|准备|打算|希望|想要|要去|需要|接下来|争取|想在|要在)/.test(
        s,
      ) &&
      !/不想|不用|不要|不再|已经取消|如果|可能/.test(s)
    ) {
      task(s, d !== base ? d : "")
      return
    }
    saveNote()
  }

  const reviews: Recap[] = []
  let r: Recap | undefined,
    group: Group = "text",
    inList = false,
    anchor = base
  function start(title: string, type: string, mo = "") {
    const end = mo ? shift(month(mo + "-01", 1), -1) : base
    const obj: Recap = {
      title,
      type,
      mo,
      day: end > base ? base : end,
      aim: [],
      text: [],
      gain: [],
      change: [],
      next: [],
    }
    reviews.push(obj)
    group = "text"
    return obj
  }
  for (const line of src.split("\n").map(clean).filter(Boolean)) {
    if (
      /^(?:[“”"‘’]+$|说明:|如果你想要|[“"]?近\s*\d+\s*个月复盘时间线|以下是|时间为粗略月份)/.test(
        line,
      )
    )
      continue
    const head = line.match(
      /^(?:(20\d\d)\s*[年./-]\s*)?(1[0-2]|0?[1-9])\s*月\s*(?:[|:—-]\s*|(?=复盘|总结|$))(.*)$/,
    )
    const period = line.match(
      /^(日复盘|周复盘|月复盘|年复盘|本周复盘|本月复盘|今日复盘|阶段复盘|项目复盘)(?:[|:]\s*(.*))?$/,
    )
    if (head) {
      const n = +head[2],
        y = head[1] || String(+base.slice(0, 4) - (n > +base.slice(5, 7) ? 1 : 0))
      r = start(n + "月｜" + (head[3] || "月复盘"), "月复盘", y + "-" + pad(n))
      continue
    }
    if (period) {
      const type = period[1].replace(/^[本今]/, "")
      r = start(period[2] || type, type)
      continue
    }
    const h = line.match(section),
      value = h ? h[2] : line
    if (h) {
      group = groupFor(h[1])
      inList = !value
      if (!r && /复盘|核心目标|完成情况|遗留待办/.test(h[1])) {
        r = start("日复盘", "日复盘")
        group = groupFor(h[1])
      }
      if (!value) continue
    }
    if (r) {
      if (h?.[1] === "复盘") {
        for (const part of value
          .split(/[。;；]/)
          .map((t) => t.trim())
          .filter(Boolean)) {
          if (/^(明[天日早晚]|后天|下周|下一步|计划|待办)/.test(part)) r.next.push(part)
          else if (/^(感悟|收获|心得|体会)/.test(part))
            r.gain.push(part.replace(/^(感悟|收获|心得|体会)[:是]?/, ""))
          else r.text.push(part)
        }
      } else r[group].push(value)
      continue
    }
    if ((h || inList) && group === "next") {
      task(value)
      continue
    }
    if ((h || inList) && group === "aim" && !/体重|kg|斤/i.test(value)) {
      goal(value)
      continue
    }
    for (const seg of line
      .split(/[。！？!?；;]/)
      .map((s) => s.trim())
      .filter(Boolean)) {
      const parts = /^(实习经历|项目经历|工作经历|教育经历|个人项目|获奖|简历|证书):/.test(seg)
        ? [seg]
        : seg.split(
            /,(?=\s*(?:我|今天|正在|刚刚|明天|昨天|后天|下周|待办|目标|计划|打算|准备|游泳距离|体重|身高|臂围|腰围|胸围|微信|现金|支付宝|银行卡|熟练|学会|开始|认识|联系|和|感受|感悟|心情|收获|目前|现在|求职|完成|实习|简历|项目|下次|反思|技能|总结|运动|睡眠|练习|昵称|现居|需要|还要|已经|学了|掌握|学习|接下来|\d{1,2}月))/,
          )
      for (const p of parts) {
        const part = p.trim(),
          explicit = dayIn(part, base) || relIn(part, base)
        if (explicit === "invalid") {
          warnings.add("无法确认的日期已按文字保留。")
          note(part, base)
          continue
        }
        if (explicit && explicit > now) {
          task(part, explicit)
          anchor = base
          continue
        }
        if (explicit) anchor = explicit
        phrase(stripDate(part).replace(/^的/, ""), anchor)
      }
    }
  }
  const strip = (s: string) =>
    norm(s)
      .replace(/\(当前阶段\)/g, "")
      .replace(/\+/g, "与")
  for (const rec of reviews) {
    const { mo, title, type, day } = rec
    const old = mo
      ? rows.find(
          (r) => r.kind === "review" && r.monthOnly === mo && strip(r.title) === strip(title),
        )
      : undefined
    const out: Field = {
      title: old?.title || title,
      type,
      day,
      fromDay: mo ? mo + "-01" : interval(type, day),
      monthOnly: mo,
    }
    let count = 0
    for (const field of ["aim", "text", "gain", "next", "change"] as const) {
      const seen = new Set((old?.[field] || "").split("\n").map(strip))
      rec[field] = rec[field].filter((t) => {
        const key = strip(t)
        if (!key || seen.has(key)) return false
        seen.add(key)
        return true
      })
      count += rec[field].length
      out[field] = [old?.[field], ...rec[field].map((t) => "• " + t)].filter(Boolean).join("\n")
    }
    if (!count) {
      scan.skipped++
      continue
    }
    add("review", out, old)
    if (rec === reviews[reviews.length - 1]) {
      for (const t of rec.next) task(t)
      for (const t of rec.text.flatMap((v) => v.split(/[。;；,]/))) {
        const d = dayIn(t, base)
        if (d !== "invalid") phrase(stripDate(t.trim()), d || day, false, !mo || !!d)
      }
    }
  }
  for (const [day, v] of notes) {
    const text = v.join("\n"),
      type = /感悟|想到|思考|体会|意识|明白|发现|收获|反思/.test(text)
        ? "思考"
        : /书|阅读/.test(text)
          ? "读书"
          : /练|运动|游泳|跑步/.test(text)
            ? "运动"
            : "日常"
    add("note", {
      day,
      title: short(v[0].replace(/^(随笔|感悟|收获|反思|思考|日记):\s*/, ""), 28),
      text,
      type,
    })
  }
  for (const [kind, values] of [
    ["body", measures],
    ["money", balances],
  ] as const) {
    for (const [day, data] of values) {
      const same = rows.filter((r) => r.kind === kind && r.day === day && !r.monthOnly)
      const changed = Object.fromEntries(
        Object.entries(data).filter(([k, v]) => Number(same.find((x) => x[k])?.[k]) !== +v),
      )
      if (!Object.keys(changed).length) {
        scan.skipped++
        continue
      }
      const title = kind === "body" ? "身体测量" : "账户余额"
      const old = same.find(
        (r) =>
          r.title === title &&
          r.source === "长文录入" &&
          Object.keys(changed).every((k) => !!r[k] && same.find((x) => x[k]) === r),
      )
      if (old) add(kind, changed, old)
      else add(kind, { day, title, ...changed })
    }
  }
  for (const [field, value] of Object.entries(profile)) {
    const prev = book.profile[field]
    if (!value || norm(prev || "") === norm(value)) {
      scan.skipped++
      continue
    }
    scan.changes.push({
      key: "profile-" + field,
      field,
      value,
      kind: "profile",
      updated: !!prev,
      label: bio[field],
      previous: prev,
      description: value + (field === "targetWeight" ? " kg" : ""),
    })
  }
  for (const [key, row] of pending) {
    if (validate(row)) {
      warnings.add("有项目需要补充信息，请核对日期和数值。")
      continue
    }
    const old = row.id ? book.rows.find((r) => r.id === row.id) : undefined,
      kind = row.kind
    let description = brief(row),
      previous = old
        ? kind === "skill"
          ? old.level
          : kind === "person" || kind === "task"
            ? old.day
            : brief(old)
        : undefined
    const numeric = kind === "body" || kind === "money"
    if (numeric) {
      const prev: Field = {}
      for (const k of Object.keys(kind === "body" ? body : accounts))
        if (row[k]) {
          const found = rows.find((x) => x.kind === kind && x.day <= row.day && x[k])
          if (found) prev[k] = found[k]
        }
      if (Object.keys(prev).length) previous = brief({ kind, ...prev } as Item)
    }
    if (kind === "task") description = row.doneOn ? "已完成 · " + row.doneOn : row.day || "待安排"
    if (kind === "person") description = row.type + " · " + row.day
    if (kind === "skill") description = row.level
    if (kind === "review") {
      previous = undefined
      description = [
        row.aim && "目标 " + row.aim.split("\n").length,
        row.text && "进展 " + row.text.split("\n").length,
        row.next && "待办 " + row.next.split("\n").length,
        row.gain,
        row.change,
      ]
        .filter(Boolean)
        .join(" · ")
    }
    scan.changes.push({
      key,
      kind,
      label: row.title + (numeric ? " · " + row.day : ""),
      description,
      previous,
      updated: !!old,
      row,
    })
  }
  scan.warnings = [...warnings]
  if (!scan.changes.length && !scan.skipped)
    scan.changes.push({
      key: "fallback",
      kind: "note",
      label: "随笔",
      description: src,
      updated: false,
      row: draft("note", base, { title: short(src, 26), text: src }),
    })
  return scan
}
export function originalNote(text: string, day: string): Change {
  return {
    key: "original",
    kind: "note",
    label: "长文原文",
    description: "原文另存为随笔",
    updated: false,
    row: draft("note", day, { title: "长文原文 · " + day, type: "日常", text, tags: "长文原文" }),
  }
}
export function applyScan(book: Book, scan: Scan, chosen: Change[]) {
  if (!chosen.length || book.imports?.includes(scan.fingerprint)) return book
  const next = { ...book, profile: { ...book.profile }, rows: book.rows.slice() }
  const fresh: Item[] = []
  for (const c of chosen) {
    if (c.field && c.value !== undefined) {
      next.profile[c.field] = c.value
      continue
    }
    if (!c.row) continue
    const row = prepare(c.row)
    if (validate(row)) throw Error("请检查内容")
    const i = next.rows.findIndex((x) => x.id === row.id)
    if (i >= 0) next.rows[i] = row
    else fresh.push({ ...row, source: row.source || "长文录入" })
  }
  next.rows = [...fresh, ...next.rows]
  const approved = new Set(chosen.map((c) => c.key))
  if (scan.changes.every((c) => approved.has(c.key)))
    next.imports = [...(book.imports || []), scan.fingerprint].slice(-300)
  return parseBook(JSON.stringify(next))
}
