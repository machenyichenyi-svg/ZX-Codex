import test from "node:test"
import assert from "node:assert/strict"
import { retryDelay, connectionError } from "../app/reconnect.ts"

test("断网逐步延长重试，成功后恢复正常间隔",()=>{
  assert.deepEqual([1,2,3,4,5,6,100,0].map(retryDelay),[3000,6000,12000,24000,48000,60000,60000,15000])
  assert.ok(connectionError(new DOMException("","TimeoutError")))
  assert.ok(connectionError(new TypeError("fetch")))
  assert.equal(connectionError(new Error("配对已失效")),false)
})
