import test from "node:test"
import assert from "node:assert/strict"
import { draft, prepare, parseBook } from "../app/model.ts"
import { series, daily, overlaps, breakdown } from "../app/agenda.ts"

const task = prepare(draft("task","2028-01-31",{title:"练习",begin:"09:00",finish:"10:00",due:"2028-02-01",goal:"g"}))
test("按月保留原日号，闰月取月末，截止日等距顺延，去重且每项可独立完成",()=>{
  const {items,skipped} = series([task],{...task,id:""},"每月",3)
  assert.equal(skipped,1)
  assert.deepEqual(items.map(t=>[t.day,t.due]),[["2028-02-29","2028-03-01"],["2028-03-31","2028-04-01"]])
  assert.equal(new Set(items.map(t=>t.id)).size,2)
  assert.ok(items.every(t=>t.goal==="g" && !t.doneOn))
  parseBook(JSON.stringify({schema:1,rows:items,profile:{}}))
})
test("跨年、工作日、每周、自定义间隔和异常输入",()=>{
  const t={...task,day:"2027-12-31",due:""}
  for(const [mode,day] of [["每天","2028-01-01"],["工作日","2028-01-03"],["每周","2028-01-07"],["自定义","2028-01-04"]])
    assert.equal(series([],t,mode,2,4).items[1].day,day)
  for(const n of [1,2.5,101]) assert.throws(()=>series([],task,"每天",n))
  assert.throws(()=>series([],{...task,day:""},"每天",2))
})
test("同日交叠提醒，首尾相接、不同日、编辑自身不提醒",()=>{
  const other={...task,id:"other",begin:"09:30"}
  assert.ok(overlaps(task,other))
  for(const row of [task,{...other,begin:"10:00",finish:"11:00"},{...other,day:"2028-02-01"}])
    assert.equal(overlaps(task,row),false)
})
test("按计划日统计，未排期和非任务不计；目标分步跨月、忽略空行",()=>{
  const tasks=breakdown([], {...task,kind:"goal"}, "甲\n\n乙",task.day,true)
  assert.deepEqual(tasks.map(t=>t.day),["2028-01-31","2028-02-01"])
  assert.ok(tasks.every(t=>t.goal===task.id))
  const result=daily([...tasks,{...task,doneOn:"2028-02-01"}, {...task,day:""},draft("note",task.day)],task.day)
  assert.equal(result.items.length,2)
  assert.equal(result.items[0].id,task.id)
  assert.equal(result.done,1)
})
