import test from "node:test"
import assert from "node:assert/strict"
import { draft, prepare, parseBook, shift, removeRow } from "../app/model.ts"
import { intent, scene, memories, saveMemory, relation, startTrial, trialState, updateTrial } from "../app/assistant.ts"

const now="2026-12-31"
const empty={schema:1,profile:{},rows:[]}
const row=(kind,i,fields={})=>prepare(draft(kind,shift(now,i),fields))
const sample=(i,hours,done)=>[row("body",i,{sleep:String(hours)}),row("task",i,{title:"练习",doneOn:done?shift(now,i):""})]
const book={...empty,rows:Array.from({length:8},(_,i)=>sample(-8+i,i<4?6:8,i>=4)).flat()}

test("早中晚场景、询问与意图分开，普通计划保留给快记",()=>{
 assert.deepEqual([8,12,17,18,1].map(scene),["早晨","白天","白天","晚上","晚上"])
 assert.equal(intent("我的睡眠和计划有什么关联？").action,"trial")
 assert.equal(intent("开始实验").action,"trial")
 assert.equal(intent("今天还有哪些没做完？").action,"pending")
 assert.equal(intent("明天下午三点写报告").action,"quick")
 assert.equal(intent("今天的计划是晚上研究关联分析").action,"quick")
 assert.equal(intent("帮我打开个人财务").action,"page")
 assert.equal(intent("添加一个目标").action,"create")
 assert.equal(intent("我决定上课，因为需要练习，因为还要考试").reason,"需要练习，因为还要考试")
 assert.equal(intent("结果是完成了课程").text,"完成了课程")
 assert.equal(intent("我为什么决定学统计？").text,"学统计")
 assert.equal(intent("记住：第一次完成课程项目").action,"event")
})
test("只收录明确保存的经历和决策，允许补结果和删除，普通复盘不进入记忆",()=>{
 const request=intent("我决定学统计，因为想理解数据，结果完成了课程")
 assert.deepEqual(request,{action:"decision",text:"学统计",reason:"想理解数据",outcome:"完成了课程"})
 const source={...empty,rows:[row("review",-1,{title:"学统计",text:"普通复盘"})]}
 const first=saveMemory(source,now,{...request,day:now})
 assert.equal(source.rows.length,1)
 const [decision]=memories(parseBook(JSON.stringify(first)),"学统计")
 assert.equal(decision.text,"想理解数据")
 assert.equal(decision.gain,"完成了课程")
 const next=saveMemory(first,now,{...request,day:now,outcome:"已应用"},decision)
 assert.equal(memories(next,"应用")[0].id,decision.id)
 assert.equal(memories(removeRow(next,decision.id),"").length,0)
 assert.throws(()=>saveMemory(next,now,{...request,day:now},decision))
 assert.throws(()=>saveMemory(empty,now,{...request,reason:" ",day:now}))
 assert.throws(()=>saveMemory(empty,now,{...request,day:shift(now,1)}))
 assert.equal(memories(saveMemory(empty,now,{...intent("记住：获奖"),day:now}),"")[0].title,"获奖")
})
test("仅比较配对完整日，每日等权，重复睡眠取均值，补做不算当日完成，排除今天和缺失",()=>{
 const rows=[...book.rows,row("body",-8,{sleep:"6"}),row("task",-1,{title:"额外"}),row("task",-4,{title:"补做",doneOn:now}),
  ...sample(0,9,true),...sample(-29,9,true),row("body",-11,{sleep:"7"}),row("task",-12,{title:"无睡眠"})]
 const result=relation({...book,rows},now)
 assert.equal(result.days.length,8)
 assert.equal(result.low.rate,0)
 assert.equal(result.high.rate,75)
 assert.equal(result.signal,true)
 assert.equal(relation(empty,now).signal,false)
 assert.equal(relation({...book,rows:book.rows.slice(2)},now).signal,false)
 assert.equal(relation({...book,rows:book.rows.map(r=>({...r,sleep:"7"}))},now).signal,false)
 assert.equal(relation({...book,rows:book.rows.map(r=>({...r,doneOn:r.day}))},now).signal,false)
})
test("仅确认后创建七天实验，不造待办；拒绝重复、提前打卡和过期修改，跨年可停止",()=>{
 assert.throws(()=>startTrial(book,now,"  "))
 const next=startTrial(book,now,"睡前提前放下手机")
 assert.equal(next.rows.length,book.rows.length+1)
 const trial=next.rows[0]
 assert.equal(trial.trialStart,"2027-01-01")
 assert.equal(trialState(next,trial,now).status,"待开始")
 assert.throws(()=>startTrial(next,now,"第二个实验"))
 assert.throws(()=>updateTrial(next,trial,now,"check"))
 const tomorrow=shift(now,1)
 const checked=updateTrial(next,trial,tomorrow,"check")
 assert.equal(trialState(checked,checked.rows[0],tomorrow).checks.length,1)
 assert.throws(()=>updateTrial(checked,trial,tomorrow,"check"))
 const stopped=updateTrial(checked,checked.rows[0],tomorrow,"stop")
 assert.equal(trialState(stopped,stopped.rows[0],tomorrow).status,"已停止")
 assert.throws(()=>updateTrial(stopped,stopped.rows[0],tomorrow,"check"))
})
test("实验结束后比较前后七天，完整日才统计，未记录不补零，允许填写结论",()=>{
 const started=startTrial(empty,now,"调整作息")
 const trial=started.rows[0]
 const next={...started,rows:[trial,...sample(0,6,false),...sample(1,8,true),...sample(7,7,true),...sample(8,7,true)]}
 assert.equal(trialState(next,trial,now).before.n,0)
 assert.equal(trialState(next,trial,shift(now,7)).during.n,1)
 const state=trialState(next,trial,shift(now,8))
 assert.equal(state.status,"已结束")
 assert.equal(state.during.n,2)
 assert.equal(state.during.rate,100)
 assert.equal(state.before.rate,0)
 assert.equal(state.before.sleep,6)
 assert.equal(trialState(started,trial,now).before.rate,null)
 assert.equal(updateTrial(next,trial,shift(now,8),"result","样本太少").rows[0].gain,"样本太少")
})
