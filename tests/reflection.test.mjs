import test from "node:test"
import assert from "node:assert/strict"
import { draft, prepare, parseBook, shift } from "../app/model.ts"
import { compare, backlog, retryPlan, reflectOn } from "../app/reflection.ts"
import { remember, defaults } from "../app/coach.ts"

const now="2026-12-31", tomorrow=shift(now,1)
const make=(kind,offset,fields)=>prepare(draft(kind,shift(now,offset),fields))
const goal=make("goal",-40,{title:"课程"})
const task=(offset,extra={})=>make("task",offset,{title:"阅读",goal:goal.id,...extra})
const a=task(-2), b=task(-1,{title:"练习"})
const book={schema:1,profile:{},rows:[goal,a,b]}
const reason={category:"任务太大",detail:"先做第一题",id:a.id}

test("昨天起按连续日期触发，空档、已补完、今天、重复日期不凑数",()=>{
 assert.equal(backlog(book,now).days,2)
 for(const rows of [[a,task(0)],[b,task(-1)],[b,task(-3)],[b,{...a,doneOn:now}]]){
   assert.equal(backlog({...book,rows},now).prompt,false)
 }
 assert.equal(backlog({...book,rows:[task(-3),a,b]},now).days,3)
})
test("按真实完成日比较两个完整周期，转账和缺测不计，学习、项目按记录日",()=>{
 const rows=[goal,task(-20,{doneOn:shift(now,-7)}),task(-9,{doneOn:shift(now,-8)}),task(-1,{doneOn:now}),
  make("body",-1,{sleep:"0",workout:"20"}),make("body",-2,{sleep:"8"}),make("body",-3,{weight:"60"}),
  make("money",-7,{flow:"支出",amount:"0.10"}),make("money",-2,{flow:"支出",amount:"0.20"}),
  make("money",-3,{flow:"转账",amount:"99"}),make("note",-1,{type:"学习"}),make("note",-2,{type:"读书",monthOnly:"yes"}),
  make("review",-1,{type:"项目复盘"})]
 const {recent,prior,goals}=compare({...book,rows},now,7)
 assert.equal(recent.expense,30)
 assert.equal(prior.expense,null)
 assert.equal(recent.income,null)
 assert.equal(recent.sleep,4)
 assert.equal(prior.sleep,null)
 assert.equal(recent.workout,20)
 assert.equal(recent.study,1)
 assert.equal(recent.projects,1)
 assert.deepEqual(goals.map(g=>[g.recent,g.prior,g.total,g.done]),[[1,1,3,3]])
 assert.equal(compare(book,"2027-01-02",7).recent.from,"2026-12-26")
})
test("先问原因，再预览；避开已有计划，保留编号，确认时同时写入复盘，拒绝过期操作",()=>{
 const src=remember({...book,rows:[...book.rows,task(1,{title:"上课",begin:"08:00",finish:"09:00"})]},defaults,now,"")
 assert.equal(retryPlan(src,now,tomorrow,"08:00",{...reason,category:""}).items.length,0)
 const {items}=retryPlan(src,now,tomorrow,"08:00",reason)
 assert.equal(items[0].row.begin,"09:00")
 assert.equal(items[0].row.finish,"09:20")
 assert.equal(a.day,shift(now,-2))
 const next=parseBook(JSON.stringify(reflectOn(src,now,"08:00",reason,items)))
 assert.equal(next.rows.find(t=>t.id===a.id).day,tomorrow)
 assert.equal(next.rows.find(t=>t.id===a.id).goal,goal.id)
 assert.match(next.rows.find(t=>t.kind==="review").text,/先做第一题/)
 assert.throws(()=>reflectOn(next,now,"08:00",reason,items))
 assert.throws(()=>reflectOn(src,now,"08:00",{...reason,id:b.id},items))
})
test("只记录不改期；不擅自延期、重复生成或修改暂停目标",()=>{
 const next=reflectOn(book,now,"08:00",reason,[])
 assert.equal(backlog(next,now).prompt,false)
 assert.equal(next.rows.find(t=>t.id===a.id).day,a.day)
 assert.throws(()=>reflectOn(book,now,"08:00",{...reason,category:"其他",detail:"  "},[]))
 for(const rows of [[goal,{...a,due:now},b],[goal,a,b,task(1)],[{...goal,type:"已暂停"},a,b]]){
   assert.equal(retryPlan({...book,rows},now,tomorrow,"08:00",reason).items.length,0)
 }
})
test("换时段依据过去14天同日完成样本，不足时不声称个人偏好",()=>{
 const options={...reason,category:"时间不合适"}
 const rows=[...book.rows,...[-5,-6,-7].map(d=>task(d,{begin:"15:00",finish:"15:30",doneOn:shift(now,d)}))]
 const plan=retryPlan({...book,rows},now,tomorrow,"08:00",options)
 assert.equal(plan.items[0].row.begin,"12:00")
 assert.match(plan.notes.join(""),/3\/3/)
 assert.match(retryPlan(book,now,tomorrow,"08:00",options).notes.join(""),/不足/)
})
test("过量时先建议空闲日期，样本不算今天；确认前新增的冲突不得覆盖",()=>{
 const options={...reason,category:"计划太多"}
 const busy=task(1,{title:"访谈",begin:"08:00",finish:"09:00"})
 const src={...book,rows:[...book.rows,busy,task(0,{doneOn:now})]}
 const blocked=retryPlan(src,now,tomorrow,"08:00",options)
 assert.equal(blocked.items.length,0)
 assert.match(blocked.notes.join(""),/暂不加量/)
 const {items}=retryPlan(book,now,tomorrow,"08:00",options)
 assert.equal(items.length,1)
 assert.throws(()=>reflectOn(src,now,"08:00",options,items),/重叠/)
 assert.equal(book.rows.length,3)
})
