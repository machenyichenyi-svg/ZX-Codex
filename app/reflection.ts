import { draft, insert, isDay, prepare, shift, validate, type Book, type Item } from "./model.ts"
import { cents, orderTasks } from "./planner.ts"
import { confirmDraft, current, slot, type Choice } from "./coach.ts"
import { pins } from "./today.ts"

// 比较相邻且完整的自然日窗口，不把今天尚未发生的事当作下降。
function period(rows:Item[],from:string,to:string) {
  const inRange=(d:string)=>d>=from&&d<=to
  const counts=new Map<string,number>()
  let sleepHours=0, samples=0, study=0, projects=0
  let expense:number|null=null,income:number|null=null,workout:number|null=null
  for(const r of rows){
    if(r.kind==="task"&&r.goal&&inRange(r.doneOn)) counts.set(r.goal,(counts.get(r.goal)||0)+1)
    if(!inRange(r.day)||r.monthOnly) continue
    if(r.kind==="body"){
      if(r.sleep?.trim()&&Number.isFinite(+r.sleep)){sleepHours+=Number(r.sleep);samples++}
      if(r.workout?.trim()&&Number.isFinite(+r.workout)) workout=(workout??0)+Number(r.workout)
    }
    if(r.kind==="money"&&cents(r.amount)){
      if(r.flow==="支出") expense=(expense??0)+cents(r.amount)
      if(r.flow==="收入") income=(income??0)+cents(r.amount)
    }
    if(r.kind==="note"&&["学习","读书"].includes(r.type)) study++
    if(r.kind==="review"&&r.type==="项目复盘") projects++
  }
  return {from,to,counts,study,projects,expense,income,workout,samples,sleep:samples?sleepHours/samples:null}
}

export function compare(book:Book,now:string,days:number){
  const recent=period(book.rows,shift(now,-days),shift(now,-1))
  const prior=period(book.rows,shift(now,-2*days),shift(recent.from,-1))
  const pinned=pins(book.profile.focusIds)
  const totals=new Map<string,{done:number;total:number}>()
  for(const t of book.rows){
    if(t.kind!=="task"||!t.goal) continue
    const count=totals.get(t.goal)??{done:0,total:0}
    count.total++
    if(t.doneOn) count.done++
    totals.set(t.goal,count)
  }
  const rank=(id:string)=>pinned.includes(id)?pinned.indexOf(id):Infinity
  const goals=book.rows.filter(g=>g.kind==="goal"&&
    (g.type==="进行中"||pinned.includes(g.id)||recent.counts.has(g.id)||prior.counts.has(g.id)))
    .sort((a,b)=>rank(a.id)-rank(b.id))
    .map(g=>({goal:g,...(totals.get(g.id)??{done:0,total:0}),recent:recent.counts.get(g.id)||0,prior:prior.counts.get(g.id)||0}))
  return {recent,prior,goals}
}

export function backlog(book:Book,now:string){
  const from=shift(now,-14)
  const tasks=book.rows.filter(t=>t.kind==="task"&&!t.doneOn&&t.day>=from&&t.day<now).sort(orderTasks)
  const dates=new Set(tasks.map(t=>t.day))
  let days=0
  while(days<14&&dates.has(shift(now,-days-1))) days++
  const reviewed=book.rows.some(r=>r.kind==="review"&&r.template==="retry"&&r.day===now)
  return {tasks,days,prompt:days>=2&&!reviewed}
}

export const causes=["计划太多","时间不合适","任务太大","临时有事","其他"]
export type Reflection={category:string;detail:string;id:string}
export function reasonValid(r:Reflection){
  return causes.includes(r.category)&&r.detail.length<=160&&(r.category!=="其他"||!!r.detail.trim())
}

// 只把原计划时段与同日完成做关联，不把开始时刻当成实际完成时间。
function evidence(book:Book,now:string){
  const bands=[{name:"上午",lo:0,hi:720},{name:"下午",lo:720,hi:1080},{name:"晚上",lo:1080,hi:1440}]
    .map(b=>({...b,done:0,count:0}))
  const from=shift(now,-14)
  const dates=new Set<string>()
  let done=0,count=0
  for(const t of book.rows){
    if(t.kind!=="task"||!t.day||t.day<from||t.day>=now) continue
    dates.add(t.day)
    count++
    if(t.doneOn===t.day) done++
    if(!t.begin) continue
    const start=Number(t.begin.slice(0,2))*60+Number(t.begin.slice(3))
    const band=bands.find(b=>start>=b.lo&&start<b.hi)
    if(band){band.count++;if(t.doneOn===t.day) band.done++}
  }
  const best=bands.filter(b=>b.count>=3&&b.done>0).sort((a,b)=>b.done/b.count-a.done/a.count||b.count-a.count)[0]
  return {best,days:dates.size,done,count}
}

function obstacle(book:Book,t:Item,day:string){
  if(t.due&&day>t.due) return "会超过原截止日期，请先在行动详情调整截止日期。"
  if(t.goal){
    const goal=book.rows.find(g=>g.kind==="goal"&&g.id===t.goal)
    if(!goal||goal.type!=="进行中"||goal.due&&goal.due<day||goal.day>day) return "关联目标在这天不处于进行中。"
  }
  if(book.rows.some(r=>r.kind==="task"&&r.day===day&&r.title.trim()===t.title.trim()&&(r.goal||"")===(t.goal||"")))
    return "这天已有同名同目标行动，请另选日期。"
  return ""
}

export function retryPlan(book:Book,now:string,day:string,at:string,r:Reflection){
  const items:Choice[]=[],notes:string[]=[]
  const before=backlog(book,now).tasks.find(t=>t.id===r.id)
  if(!before||!reasonValid(r)||!isDay(day)||day<now) return {items,notes:["请检查原因、原行动和日期。"]}
  const {best,days,done,count}=evidence(book,now)
  notes.push("近 14 个完整日中，有 "+days+" 天安排了行动，"+count+" 项中有 "+done+" 项在计划当天完成。")
  const issue=obstacle(book,before,day)
  if(issue) return {items,notes:[...notes,issue]}
  const used=book.rows.filter(t=>t.kind==="task"&&t.day===day)
  const mins=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3))
  let length=before.finish&&before.begin?mins(before.finish)-mins(before.begin):current(book).minutes
  const changeTime=r.category==="时间不合适"
  if(r.category==="任务太大"){
    length=Math.min(20,length)
    notes.push("先留 "+length+" 分钟做第一步，完成整项后再勾选。")
  }else if(r.category==="计划太多"){
    const target=Math.max(1,Math.round(done/days))
    notes.push("按有计划日的同日完成均值取整，先试每天 "+target+" 项。所选日期已有 "+used.length+" 项。")
    if(used.length>=target) return {items,notes:[...notes,"建议另选较空的一天，暂不加量。"]}
  }else if(changeTime){
    notes.push(best ? best.name+"安排的行动有 "+best.done+"/"+best.count+" 在当天完成，优先试这个时段。" : "分时段记录不足，先找可用空档。")
  }else notes.push("只挪动这一项，其他安排不变。")
  const target={...before,day} as Item
  let row=changeTime&&best ? slot(book,target,used,now,at,length,best.lo,best.hi) : undefined
  if(!row&&changeTime&&best) notes.push("该时段排不下，改看其他空档。")
  row??=slot(book,target,used,now,at,length)
  if(row) items.push({row,before,reason:r.category+" · 重新安排"})
  else notes.push("没有符合原截止时间和作息的空档，请换一天。")
  return {items,notes}
}

export function reflectOn(book:Book,now:string,at:string,r:Reflection,items:Choice[]){
  if(!reasonValid(r)) throw Error("请补充未完成的原因。")
  const original=backlog(book,now).tasks.find(t=>t.id===r.id)
  if(!original||items.length>1) throw Error("原行动已变化，请重新选择。")
  const edit=items[0]
  if(edit){
    if(edit.before?.id!==r.id||edit.row.id!==r.id) throw Error("请选择对应的原行动。")
    const issue=obstacle(book,original,edit.row.day)
    if(issue) throw Error(issue)
  }
  const next=edit?confirmDraft(book,items,now,at):book
  const review=prepare(draft("review",now,{
    type:"事件复盘",template:"retry",title:"计划调整 · "+original.title,fromDay:original.day,
    text:original.day+" · "+original.title+"\n"+r.category+(r.detail.trim()?"："+r.detail.trim():""),
    change:edit?"改到 "+edit.row.day+" "+edit.row.begin+"–"+edit.row.finish+" · "+edit.row.title:"保留原计划",
  }))
  const error=validate(review)
  if(error) throw Error(error)
  return insert(next,review,[],"")
}
