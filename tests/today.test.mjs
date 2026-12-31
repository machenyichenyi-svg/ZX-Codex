import test from "node:test"
import assert from "node:assert/strict"
import { draft } from "../app/model.ts"
import { featured, groups, lanes, message, parsePlans, checkBatch, periodKey } from "../app/today.ts"

const day="2026-12-31"
const goals=["a","b","c","d"].map(id=>draft("goal",day,{id,title:id}))
test("最多三个目标，保留置顶顺序，忽略失效和重复编号",()=>{
  assert.deepEqual(featured(goals,'["d","bad","a","a","c","b"]').map(g=>g.id),["d","a","c"])
  assert.equal(featured(goals,"invalid").length,3)
  assert.deepEqual(featured(goals,'["b"]').map(g=>g.id),["b"])
})
test("按计划日期逐级归组，跨年周不重复计，未排期不丢失",()=>{
  const rows=[day,"2027-01-01","2027-04-20",""].map(d=>draft("task",d))
  const years=groups(rows,0)
  assert.equal(years.length,3)
  assert.equal(groups(years.find(([k])=>k==="2027年")[1],1).length,2)
  assert.equal(groups(rows.slice(0,1),3)[0][0],"12-28 起")
  assert.equal(periodKey(day,1),"focusY2026Q4")
  assert.notEqual(periodKey(day,3),periodKey("2027-01-01",3))
  assert.equal(periodKey("",0),"")
  assert.equal(lanes(rows).flatMap(([,list])=>list).length,4)
})
test("反馈风格不改变事实，无任务不报全部完成",()=>{
  assert.match(message("",2,3),/2.*3/)
  assert.match(message("数据",2,3),/67%/)
  assert.doesNotMatch(message("",0,0),/全部完成/)
  assert.match(message("",1,1),/全部完成/)
})
test("明日语音式长句、跨年、上午下午时间段和日期切换",()=>{
  const rows=parsePlans("明天早上八点到九点背英语，下午2:15-3:30 写报告。今天散步",day,day)
  assert.deepEqual(rows.map(r=>[r.day,r.begin,r.finish,r.title]),[
    ["2027-01-01","08:00","09:00","背英语"],["2027-01-01","14:15","15:30","写报告"],[day,"","","散步"]])
  assert.equal(parsePlans("八点半读书",day,day)[0].begin,"08:30")
  assert.equal(parsePlans("晚上七点到八点运动",day,day)[0].finish,"20:00")
})
test("不猜结束时间，阻止非法日期、反向时段、空白、同批和已有重复",()=>{
  for(const line of ["早上八点游泳","09:00-08:00游泳","25:00-26:00练习","2027-02-29 学习","今天"]) {
    assert.ok(checkBatch(parsePlans(line,day,day),[]))
  }
  assert.ok(checkBatch([],[]))
  const rows=parsePlans("读书，读书",day,day)
  assert.ok(checkBatch(rows,[]))
  assert.ok(checkBatch(rows.slice(1),rows.slice(0,1)))
  assert.equal(checkBatch(parsePlans("读书，跑步",day,day),[]),"")
})
test("半小时、分钟时长不必再补结束时间，明确休息不进入待办",()=>{
  const rows=parsePlans("明天早上八点背半小时英语，休息，晚上九点阅读30分钟",day,day)
  assert.deepEqual(rows.map(t=>t.finish),["08:30","21:30"])
  assert.equal(checkBatch(rows,[]),"")
  assert.equal(parsePlans("休息，休息日",day,day).length,0)
  assert.equal(parsePlans("23:50阅读30分钟",day,day)[0].finish,"")
})
