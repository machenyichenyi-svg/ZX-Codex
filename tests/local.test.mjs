import { test } from "node:test"
import assert from "node:assert/strict"
import { parseBook, draft, prepare, insert } from "../app/model.ts"
import { derive, unlock, seal } from "../app/vault.ts"
import { scanText, applyScan } from "../app/intake.ts"
import { newVault, readVault, persist, fileStore, checkParcel } from "../app/storage.ts"
import { achievement, weekly, resumeFields } from "../app/progress.ts"
import { preview } from "../app/demo.ts"

const now = "2026-12-24"
const fresh = () => ({ schema: 1, profile: {}, rows: [] })
const password = "only-for-unit-tests-123"
test("UTF-16 备份可导入并重新解锁，原件字节不变", async () => {
  const { importBackup, readArchiveFile } = await import("../app/storage.ts")
  const sample = preview(now)
  const raw = await seal(JSON.stringify(sample), await derive(password))
  const bytes = Buffer.from("\ufeff" + raw, "utf16le")
  const source = new File([bytes], "sample.json")
  const target = file()
  await importBackup(source, password, target)
  assert.deepEqual((await readVault(target, password)).book, sample)
  assert.deepEqual(Buffer.from(await source.arrayBuffer()), bytes)
  assert.equal(await readArchiveFile(new File([bytes.swap16()], "be.json")), raw)
})

test("空文件、网页、截断、非法编码分别提示且不写入", async () => {
  const { importBackup } = await import("../app/storage.ts")
  const target = file()
  for (const [data, message] of [
    ["", /空文件/], [" <!DOCTYPE html><html>", /网页/],
    ['{"format":"ZX-1"', /截断/], [new Uint8Array([255, 128]), /编码/],
  ]) {
    await assert.rejects(importBackup(new File([data], "test.json"), password, target), message)
    assert.equal(await target.read(), "")
  }
})
function file(value = "") {
  // 模拟已授权的浏览器文件句柄，便于自动测试，不访问真实档案。
  let raw = value
  const handle = {
    name: "test.zx.json",
    async getFile() {
      return new File([raw], this.name)
    },
    async createWritable() {
      let pending
      return {
        async write(data) {
          pending = data
        },
        async close() {
          raw = pending
        },
        async abort() {
          pending = undefined
        },
      }
    },
  }
  return fileStore(handle)
}

test("打开档案只读，保存被拒或取消不写入，再次授权可保存", async () => {
  const original = file()
  await newVault(original, password)
  const raw = await original.read()
  let requests = 0
  const store = {
    ...original,
    async permit() {
      requests++
      if (requests === 2) throw new DOMException("取消", "AbortError")
      return requests === 3
    },
  }
  const session = await readVault(store, password)
  assert.equal(requests, 0)
  const book = { ...session.book, profile: { name: "测试用户" } }
  for (let i = 0; i < 2; i++) {
    await assert.rejects(persist(session, book), /未保存/)
    assert.equal(await original.read(), raw)
  }
  await persist(session, book)
  assert.deepEqual((await readVault(original, password)).book, book)
})

test("首次建档为空，修改能在重开后还原，文件没有明文随笔", async () => {
  const store = file()
  const session = await newVault(store, password)
  assert.deepEqual(session.book, fresh())
  const form = prepare(draft("note", now, { text: "旅行随笔虚构内容" }))
  const updated = await persist(session, insert(session.book, form, [], ""))
  assert.equal((await store.read()).includes(form.text), false)
  const opened = await readVault(store, password)
  assert.deepEqual(updated.book, opened.book)
  await assert.rejects(() => readVault(store, "wrong password"), /无法解密/)
  await assert.rejects(() => newVault(store, password), /已有内容/)
})

test("网站备份：区分读取、格式、解密后的兼容问题，正确密码可打开旧样例", async () => {
  const blocked = { ...file(), read: async () => { throw Error("private") } }
  await assert.rejects(readVault(blocked, password), /未能读取/)
  await assert.rejects(readVault(file("{"), password), /JSON/)
  await assert.rejects(readVault(file("{}"), password), /ZX-1/)
  const key = await derive(password)
  const other = file(await seal('{"schema":2}', key))
  await assert.rejects(readVault(other, password), /已解密/)
  const sample = preview(now)
  const backup = file(await seal(JSON.stringify(sample), key))
  assert.deepEqual((await readVault(backup, password)).book, sample)
})
test("拒绝原始明文、空密码，以及另一窗口已更新的文件", async () => {
  const store = file()
  await assert.rejects(() => newVault(store, ""), /密码/)
  assert.throws(() => checkParcel(JSON.stringify(fresh())))
  const original = await newVault(store, password)
  const first = await persist(original, { ...fresh(), profile: { name: "已保存" } })
  await assert.rejects(
    () => persist(original, { ...fresh(), profile: { name: "另一个窗口" } }),
    /别处修改/,
  )
  assert.equal(await store.read(), first.raw)
})
test("修改密码后可用新密码打开，旧备份继续使用原密码", async () => {
  const store = file()
  const s = await newVault(store, password)
  const changed = await persist(s, s.book, await derive("new-test-password"))
  await assert.rejects(() => readVault(store, password))
  assert.deepEqual((await readVault(store, "new-test-password")).book, s.book)
  assert.deepEqual(parseBook((await unlock(s.raw, password)).data), s.book)
  assert.notEqual(changed.raw, s.raw)
})
test("加密备份可以作为本地档案副本打开和继续修改", async () => {
  const old = preview(now)
  const backup = await seal(JSON.stringify(old), await derive(password))
  const store = file(backup)
  const opened = await readVault(store, password)
  assert.deepEqual(opened.book, old)
  const saved = await persist(opened, { ...old, profile: { name: "试用" } })
  assert.deepEqual(parseBook((await unlock(saved.raw, password)).data), saved.book)
})
test("周复盘按实际完成日计算，排除未安排的计划并保留上周完成量", () => {
  const b = fresh()
  const plan = (title, day, doneOn = "") => prepare(draft("task", day, { title, doneOn }))
  b.rows = [
    plan("提前完成", "2026-12-28", now),
    plan("上周完成", "2026-12-12", "2026-12-20"),
    plan("逾期", "2026-12-23"),
    plan("今天", now),
    plan("待排期", ""),
    plan("触及边界", "2026-12-17", "2026-12-21"),
  ]
  const s = weekly(b, now)
  assert.equal(s.start, "2026-12-21")
  assert.deepEqual(
    s.done.map((x) => x.title),
    ["提前完成", "触及边界"],
  )
  assert.equal(s.previous.length, 1)
  assert.equal(s.overdue.length, 1)
  assert.equal(s.overdue[0].title, "逾期")
  assert.ok(!s.proposed.text.includes("上周完成"))
  assert.equal(weekly(insert(b, prepare(s.proposed), [], ""), now).record.title, s.proposed.title)
  assert.equal(b.rows.length, 6)
})
test("项目复盘生成关联任务，简历草稿只带项目名、行动和已核实的结果", () => {
  const b = fresh(),
    input = {
      title: "示例分析",
      action: "对照了两份报表",
      outcome: "发现两项差异",
      proof: "内部的依据",
      question: "需要核对的问题",
      due: "2026-12-25",
    }
  const result = achievement(b, input, now)
  const task = result.book.rows.find((r) => r.kind === "task")
  assert.equal(task.origin, result.item.id)
  assert.equal(task.day, "2026-12-25")
  const cv = resumeFields(result.item)
  assert.equal(cv.text, "对照了两份报表\n发现两项差异")
  assert.ok(!JSON.stringify(cv).includes(input.proof))
  assert.ok(!JSON.stringify(cv).includes(input.question))
  assert.equal(b.rows.length, 0)
  assert.throws(() => achievement(b, { ...input, due: "2026-12-20" }, now))
  assert.equal(achievement(b, { ...input, question: "" }, now).book.rows.length, 1)
})
test("教程长文实例可直接录入，目标不覆盖实测，支出不覆盖余额", () => {
  const text =
    "今天体重138斤，目标体重65kg。微信余额285元。午饭花了30元。开始学习 Python。明天整理简历。"
  const b = fresh(),
    s = scanText(text, b, now, now)
  const data = applyScan(b, s, s.changes)
  assert.equal(data.rows.find((r) => r.kind === "body").weight, "69")
  assert.equal(data.profile.targetWeight, "65")
  assert.equal(data.rows.find((r) => r.kind === "money").wechat, "285")
  assert.equal(data.rows.find((r) => r.kind === "skill").level, "学习中")
  assert.equal(data.rows.find((r) => r.kind === "task").day, "2026-12-25")
})

test("旧备份导入浏览器：补齐缺省文字、保留关联和扩展字段，不覆盖原件或已有档案", async () => {
  const { importBackup } = await import("../app/storage.ts")
  const sample = preview(now)
  const old = structuredClone(sample)
  old.rows[0].legacyNote = "旧备注"
  delete old.rows[0].text
  const key = await derive(password)
  const raw = await seal(JSON.stringify(old), key)
  const backup = new File([raw], "sample.json")
  const target = file()
  await assert.rejects(importBackup(backup, "wrong", target), /无法解密/)
  const bad = new File([await seal('{"schema":2}', key)], "other.json")
  await assert.rejects(importBackup(bad, password, target), /已解密/)
  assert.equal(await target.read(), "")
  await importBackup(backup, password, target)
  old.rows[0].text = ""
  assert.deepEqual((await readVault(target, password)).book, old)
  assert.equal(await backup.text(), raw)
  const saved = await target.read()
  await assert.rejects(importBackup(backup, password, target), /已建档/)
  assert.equal(await target.read(), saved)
})

test("浏览器存储跨会话保持加密，并拦截第二个页面过期的修改", async () => {
  await import("fake-indexeddb/auto")
  const { browserStore } = await import("../app/storage.ts")
  const s = await newVault(browserStore, password)
  const t = await readVault(browserStore, password)
  const b = { ...s.book, profile: { name: "本地测试姓名" } }
  await persist(s, b)
  await assert.rejects(() => persist(t, t.book), /别处修改/)
  assert.ok(!(await browserStore.read()).includes("本地测试姓名"))
  assert.deepEqual((await readVault(browserStore, password)).book, b)
  await assert.rejects(() => newVault(browserStore, password), /已建档/)
})

test("游泳距离不被换算为厘米，不把范围和目标记成实测", () => {
  const metric = (text) => {
    const b = fresh(),
      s = scanText(text, b, now, now)
    return applyScan(b, s, s.changes).rows.find((r) => r.kind === "body")?.swim
  }
  assert.equal(metric("今天体重69kg，游泳距离 500 米。"), "500")
  assert.equal(metric("游泳距离50–100米。"), undefined)
  assert.equal(metric("目标游泳距离1000米。"), undefined)
  assert.equal(metric("明天游泳距离1000米。"), undefined)
})
