import { test } from "node:test"
import assert from "node:assert/strict"
import { scanText, applyScan, originalNote } from "../app/intake.ts"
import { parseBook, prepare, draft, accounts, totals } from "../app/model.ts"
import { preview } from "../app/demo.ts"
const base = "2026-12-23"
const blank = () => ({ schema: 1, rows: [], profile: {} })
const scan = (s, b = blank(), day = base) => scanText(s, b, day, base)
function apply(s, b = blank(), day = base) {
  const proposal = scan(s, b, day)
  return applyScan(b, proposal, proposal.changes)
}
const of = (b, k) => b.rows.filter((x) => x.kind === k)
test("measured values, intended weight, balances, skills and plans are distinct", () => {
  const b = apply(
    "今天体重138斤，腰围78cm，目标体重65kg。微信余额285.50元，支付宝1200，现金80元。我学会了SQL，明天整理简历。",
  )
  assert.equal(b.profile.targetWeight, "65")
  assert.equal(of(b, "body")[0].weight, "69")
  assert.equal(of(b, "body")[0].waist, "78")
  assert.equal(of(b, "task")[0].day, "2026-12-24")
  assert.equal(of(b, "skill")[0].level, "能独立完成")
  assert.deepEqual(totals(b.rows, accounts), { wechat: "285.5", cash: "80", alipay: "1200" })
})
test("negated values, expenses and other people do not change snapshots", () => {
  const b = apply(
    "微信花了35元，支付宝转给朋友200元，支付了现金20元。朋友体重76kg。不要更新腰围76cm。身材目标：70kg → 65kg。",
  )
  assert.equal(of(b, "money").length, 0)
  assert.equal(of(b, "body").length, 0)
  assert.equal(b.profile.targetWeight, "65")
  assert.match(of(b, "note")[0].text, /朋友/)
  assert.ok(scan("体重132斤，体重130斤").warnings.length)
  assert.equal(of(apply("体重132斤，体重130斤"), "body")[0].weight, "65")
})
test("sleep, exercise and measurements honor units", () => {
  const [row] = of(
    apply(
      "今天身高1.75米，体重140斤，睡了480分钟。做了45分钟训练。胸围90cm，臂围30厘米，体脂率18%。",
    ),
    "body",
  )
  assert.deepEqual(
    [row.height, row.weight, row.sleep, row.workout, row.chest, row.arm, row.fat],
    ["175", "70", "8", "45", "90", "30", "18"],
  )
  assert.equal(of(apply("运动了一小时，蛙泳50-100米。"), "body").length, 0)
})
test("partial selection and duplicate protection", () => {
  const b = preview(base),
    before = JSON.stringify(b),
    text = "今天体重69.2kg，微信余额300元"
  const s = scan(text, b)
  const body = applyScan(
    b,
    s,
    s.changes.filter((c) => c.kind === "body"),
  )
  assert.equal(JSON.stringify(b), before)
  assert.deepEqual(of(body, "money"), of(b, "money"))
  assert.deepEqual(
    scan(text, body).changes.map((c) => c.kind),
    ["money"],
  )
  const full = apply(text, body)
  assert.ok(scan(text, full).duplicate)
  assert.equal(apply(text, full), full)
  assert.equal(scan(text, full, "2026-12-21").duplicate, false)
})
test("same-day corrections retain other accounts including a zero balance", () => {
  let b = apply("微信余额200元，现金35元。今天体重69kg。")
  const first = of(b, "body")[0].id
  b = apply("更正体重68.9kg。微信余额0元。", b)
  assert.equal(of(b, "body")[0].id, first)
  assert.equal(of(b, "body")[0].weight, "68.9")
  b = apply("腰围77cm，支付宝1,800元。", b)
  assert.equal(of(b, "body")[0].waist, "77")
  assert.deepEqual(totals(b.rows, accounts), { wechat: "0", cash: "35", alipay: "1800" })
})
test("date anchors, week boundaries and task completion", () => {
  const b = apply("昨天体重70kg，今天体重69.5kg。下周一取书。1月5日开会。")
  assert.deepEqual(
    of(b, "body").map((x) => x.day),
    ["2026-12-22", "2026-12-23"],
  )
  assert.deepEqual(
    of(b, "task").map((x) => x.day),
    ["2026-12-28", "2027-01-05"],
  )
  const done = apply("已完成取书", b)
  assert.equal(of(done, "task")[0].doneOn, base)
  assert.equal(of(done, "task").length, 2)
  assert.ok(scan("2月30日体重88公斤").warnings.length)
})
test("updates append resume details, retain contact history and distinguish city from location", () => {
  const b = apply(
    "我现居苏州。求职城市改为杭州。求职方向：运营。认识了同学小刘。实习经历：示例公司｜整理市场报告。开始学习 Python。",
  )
  assert.deepEqual(b.profile, { place: "苏州", targetCity: "杭州", headline: "运营" })
  assert.equal(of(b, "person")[0].type, "同学")
  const next = apply("实习经历：示例公司｜完成汇报。熟练使用Python。", b)
  assert.equal(of(next, "resume").length, 1)
  assert.match(of(next, "resume")[0].text, /整理市场报告\n完成汇报/)
  assert.equal(of(next, "skill")[0].level, "熟练")
})
const months = `# 近3个月复盘时间线（目标｜完成情况｜待办）
## 10月｜第一阶段
**核心目标**
- 养成阅读习惯
**完成情况**
- 选了三本书
**遗留待办（顺延至11月）**
- 借书
## 11月｜第二阶段
**完成情况**
- ✅ 看完第一本书
**遗留待办（顺延至12月）**
- 摘录重点
## 12月｜第三阶段（当前阶段）
**核心目标**
- 写读书笔记
**完成情况**
- 写完第一篇
- 体重70kg
**当前待办清单**
1. 阅读：写第二篇笔记
2. 整理：在2027.1.20前归还
如果你想要，我可以再做一份清单。`
test("three monthly reviews, only current tasks, no invented measurement days", () => {
  const b = apply(months)
  assert.equal(of(b, "review").length, 3)
  assert.equal(of(b, "task").length, 2)
  assert.equal(of(b, "task")[1].day, "2027-01-20")
  assert.equal(of(b, "body").length, 0)
  assert.equal(of(b, "note").length, 0)
  assert.match(of(b, "review")[0].next, /借书/)
  assert.equal(scan(months, b).duplicate, true)
  const updated = apply(months.replace("写完第一篇", "写完第一篇\n- 又读了两章"), b)
  assert.equal(of(updated, "review").length, 3)
  assert.equal(of(updated, "task").length, 2)
  assert.match(of(updated, "review")[2].text, /又读了两章/)
  assert.match(of(updated, "review")[2].text, /写完第一篇/)
})
test("review and reflection in ordinary prose", () => {
  const b = apply("复盘：今天整理了文档。感悟：每天记一点。明天整理笔记。")
  assert.match(of(b, "review")[0].gain, /每天记一点/)
  assert.equal(of(b, "task")[0].day, "2026-12-24")
})
test("optional original keeps punctuation, respects deselected fields and can be undone", () => {
  const txt = "今天体重 68 kg。\n微信余额 90 元。"
  const b = blank(),
    r = scan(txt, b)
  const kept = applyScan(b, r, [r.changes.find((c) => c.kind === "body"), originalNote(txt, base)])
  assert.equal(of(kept, "money").length, 0)
  assert.equal(of(kept, "note")[0].text, txt)
  assert.equal(scan(txt, kept).duplicate, false)
  assert.equal(b.rows.length, 0)
  const all = applyScan(b, r, [...r.changes, originalNote(txt, base)])
  assert.equal(scan(txt, all).duplicate, true)
})
