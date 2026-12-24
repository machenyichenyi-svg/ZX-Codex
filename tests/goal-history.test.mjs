import test from "node:test"
import assert from "node:assert/strict"
import { goalHistory } from "../app/progress.ts"
import { preview } from "../app/demo.ts"
const now = "2027-01-03"
const task = (doneOn, goal = "a") => ({ kind: "task", day: "2027-02-01", doneOn, goal })
test("G01 跨年首尾均包含，按完成日计，排除其他目标和非任务", () => {
  const rows = [
    task("2026-12-28"),
    task("2026-12-27"),
    task("2027-01-04"),
    task(now),
    task(now),
    task(now, "b"),
    task(""),
    { ...task(now), kind: "note" },
  ]
  const x = goalHistory(rows, "a", now)
  assert.deepEqual(
    x.days.map((d) => d.count),
    [1, 0, 0, 0, 0, 0, 2],
  )
  assert.deepEqual([x.total, x.active, x.today], [3, 2, 2])
})
test("G01 示例勾选增加一次，撤回恢复，未关联任务不计", () => {
  const b = preview(now),
    row = b.rows.find((r) => r.kind === "task" && r.goal && !r.doneOn)
  const read = () => goalHistory(b.rows, row.goal, now)
  const before = read()
  assert.equal(before.today, 1)
  row.doneOn = now
  assert.equal(read().today, 2)
  row.doneOn = ""
  assert.deepEqual(read(), before)
  assert.equal(goalHistory(b.rows, "unknown", now).active, 0)
})
