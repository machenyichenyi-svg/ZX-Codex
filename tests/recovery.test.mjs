import test from "node:test"
import assert from "node:assert/strict"
import "fake-indexeddb/auto"
import { preview } from "../app/demo.ts"
import { login, register } from "../app/accounts.ts"
import { browserSlot, openArchive, persist, safeMessage } from "../app/storage.ts"
import { derive, seal } from "../app/vault.ts"
import { migrate } from "../app/schema.ts"

const pw = "fictional-test-only"
const sample = preview("2026-12-29")
test("升级保留扩展字段和行编号，重复迁移不改变档案编号", () => {
  const next = migrate(sample)
  assert.equal(next.schema, 2)
  assert.ok(next.archiveId)
  assert.deepEqual(next.rows, sample.rows)
  assert.deepEqual(migrate(next), next)
  assert.equal(sample.schema, 1)
  for (const bad of [{schema:99}, {schema:2,archiveId:""}, {rows:[...sample.rows,sample.rows[0]]}])
    assert.throws(() => migrate({...sample,...bad}))
})

test("首次登录保留原始密文，滚动快照不淘汰迁移副本；恢复可回退", async () => {
  const slot = browserSlot("account:old","old")
  const old = structuredClone(sample)
  delete old.rows[0].text
  const raw = await seal(JSON.stringify(old), await derive(pw))
  await slot.write(raw,"")
  await assert.rejects(login("old","wrong"))
  assert.equal(await slot.read(),raw)
  let s = await login("old",pw)
  const id = s.book.archiveId
  assert.equal(s.book.rows[0].text,"")
  assert.equal((await login("old",pw)).book.archiveId,id)
  for(let i=0;i<7;i++) s = await persist(s,{...s.book,profile:{name:String(i)}})
  const list = await slot.history()
  assert.equal(list.length,6)
  assert.equal(await slot.snapshot(list.find(x=>x.original)),raw)
  const before = await openArchive(await slot.snapshot(list[0]),pw,true)
  assert.equal(before.book.profile.name,"5")
  await persist(s,before.book)
  assert.equal((await login("old",pw)).book.profile.name,"5")
  assert.equal(await slot.snapshot((await slot.history())[0]),s.raw)
  await assert.rejects(persist(s,s.book),/别处/)
  assert.equal((await slot.history()).length,6)
})

test("无效导入、损坏快照和空间不足均不覆盖；事务回滚", async () => {
  await register("safe",pw)
  const s = await login("safe",pw)
  const bad = await seal(JSON.stringify({...s.book,rows:[{}]}),s.key)
  await assert.rejects(openArchive(bad,pw,true))
  await assert.rejects(openArchive(s.raw.replace(/"cipher":"./,'"cipher":"!'),pw))
  const put = IDBObjectStore.prototype.put
  try {
    IDBObjectStore.prototype.put = function(value,key) {
      if(key==="account:safe") throw new DOMException("full","QuotaExceededError")
      return put.call(this,value,key)
    }
    await assert.rejects(persist(s,s.book),e=>safeMessage(e,"").includes("空间不足"))
  } finally {
    IDBObjectStore.prototype.put = put
  }
  assert.equal(await s.store.read(),s.raw)
  assert.deepEqual(await s.store.history(),[])
})

test("改密前快照仅接受原密码，恢复保留现密码和编号，另一账号无法读取", async () => {
  await register("alpha",pw)
  await register("beta",pw)
  const a = await login("alpha",pw)
  const b = await login("beta",pw)
  const next = "synthetic-next-pass"
  const changed = await persist(a,{...a.book,profile:{name:"虚构"}},await derive(next))
  const [item] = await a.store.history()
  assert.equal(await b.store.snapshot(item),"")
  const raw = await a.store.snapshot(item)
  await assert.rejects(openArchive(raw,next))
  const before = await openArchive(raw,pw)
  await persist(changed,before.book)
  assert.deepEqual((await login("alpha",next)).book,a.book)
  await assert.rejects(login("alpha",pw))
})
