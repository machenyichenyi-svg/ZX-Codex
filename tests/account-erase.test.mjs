import test from "node:test"
import assert from "node:assert/strict"
import "fake-indexeddb/auto"
import {browserSlot} from "../app/storage.ts"
import {derive,seal} from "../app/vault.ts"

test("清除副本只删除当前账号及其历史，拒绝过期窗口",async()=>{
  const a=browserSlot("sync:fixture","A"),b=browserSlot("sync:fixture2","B")
  const key=await derive(crypto.randomUUID())
  const [one,two,three]=await Promise.all(["one","two","three"].map(s=>seal(s,key)))
  for(const store of [a,b]){
    await store.write(one,"")
    await store.write(two,one,true)
    await store.write(three,two)
  }
  await assert.rejects(a.erase(two))
  assert.ok(await a.read()===three)
  assert.equal((await a.history()).length,2)
  await a.erase(three)
  assert.equal(await a.read(),"")
  assert.deepEqual(await a.history(),[])
  assert.ok(await b.read()===three)
  assert.equal((await b.history()).length,2)
})
