import test from "node:test"
import assert from "node:assert/strict"
import { draft, prepare, parseBook } from "../app/model.ts"
import { defaults, remember, patterns, generate, negotiate, risks, suggestion, checkDraft, confirmDraft, overBudget } from "../app/coach.ts"

const now="2026-12-31", day="2027-01-01"
const a=prepare(draft("goal",now,{title:"课程",focusY2027Q1:"数据建模"}))
const b=prepare(draft("goal",now,{title:"阅读"}))
const task=(title,begin,finish,extra={})=>prepare(draft("task",day,{title,begin,finish,...extra}))
const book={schema:1,profile:{focusIds:JSON.stringify([b.id])},rows:[a,b]}
const routine={...defaults,start:"08:00",end:"13:00",minutes:45,blocks:[{title:"上课",days:"135",start:"08:00",end:"10:00"}]}

test("旧档案默认值、作息变更留因、历史往返和错误时间",()=>{
 assert.equal(patterns(book).length,0)
 const first=remember(book,routine,now,"")
 assert.throws(()=>remember(first,defaults,day,"   "),/原因/)
 assert.throws(()=>remember(book,{...routine,end:"07:00"},day,""))
 const next=remember(first,defaults,day,"课程结束")
 const log=patterns(parseBook(JSON.stringify(next)))
 assert.equal(log.length,2)
 assert.equal(log[0].reason,"课程结束")
 assert.equal(log[1].routine.blocks[0].title,"上课")
 assert.equal(patterns(first).length,1)
})
test("避让固定课、时间点和时段，置顶优先，跨年采用季度目标；仅确认落盘",()=>{
 const source={...book,rows:[...book.rows,task("会面","10:00","10:30"),task("电话","11:20","")]}
 const saved=remember(source,routine,now,"")
 const plan=generate(saved,day,now,"08:00")
 assert.equal(plan.items[0].row.goal,b.id)
 assert.equal(plan.items[0].row.begin,"10:30")
 assert.equal(plan.items[1].row.title,"数据建模")
 assert.ok(plan.items[1].row.begin>"11:20")
 assert.equal(saved.rows.length,4)
 const after=confirmDraft(saved,plan.items,now,"08:00")
 assert.equal(after.rows.length,6)
 assert.equal(generate(after,day,now,"08:00").items.length,0)
 assert.throws(()=>confirmDraft(after,plan.items,now,"08:00"))
})
test("过期、暂停和已安排目标不重排；满日不塞入，今日不排过去，星期规则有效",()=>{
 const src=remember({...book,rows:[a,{...b,type:"已暂停"},task("完成了","09:00","10:00",{goal:a.id,doneOn:day})]},routine,now,"")
 assert.equal(generate(src,day,now,"08:00").items.length,0)
 const saved=remember(book,routine,now,"")
 assert.equal(generate(saved,now,now,"12:55").items.length,0)
 assert.equal(generate(saved,now,now,"09:00").items[0].row.begin,"09:00")
 assert.equal(generate({...saved,rows:[{...a,due:now}]},day,now,"08:00").items.length,0)
})
test("冲突主动提示，换时间尊重用户约束、原编号和截止；保存时复查",()=>{
 const old=task("练习","08:30","09:00",{goal:a.id,due:day,deadline:"12:00"})
 const src=remember({...book,rows:[a,old]},routine,now,"")
 assert.match(risks(src,day)[0].reason,/上课/)
 const initial=generate(src,day,now,"08:00").items
 assert.equal(initial[0].row.begin,"10:00")
 const next=negotiate(src,initial,0,"上午十一点以后",now,"08:00")
 assert.equal(next.row.begin,"11:00")
 assert.equal(initial[0].row.begin,"10:00")
 assert.throws(()=>negotiate(src,initial,0,"下午两点以后",now,"08:00"))
 assert.equal(confirmDraft(src,[next],now,"08:00").rows[1].id,old.id)
 assert.ok(checkDraft({...src,rows:[a,{...old,doneOn:day}]},[next],now,"08:00"))
 assert.ok(checkDraft(src,[{...next,row:{...next.row,title:" "}}],now,"08:00"))
})
test("重复计划只生成候选，未确认不写入，重复日期不凑次数",()=>{
 const rows=["27","28","29"].map(d=>task("散步","11:00","11:30",{day:"2026-12-"+d}))
 assert.equal(suggestion({...book,rows:[rows[0],rows[0],rows[1]]},now),undefined)
 assert.equal(suggestion({...book,rows},now).title,"散步")
 assert.equal(patterns(book).length,0)
})
test("仅统计当日支出，等于参考值不提醒，按分比较",()=>{
 const money=(flow,amount,date=now)=>draft("money",date,{flow,amount})
 const rows=[money("收入","200"),money("转账","80"),money("支出","60","2026-12-30"),money("支出","20.10"),money("支出","29.90")]
 const src=remember({...book,rows},{...routine,budget:"50"},now,"")
 assert.equal(overBudget(src,now),false)
 assert.equal(overBudget({...src,rows:[...rows,money("支出","0.01")]},now),true)
})
test("固定课程本身不算冲突；重叠行动只调整一个；改回冲突时间不能确认",()=>{
 const lecture=task("上课","08:00","10:00")
 const one=task("讨论","10:00","11:00"),two=task("阅读","10:30","11:30")
 const src=remember({...book,rows:[lecture,one,two]},routine,now,"")
 assert.equal(risks(src,day).length,1)
 const {items}=generate(src,day,now,"08:00")
 assert.equal(items.length,1)
 const [change]=items
 assert.match(checkDraft(src,[{...change,row:change.before}],now,"08:00"),/重叠/)
 const saved=confirmDraft(src,items,now,"08:00")
 assert.equal(saved.rows.length,3)
 assert.equal(risks(saved,day).length,0)
 assert.equal(src.rows[2].begin,"10:30")
})
