import test from "node:test"
import assert from "node:assert/strict"
import { draft, prepare, validate, parseBook, totals, accounts } from "../app/model.ts"
import { late, orderTasks, quadrants, monthly, cents } from "../app/planner.ts"

test("截止分钟、完成、旧任务与四象限排序", () => {
  const t = draft("task","2025-01-01",{title:"练习",begin:"09:00",finish:"10:00",due:"2025-01-02",deadline:"13:15"})
  assert.equal(validate(t),"")
  assert.ok(validate({...t,finish:"08:00"}))
  assert.ok(validate({...t,due:t.day,deadline:"09:59"}))
  assert.equal(late(t,t.due,"13:15"),false)
  assert.equal(late(t,t.due,"13:16"),true)
  assert.equal(late({...t,doneOn:t.day},t.due,"13:16"),false)
  assert.ok(late({...t,due:"",deadline:""},t.due,"00:00"))
  assert.ok(orderTasks({...t,quadrant:quadrants[0]},t)<0)
})
test("按月整数分汇总，转账和快照隔离，编辑删除重算",()=>{
  const row = (flow,amount,day="2025-01-31")=>prepare(draft("money",day,{flow,amount,category:"餐饮",motive:"刚需"}))
  const rows=[row("支出","0.1"),row("支出","0.20"),row("收入","10"),row("转账","20"),row("支出","5","2025-02-01")]
  assert.equal(cents("-1"),0)
  assert.ok(validate(row("支出","0.001")))
  assert.ok(validate(row("支出","-1")))
  const m=monthly(rows,"2025-01")
  assert.equal(m.income,1000)
  assert.equal(m.expense,30)
  assert.equal(m.categories.get("餐饮"),30)
  assert.deepEqual(totals(rows,accounts),{})
  rows[0].motive="欲望"
  rows.splice(1,1)
  assert.equal(monthly(rows,"2025-01").motives.get("欲望"),10)
  const b={schema:1,profile:{},rows:[...rows,prepare(draft("body","2025-01-31",{part:"背部",custom:"测试记录"}))]}
  assert.deepEqual(parseBook(JSON.stringify(b)),b)
})
