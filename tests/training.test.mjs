import test from "node:test"
import assert from "node:assert/strict"
import { buildWeek, planWeek, saveWeek } from "../app/training.ts"
import { goalHistory } from "../app/progress.ts"
import { parseBook } from "../app/model.ts"

const start = "2026-12-28"
const empty = { schema: 1, profile: {}, rows: [] }

test("跨月预览后取消不写入，全休息不调用保存", async () => {
  const plan = planWeek(empty, "a", "2027-01-29", slots)
  assert.equal(plan.days[4].day, "2027-02-02")
  assert.equal(plan.count, 5)
  assert.deepEqual(empty.rows, [])
  const rest = planWeek(empty, "a", start, Array(7).fill("休息"))
  assert.equal(rest.count, 0)
  await saveWeek(empty, "a", rest, assert.fail)
})

test("失败保留预览，重试一次写入，已完成也去重且目标隔离", async () => {
  const plan = planWeek(empty, "a", start, slots)
  assert.equal(await saveWeek(empty, "a", plan, async () => false), false)
  assert.equal(empty.rows.length, 0)
  let saved
  let calls = 0
  await saveWeek(empty, "a", plan, async book => {
    calls++
    saved = parseBook(JSON.stringify(book))
    return true
  })
  assert.equal(calls, 1)
  assert.equal(saved.rows.length, 5)
  assert.ok(saved.rows.every(r => r.kind === "task" && r.goal === "a" && !r.doneOn))
  saved.rows[0].doneOn = "2027-01-03"
  assert.equal(goalHistory(saved.rows, "a", "2027-01-03").today, 1)
  const repeat = planWeek(saved, "a", start, slots)
  assert.equal(repeat.skipped, 5)
  await saveWeek(saved, "a", repeat, assert.fail)
  assert.equal(planWeek(saved, "b", start, slots).count, 5)
  assert.equal(planWeek(saved, "a", start, slots.with(1, "慢跑")).count, 1)
})
const slots = Object.freeze(["休息", "胸部训练", "背部训练", "肩部训练", "休息", "游泳", "游泳"])

test("自定义安排跨年，连续两天游泳分别保留", () => {
  assert.deepEqual(buildWeek(start, slots), [
    { day: "2026-12-28", title: "休息", rest: true },
    { day: "2026-12-29", title: "胸部训练", rest: false },
    { day: "2026-12-30", title: "背部训练", rest: false },
    { day: "2026-12-31", title: "肩部训练", rest: false },
    { day: "2027-01-01", title: "休息", rest: true },
    { day: "2027-01-02", title: "游泳", rest: false },
    { day: "2027-01-03", title: "游泳", rest: false },
  ])
})

test("任务卡样例只有五项训练，休息仍占用日历日期", () => {
  const week = buildWeek(start, ["胸", "游泳", "背", "休息", "肩", "游泳", "休息"])
  assert.equal(week.filter(x => !x.rest).length, 5)
  assert.deepEqual(week.filter(x => x.rest).map(x => x.day), ["2026-12-31", "2027-01-03"])
})

test("从指定日开始，不对齐周一，闰日后进入三月", () => {
  const week = buildWeek("2028-02-27", slots)
  assert.deepEqual(week.map(x => x.day), [
    "2028-02-27", "2028-02-28", "2028-02-29", "2028-03-01",
    "2028-03-02", "2028-03-03", "2028-03-04",
  ])
})

test("去除首尾空白后只认完整的休息，整周可全休", () => {
  const week = buildWeek(start, [" 休息 ", " 休息训练 ", ...slots.slice(2)])
  assert.equal(week[0].rest, true)
  assert.equal(week[1].title, "休息训练")
  assert.equal(week[1].rest, false)
  assert.equal(buildWeek(start, Array(7).fill("休息")).filter(x => !x.rest).length, 0)
})

test("拒绝非法日期和超出档案日期范围的排期", () => {
  for (const day of ["", "2026-2-01", "2026-02-29", "2026-04-31", "9998-12-26", null])
    assert.throws(() => buildWeek(day, slots), /日期/)
})

test("拒绝不足或超过七项、缺项、空白及非字符串", () => {
  for (const input of [null, slots.slice(1), [...slots, "跑步"], Array(7)])
    assert.throws(() => buildWeek(start, input), /七天|第/)
  for (const value of ["", "　\t ", 0, null])
    assert.throws(() => buildWeek(start, slots.with(3, value)), /第4天/)
})
