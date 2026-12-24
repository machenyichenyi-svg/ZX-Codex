// Run on Node 24 with node --test tests/archive.test.mjs
import { test } from "node:test"
import assert from "node:assert/strict"
import { preview } from "../app/demo.ts"
import {
  parseBook,
  linked,
  prepare,
  today,
  validate,
  draft,
  insert,
  removeRow,
  accounts,
  totals,
  body,
  sum,
  series,
  interval,
  activeOn,
} from "../app/model.ts"
import { derive, seal, unlock, locked } from "../app/vault.ts"

test("individual account snapshots carry forward, respect zero and same-day order", () => {
  const rows = [
    draft("money", "2026-10-04", { wechat: "0", cash: "50.20" }),
    draft("money", "2026-10-04", { cash: "60.22", debt: "5.20" }),
    draft("money", "2026-10-03", { wechat: "24.39" }),
    draft("money", "2026-10-01", { wechat: "10.50", cash: "56", alipay: "30.40" }),
  ]
  assert.equal(sum(totals(rows, accounts)), 75.4)
  assert.deepEqual(
    series(rows, "total").map((p) => p.v),
    [96.9, 110.79, 75.4],
  )
  assert.ok(validate(draft("money", "2026-10-04")))
  assert.equal(validate(draft("money", "2026-10-04", { cash: "0" })), "")
  assert.ok(validate(draft("money", "2026-10-04", { cash: "-14" })))
})
test("historical measurements are independent and unknown dates do not create false data points", () => {
  const rows = [
    draft("body", "", { height: "174", waist: "80" }),
    draft("body", "2026-06-08", { weight: "71" }),
    draft("body", "2026-06-10", { waist: "81" }),
  ]
  assert.deepEqual(totals(rows, body), { waist: "81", weight: "71", height: "174" })
  assert.deepEqual(series(rows, "height"), [])
  assert.deepEqual(series(rows, "waist"), [{ v: 81, day: "2026-06-10" }])
  assert.ok(validate(draft("body", today(), { weight: "0" })))
  assert.equal(validate(draft("body", today(), { custom: "步数 8000" })), "")
  assert.ok(validate(draft("body", today(), { fat: "120" })))
})
test("goal, tasks, linked note, review and cleanup survive a round trip", () => {
  const goal = prepare(draft("goal", "2026-06-01", { title: "整理采访", due: "2026-07-03" }))
  const initial = insert(preview(), goal, ["阅读", "笔记"], "2026-06-02")
  const note = prepare(draft("note", "2026-06-02", { text: "完成阅读", goal: goal.id }))
  const marked = insert(initial, { ...initial.rows[0], doneOn: "2026-06-03" }, [], "")
  const book = parseBook(JSON.stringify(insert(marked, note, [], "")))
  assert.equal(book.rows.filter((r) => linked(r, goal)).length, 3)
  assert.ok(activeOn(goal, "2026-07-03"))
  assert.ok(activeOn(book.rows[1], "2026-06-03"))
  assert.equal(interval("周复盘", "2026-12-23"), "2026-12-21")
  assert.equal(interval("月复盘", "2026-12-23"), "2026-12-01")
  const removed = removeRow(book, goal.id)
  assert.equal(removed.rows.length, book.rows.length - 1)
  assert.equal(removed.rows.filter((r) => linked(r, goal)).length, 0)
  assert.equal(removed.rows.find((r) => r.id === note.id).text, "完成阅读")
})
test("backup can be decrypted with the correct password and rejects incorrect passwords and malformed records", async () => {
  const plain = JSON.stringify(preview())
  const key = await derive("test-passphrase-only")
  const encrypted = await seal(plain, key)
  assert.ok(locked(encrypted))
  assert.ok(!encrypted.includes("林知远"))
  const result = await unlock(encrypted, "test-passphrase-only")
  assert.deepEqual(parseBook(result.data), parseBook(plain))
  const fresh = await seal(plain, key)
  assert.notEqual(fresh, encrypted)
  await assert.rejects(unlock(encrypted, "incorrect-test-password"))
  assert.throws(() => parseBook("{}"))
  assert.throws(() =>
    parseBook(JSON.stringify({ schema: 1, profile: {}, rows: [{ kind: "body" }] })),
  )
  const data = preview()
  data.rows.push(data.rows[0])
  assert.throws(() => parseBook(JSON.stringify(data)))
})
