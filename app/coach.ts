import { dateOf, draft, isDay, shift, type Book, type Item } from "./model.ts"
import { overlaps } from "./agenda.ts"
import { cents, orderTasks } from "./planner.ts"
import { pins, periodKey, readTime } from "./today.ts"
import { issueFor, collision, writeEntry, type Proposal } from "./quick-entry.ts"

export type Block={title:string;start:string;end:string;days:string}
export type Routine={start:string;end:string;minutes:number;blocks:Block[];budget?:string}
type Revision={day:string;reason:string;routine:Routine}
export type Choice=Proposal & {reason:string}
export const defaults:Routine={start:"08:00",end:"22:00",minutes:45,blocks:[]}
const valid=(s:string)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(s)
const min=(s:string)=>Number(s.slice(0,2))*60+Number(s.slice(3))
const time=(n:number)=>[Math.floor(n/60),n%60].map(x=>String(x).padStart(2,"0")).join(":")
export const localTime=()=>new Date(Date.now()+8*3600000).toISOString().slice(11,16)
const weekday=(day:string)=>String(dateOf(day).getUTCDay()||7)

function checkRoutine(r:Routine) {
  if(!valid(r.start)||!valid(r.end)||r.start>=r.end) throw Error("请检查起床和休息时间，暂不支持跨午夜。")
  if(!Number.isInteger(r.minutes)||r.minutes<5||r.minutes>240) throw Error("每次安排 5 到 240 分钟。")
  if(r.budget&&!cents(r.budget)) throw Error("请填写正数金额，最多两位小数。")
  if(!Array.isArray(r.blocks)||r.blocks.length>10) throw Error("最多设置 10 个固定时段。")
  for(const b of r.blocks) {
    if(!b.title.trim()||b.title.length>32||!valid(b.start)||!valid(b.end)||b.start>=b.end||typeof b.days!=="string"||!/^[1-7]{1,7}$/.test(b.days))
      throw Error("固定安排需要名称、有效时段和至少一个星期选项。")
  }
}

export function patterns(book:Book):Revision[] {
  try {
    const versions:Revision[]=JSON.parse(book.profile.coachRoutine||"[]")
    if(!Array.isArray(versions)) return []
    for(const v of versions){
      if(!isDay(v.day)||typeof v.reason!=="string") return []
      checkRoutine(v.routine)
    }
    return versions
  } catch {return []}
}

export function remember(book:Book,routine:Routine,day:string,reason:string):Book {
  checkRoutine(routine)
  const log=patterns(book)
  if(book.profile.coachRoutine && !log.length) throw Error("习惯记录无法读取，请先检查备份。")
  if(log.length && JSON.stringify(log[0].routine)===JSON.stringify(routine)) return book
  if(log.length && !reason.trim()) throw Error("请填写这次改变的原因。")
  if(!isDay(day)||reason.length>120) throw Error("请检查日期和原因。")
  const entries=[{day,reason:reason.trim()||"首次设置",routine},...log].slice(0,20)
  return {...book,profile:{...book.profile,coachRoutine:JSON.stringify(entries)}}
}

export const current=(book:Book)=>patterns(book)[0]?.routine??defaults
const active=(r:Routine,day:string)=>r.blocks.filter(b=>b.days.includes(weekday(day)))
const tasks=(book:Book,day:string)=>book.rows.filter(t=>t.kind==="task"&&t.day===day)
const duration=(t:Item,r:Routine)=>t.finish&&t.begin ? min(t.finish)-min(t.begin) : r.minutes

// 只按不同计划日计数，不把重复排期当成实际行为。
export function suggestion(book:Book,now:string){
  const from=shift(now,-13)
  const seen=new Map<string,{row:Item;dates:Set<string>}>()
  for(const row of book.rows){
    if(row.kind!=="task"||row.day<from||row.day>now||!valid(row.begin)||!valid(row.finish)||
       row.finish<=row.begin||row.coach==="yes"||row.title.length>32) continue
    const key=JSON.stringify([row.title,row.begin,row.finish])
    const entry=seen.get(key)??{row,dates:new Set<string>()}
    entry.dates.add(row.day)
    seen.set(key,entry)
  }
  const routine=current(book)
  for(const {row,dates} of seen.values()){
    if(dates.size<3||routine.blocks.some(b=>b.title===row.title)||routine.blocks.length>=10) continue
    const days=[...new Set([...dates].map(weekday))].sort().join("")
    return {title:row.title,start:row.begin,end:row.finish,days,count:dates.size}
  }
}

export function overBudget(book:Book,day:string) {
  const budget=current(book).budget
  if(!budget) return false
  return book.rows.reduce((sum,t)=>t.day===day && t.kind==="money" && t.flow==="支出" ? sum+cents(t.amount) : sum,0)>cents(budget)
}

export function boundary(t:Item,r:Routine){
  if(!t.begin) return ""
  if(t.begin<r.start||t.begin>=r.end||(t.finish&&t.finish>r.end)) return "超出作息时间"
  const block=active(r,t.day).find(b=>t.begin<b.end && (t.finish ? b.start<t.finish : b.start<=t.begin)
    && !(t.title===b.title && t.begin===b.start && t.finish===b.end))
  return block ? "与「"+block.title+"」冲突" : ""
}

export function risks(book:Book,day:string){
  const r=current(book)
  const list=tasks(book,day).filter(t=>t.begin&&!t.doneOn).sort(orderTasks)
  const kept:Item[]=[]
  const result:{row:Item;reason:string}[]=[]
  for(const row of list){
    const other=kept.find(t=>overlaps(row,t))
    const reason=boundary(row,r) || (other ? "与「"+other.title+"」重叠" : "")
    if(reason) result.push({row,reason})
    else kept.push(row)
  }
  return result
}

// 按本地自然日内的分钟寻找连续空档。只有开始时刻的行动预留一个默认时段，不回写推测的结束时间。
export function slot(book:Book,row:Item,used:Item[],now:string,at:string,length:number,lower=0,upper=1440){
  const r=current(book)
  let start=Math.max(lower,min(r.start),row.day===now?Math.ceil(min(at)/5)*5:0)
  const end=Math.min(upper,min(r.end),row.day===row.due&&row.deadline?min(row.deadline):1440)
  const spans=active(r,row.day).map(b=>[min(b.start),min(b.end)])
  for(const t of used){
    if(t.day!==row.day||!t.begin) continue
    spans.push([min(t.begin),t.finish?min(t.finish):min(t.begin)+r.minutes])
  }
  for(const [a,b] of spans.sort((x,y)=>x[0]-y[0])){
    if(start+length<=a) break
    if(start<b) start=b
  }
  if(length<=0||start+length>end) return
  return {...row,begin:time(start),finish:time(start+length),slot:""} as Item
}

export function generate(book:Book,day:string,now:string,at:string){
  const items:Choice[]=[], notes:string[]=[]
  if(!isDay(day)||day<now) return {items,notes:["请选择今天或之后的日期。"]}
  const r=current(book), used=tasks(book,day)
  for(const {row,reason} of risks(book,day)){
    if(items.length>=6) break
    const others=used.filter(t=>t.id!==row.id)
    const next=slot(book,row,others,now,at,duration(row,r))
    if(!next){ notes.push("「"+row.title+"」没有合适空档，保留原安排。");continue }
    items.push({before:row,row:next,reason})
    used[used.indexOf(row)]=next
  }
  const pending=new Map<string,Item>()
  for(const t of book.rows){
    if(t.kind!=="task"||!t.goal||t.doneOn||t.day||t.due&&t.due<day) continue
    const other=pending.get(t.goal)
    if(!other||orderTasks(t,other)<0) pending.set(t.goal,t)
  }
  const priority=pins(book.profile.focusIds)
  const rank=(id:string)=>priority.includes(id)?priority.indexOf(id):99
  const goals=book.rows.filter(g=>g.kind==="goal"&&g.type==="进行中"&&(!g.day||g.day<=day)&&(!g.due||g.due>=day))
    .sort((a,b)=>rank(a.id)-rank(b.id)||(a.due||"~").localeCompare(b.due||"~"))
  let added=0
  for(const g of goals){
    if(added>=3) break
    if(used.some(t=>t.goal===g.id)) continue
    const before=pending.get(g.id)
    const step=[3,2,1,0].map(level=>g[periodKey(day,level)]).find(Boolean)
    const row=before ? {...before,day} as Item : draft("task",day,{
      title:step||g.next||"推进："+g.title,goal:g.id,coach:"yes",
    })
    const next=slot(book,row,used,now,at,r.minutes)
    if(!next){
      notes.push("「"+g.title+"」没有连续 "+r.minutes+" 分钟空档。")
      if(row.day===row.due&&row.deadline) continue
      break
    }
    const reason=before ? "已有待排行动" : step ? "阶段目标" : rank(g.id)<99 ? "置顶目标" : "进行中目标"
    items.push({before,row:next,reason:reason+" · "+g.title})
    used.push(next)
    added++
  }
  if(!items.length&&!notes.length) notes.push(!goals.length ? "还没有适用于这天的进行中目标。" : "这天的目标已有安排。")
  if(used.some(t=>!t.begin&&!t.doneOn)) notes.push("还有未定时的行动，请核对是否需要留出时间。")
  return {items,notes}
}

export function negotiate(book:Book,items:Choice[],index:number,request:string,now:string,at:string):Choice {
  const choice=items[index],row=choice.row
  let length=duration(row,current(book)),lower=0,upper=1440
  const words=request.trim().replace(/^(请|帮我|改到|改成|换到|安排在|放到)/,"").trim()
  const start=readTime(words)
  const amount=words.match(/^(\d{1,3})分钟$/)
  if(start && valid(start.time) && /^(以后|之后|开始|后)?$/.test(start.rest)){
    lower=min(start.time)
    if(!start.rest||start.rest==="开始") upper=lower+length
  } else if(amount||words==="半小时"){
    length=amount ? +amount[1] : 30
    if(length<5||length>240) throw Error("可以安排 5 到 240 分钟。")
    lower=min(row.begin)
  } else if(words==="上午"||words==="早上") upper=720
  else if(words==="下午"){lower=720;upper=1080}
  else if(words==="晚上") lower=1080
  else if(/^(再晚一点|晚一点|换个时间|往后挪)$/.test(words)) lower=min(row.finish)
  else if(words==="早一点") upper=min(row.begin)
  else throw Error("可以回复“下午”“晚上七点以后”“早一点”或“改成30分钟”。")
  const used=tasks(book,row.day).filter(t=>!items.some(p=>p.before?.id===t.id))
  const next=slot(book,row,[...used,...items.filter((_,i)=>i!==index).map(p=>p.row)],now,at,length,lower,upper)
  if(!next) throw Error("这个时间没有合适空档，原草案不变。可以缩短时长或换个时段。")
  return {...choice,row:next}
}

export function checkDraft(book:Book,items:Choice[],now:string,at:string){
  if(!items.length) return "暂无要保存的行动。"
  const issue=issueFor(items,book.rows)
  if(issue) return issue
  if(collision(items,book.rows)) return "行动时间重叠，请重新调整。"
  for(const {row,before} of items){
    if(!row.begin||!row.finish||row.day<now||row.day===now&&row.begin<at) return "请选择未过去的完整时段。"
    if(!before && row.goal){
      const goal=book.rows.find(r=>r.kind==="goal"&&r.id===row.goal)
      if(!goal||goal.type!=="进行中"||goal.day>row.day||goal.due&&goal.due<row.day) return "目标已变化，请重新生成。"
      if(tasks(book,row.day).some(t=>t.goal===row.goal)) return "该目标已有当日行动，请重新生成。"
    }
  }
  return ""
}

export function confirmDraft(book:Book,items:Choice[],now:string,at:string){
  const error=checkDraft(book,items,now,at)
  if(error) throw Error(error)
  return writeEntry(book,items,"每日计划 · "+items[0].row.day,now).book
}
