import test from "node:test"
import assert from "node:assert/strict"
import "fake-indexeddb/auto"
import { register, login } from "../app/accounts.ts"
import { browserStore, newVault, persist, readVault } from "../app/storage.ts"
import { preview } from "../app/demo.ts"

const pw = "synthetic-login-123"
test("本机账号隔离、规范化、拒绝弱密码和重复注册", async () => {
  await assert.rejects(register("  ",pw), /账号/)
  await assert.rejects(register("样例","short"), /密码/)
  await register("  Tester ",pw)
  const a = await login("tester",pw)
  await persist(a, preview("2026-12-29"))
  await assert.rejects(register("TESTER",pw), /已注册/)
  await assert.rejects(login("tester","wrong"), /账号或密码/)
  await assert.rejects(login("不存在",pw), /账号或密码/)
  await register("另一个",pw)
  assert.equal((await login("另一个",pw)).book.rows.length,0)
  assert.ok((await login("Tester",pw)).book.rows.length)
})

test("旧浏览器档案和加密文件可转入新账号，原件不变，密码独立", async () => {
  const original = await newVault(browserStore,pw)
  const book = preview("2026-12-29")
  const {raw} = await persist(original,book)
  const next = "synthetic-new-456"
  await assert.rejects(register("转入",next,{password:"wrong"}))
  await register("转入",next,{password:pw})
  await assert.rejects(login("转入",pw))
  const copied = (await login("转入",next)).book
  assert.ok(copied.archiveId)
  assert.deepEqual(copied,{...book,schema:2,archiveId:copied.archiveId})
  const file = new File([raw],"sample.json")
  await register("文件",next,{file,password:pw})
  const imported = (await login("文件",next)).book
  assert.ok(imported.archiveId)
  assert.deepEqual(imported,{...book,schema:2,archiveId:imported.archiveId})
  assert.equal(await file.text(),raw)
  assert.equal((await readVault(browserStore,pw)).raw,raw)
})

test("并发同名注册只有一个成功", async () => {
  const outcomes = await Promise.allSettled([register("并发",pw),register("并发",pw)])
  assert.equal(outcomes.filter(x=>x.status==="fulfilled").length,1)
})
