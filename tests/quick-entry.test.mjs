import test from "node:test"
import assert from "node:assert/strict"
import { draft, prepare, parseBook } from "../app/model.ts"
import { interpret, writeEntry, undoEntry, chooseMatch, issueFor, collision } from "../app/quick-entry.ts"
const now="2026-12-31"
const empty={schema:1,profile:{},rows:[]}
const task=(title,extra={})=>prepare(draft("task",now,{title,...extra}))
const run=(text,rows=[])=>interpret(text,now,now,rows)
test("自然语句保留时间点、时段和模糊时段，跨年继承日期",()=>{
 const plan=run("今天的安排是：早上八点开会，然后下午健身，晚上九点读书半小时。明天上午9:30到11:00 写报告，接着去买菜")
 assert.equal(issueFor(plan,[]),"")
 assert.deepEqual(plan.map(p=>[p.row.title,p.row.day,p.row.begin,p.row.finish,p.row.slot]),[
 ["开会",now,"08:00","",""],["健身",now,"","","下午"],["读书半小时",now,"21:00","21:30",""],
 ["写报告","2027-01-01","09:30","11:00",""],["去买菜","2027-01-01","","",""]])
})
test("新增写入可撤销且不触碰其他行，重复、无效及取消不会部分保存",()=>{
 const before=structuredClone(empty), text="八点开会，九点散步"
 const receipt=writeEntry(before,run(text),text,now)
 assert.deepEqual(before,empty)
 assert.equal(receipt.book.rows.length,2)
 assert.equal(parseBook(JSON.stringify(receipt.book)).quickHistory.length,1)
 assert.throws(()=>writeEntry(receipt.book,run(text),text,now))
 assert.throws(()=>writeEntry(empty,run("阅读，25:30散步"),text,now))
 const other=task("其他")
 assert.deepEqual(undoEntry({...receipt.book,rows:[other,...receipt.book.rows]},receipt.log).rows,[other])
 assert.throws(()=>undoEntry({...receipt.book,rows:receipt.book.rows.map(r=>({...r,doneOn:now}))},receipt.log))
})
test("改期和改名保留原 ID、时长、目标和截止，历史可追溯，旧预览不能覆盖新修改",()=>{
 const a=task("健身",{goal:"g",begin:"14:00",finish:"15:00",due:now}),b=task("学习Python",{begin:"21:00",finish:"22:00"})
 const text="今天下午突然有事，把健身改到明天下午三点，晚上学习Python改成看电影"
 const rows=[a,b], plan=run(text,rows)
 assert.equal(plan.length,2)
 const {book,log}=writeEntry({...empty,rows},plan,text,now)
 assert.equal(book.rows.length,2)
 assert.deepEqual(book.rows.map(r=>r.id),[a.id,b.id])
 assert.equal(book.rows[0].goal,"g")
 assert.equal(book.rows[0].finish,"16:00")
 assert.equal(book.rows[0].due,"2027-01-01")
 assert.equal(book.rows[1].title,"看电影")
 assert.deepEqual(undoEntry(book,log).rows,rows)
 assert.throws(()=>writeEntry({...empty,rows:[{...a,title:"已修改"},b]},plan,text,now))
})
test("同名需选择，已完成和未找到不新增，关闭历史仍能撤销",()=>{
 const a=task("游泳"),b=task("游泳"),c=task("游泳",{doneOn:now}),rows=[a,b,c]
 const text="把游泳推迟到明天"
 const plan=run(text,rows)
 assert.ok(issueFor(plan,rows))
 assert.equal(plan[0].choices.length,2)
 const selected=chooseMatch(plan[0],b)
 const {book,log}=writeEntry({...empty,rows,quickHistoryOff:true},[selected],text,now)
 assert.equal(book.quickHistory,undefined)
 assert.equal(book.rows[1].day,"2027-01-01")
 assert.deepEqual(undoEntry(book,log).rows,rows)
 assert.ok(issueFor(run(text,[c]),[c]))
 assert.ok(issueFor(run("把会议改到下周",[]),[]))
})
test("健康、收支和计划分开保存，金额不误作余额",()=>{
 const text="今天体重72.5公斤，早餐花了10元，兼职收入150元，明天去游泳"
 const {book}=writeEntry(empty,run(text),text,now)
 assert.deepEqual(book.rows.map(r=>r.kind),["body","money","money","task"])
 assert.equal(book.rows[1].flow,"支出")
 assert.equal(book.rows[2].amount,"150")
 assert.equal(book.rows[3].day,"2027-01-01")
})
test("无标点语音与下午时间继承，时点落在时段内需提醒",()=>{
 const plan=run("我今天早上八点开会下午两点健身晚上八点写代码")
 assert.deepEqual(plan.map(p=>p.row.begin),["08:00","14:00","20:00"])
 assert.deepEqual(run("下午两点读书，五点跑步").map(p=>p.row.begin),["14:00","17:00"])
 assert.ok(collision(plan,[task("运动",{begin:"13:00",finish:"15:00"})]))
 assert.equal(collision(plan,[task("运动",{begin:"13:00",finish:"14:00"})]),false)
})
test("同一时段换安排不静默覆盖，薪资收入、预算和负数不能误记支出",()=>{
 const a=task("跑步",{begin:"08:00",finish:"09:00"})
 const [p]=run("8:00-9:00 开会",[a])
 assert.ok(p.alternative)
 assert.ok(issueFor([p],[a]))
 assert.equal(chooseMatch(p,a).row.id,a.id)
 assert.equal(run("工资5000元")[0].row.flow,"收入")
 for(const t of ["预算200元","余额100元","午餐-20元","转账50元","计划花100元","收入1,200元还没到账"]) {
   assert.ok(issueFor(run(t),[]),t)
 }
})
