import test from "node:test"
import assert from "node:assert/strict"
import { draft, prepare } from "../app/model.ts"
import { notices, moveTask } from "../app/reminders.ts"

const d="2026-12-31"
const a=prepare(draft("task",d,{title:"虚构私密内容",goal:"g",begin:"08:00",finish:"09:00",due:"2027-01-01"}))
const b={...a,id:"b",title:"练习",doneOn:d}
test("按北京时间定时，部分完成、全部完成、无安排和关闭；通知不泄露名称",()=>{
  const rows=[a,b,draft("note",d)]
  const list=notices(rows,d,"21:00")
  assert.equal(list.length,1)
  assert.equal(list[0].at,Date.parse(d+"T13:00:00Z"))
  assert.match(list[0].body,/已完成 1.*待完成 1/)
  assert.ok(!JSON.stringify(list).includes(a.title))
  assert.match(notices([b],d,"21:00")[0].body,/全部完成/)
  assert.deepEqual(notices(rows,d,""),[])
  assert.deepEqual(notices(rows,d,"25:00"),[])
  assert.deepEqual(notices(rows,"2027-01-01","21:00"),[])
})
test("改期保留编号与目标，顺延截止日，提示冲突；拒绝重复、已完成和非法日期",()=>{
  const day="2027-01-01"
  const other={...a,id:"x",day,title:"另一个行动"}
  const result=moveTask([a,b,other],a,day)
  assert.deepEqual(result.item,{...a,day,due:"2027-01-02"})
  assert.equal(result.conflict,other)
  assert.equal(a.day,d)
  assert.throws(()=>moveTask([a,{...other,title:a.title}],a,day))
  assert.throws(()=>moveTask([b],b,day))
  assert.throws(()=>moveTask([a],a,"2027-02-29"))
})
