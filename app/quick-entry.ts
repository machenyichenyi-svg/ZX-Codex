import { type Book, type Item, draft, prepare, isDay, shift, dateOf, monday, validate } from "./model.ts"
import { distinct, overlaps } from "./agenda.ts"
import { parsePlans, readTime } from "./today.ts"

export type QuickLog={id:string;day:string;text:string;changes:{before?:Item;after:Item}[]}
export type Proposal={row:Item;before?:Item;choices?:Item[];target?:Item;problem?:string;alternative?:boolean}
const slotPattern=/^(凌晨|早上|上午|中午|下午|晚上)/
const changePattern=/改到|改为|改成|换成|推迟到|提前到|移到|调整到|挪到|延到|放到|延期到|调到|挪至|改至/
const unsupported=/取消|删掉|删除|不要再|不用了|改期|延期|推迟|提前|调整为|顺延|改一下|不去了|不去|替换|重新安排|改时间|取消掉/
const clean=(s:string)=>s.trim().replace(/^我(?=今天|明天|后天|早上|上午|下午|晚上)/,"")
  .replace(/^(?:请)?(?:帮我|给我|我想|我要|我打算|我准备|提醒我|记得|然后|接着|再|把|将)\s*/,"").trim()
const mins=(t:string)=>Number(t.slice(0,2))*60+Number(t.slice(3))
const clock=(n:number)=>String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0")
const hours:Record<string,[number,number]>={凌晨:[0,6],早上:[5,12],上午:[5,12],中午:[11,14],下午:[12,18],晚上:[18,24]}
function inSlot(row:Item,slot:string) {
  if(!slot) return true
  if(!row.begin) return !row.slot || row.slot===slot
  const hour=Number(row.begin.slice(0,2))
  return hour>=hours[slot][0] && hour<hours[slot][1]
}

function datePrefix(s:string,base:string,now:string){
  let day=base
  const rest=s.replace(/^(今天|今日|明天|明日|后天|昨天|(?:下|这|本)?周[一二三四五六日天]|\d{4}-\d{2}-\d{2}|\d{1,2}月\d{1,2}[日号])\s*/,(_,label:string)=>{
    if(label.includes("周")){
      const index="一二三四五六日".indexOf(label.slice(-1).replace("天","日"))
      day=shift(monday(now),index+(label.startsWith("下")?7:0))
      if(label.startsWith("周") && day<now) day=shift(day,7)
    } else if(label.includes("月")){
      const [m,d]=label.split(/\D/)
      day=now.slice(0,4)+"-"+m.padStart(2,"0")+"-"+d.padStart(2,"0")
    } else if(label.includes("-")) day=label
    else day=shift(now,({今天:0,今日:0,明天:1,明日:1,后天:2,昨天:-1} as Record<string,number>)[label])
    return ""
  })
  return {day,rest,explicit:s!==rest}
}

function plan(s:string,day:string){
  const slot=s.match(slotPattern)?.[1]||""
  const row=parsePlans(s,day,day)[0] || draft("task",day)
  row.slot=row.begin ? "" : slot
  if(!row.begin) row.title=row.title.replace(slotPattern,"").trim()
  if(row.begin && !row.finish && !/半小时|\d+分钟/.test(row.title)) row.timeMode="point"
  return row
}

export function chooseMatch(p:Proposal,before:Item):Proposal {
  const target=p.target!
  const row:Item={...before,day:target.day,title:target.title||before.title}
  if(before.due && isDay(before.day) && isDay(row.day))
    row.due=shift(before.due,(+dateOf(row.day)-+dateOf(before.day))/86400000)
  if(target.begin){
    row.begin=target.begin
    row.finish=target.finish
    if(!row.finish && before.begin && before.finish){
      const end=mins(row.begin)+mins(before.finish)-mins(before.begin)
      row.finish=end<1440 ? clock(end) : "24:00"
    }
    row.timeMode=target.timeMode||""
    row.slot=""
  } else if(target.slot && (!before.begin || !inSlot(before,target.slot))){
    row.begin=row.finish=""
    row.slot=target.slot
  }
  return {...p,row,before,problem:undefined}
}

function revision(left:string,right:string,base:string,now:string,rows:Item[]):Proposal{
  const source=datePrefix(clean(left),base,now)
  const name=clean(source.rest)
  const start=readTime(name)
  const slot=name.match(slotPattern)?.[1]||""
  const title=(start?.rest??name.replace(slotPattern,"")).replace(/^的/,"").trim()
  const next=datePrefix(right.trim(),source.day,now)
  const target=plan(next.rest,next.day)
  const available=rows.filter(t=>t.kind==="task"&&!t.doneOn&&t.day===source.day&&
    inSlot(t,slot)&&(!start||t.begin===start.time))
  const exact=available.filter(t=>t.title.trim().toLowerCase()===title.toLowerCase())
  const choices=exact.length ? exact : available.filter(t=>title.length>=2 && t.title.toLowerCase().includes(title.toLowerCase()))
  const p={row:target,choices,target}
  if(!title || !right.trim() || !isDay(next.day) || /^(下周|下个月|周末|过几天|以后)/.test(next.rest))
    return {...p,problem:"请写清原行动名称、目标日期或新内容。"}
  if(!choices.length) return {...p,problem:"没有找到 "+source.day+" 未完成的「"+title+"」，请核对原日期和名称。"}
  return choices.length===1 ? chooseMatch(p,choices[0]) : p
}

function dataRow(s:string,day:string) {
  const weight=/^(?:我的|我)?(?:体重|称重)\s*(?:是|为)?\s*(\d+(?:\.\d+)?)\s*(公斤|千克|kg|斤)?$/i.exec(s)
  if(weight) return draft("body",day,{weight:String(Number(weight[1])/(weight[2]==="斤"?2:1)),title:"体重"})
  const sleep=/^(?:昨晚|昨天晚上)?睡(?:了|眠)?\s*(\d+(?:\.\d+)?)\s*小时$/.exec(s)
  if(sleep) return draft("body",day,{sleep:sleep[1],title:"睡眠"})
  const flow=/^([^\d+\-]*?)(收入|赚了?|花了?|支出|消费|支付)?\s*(\d+(?:\.\d{1,2})?)\s*(元|块钱|块|人民币)?$/.exec(s)
  if(flow && (flow[2]||flow[4]) && !/余额|还剩|剩下|预算|计划|预计|转账|退款|还款|负债|工资卡|打算|没花|不花|还没|将要|准备/.test(s)){
    const kind=/^(收入|赚)/.test(flow[2]||"")||(!flow[2]&&/工资|薪水|奖金|收入|到账/.test(flow[1]))?"收入":"支出"
    const category=flow[1].trim()||"其他"
    return draft("money",day,{title:kind+" · "+category,flow:kind,category,amount:flow[3],motive:"未判断"})
  }
}

export function interpret(raw:string,base:string,now:string,rows:Item[]):Proposal[]{
  const text=raw.normalize("NFKC").replace(/(\d),(?=\d{3}(?:\D|$))/g,"$1").replace(/明早/g,"明天早上").replace(/明晚/g,"明天晚上")
    .replace(/今晚/g,"今天晚上").replace(/今早/g,"今天早上")
    .replace(/(今天|明天|后天)(?:的)?(?:行程|计划|安排)(?:是|如下)?[:：]?/g,"$1")
    .replace(/(?:接着|然后|之后再|随后)/g,"，")
    .replace(/(?<=[\u4e00-\u9fffA-Za-z])(?<!今天|明天|后天|改到|改成|改为|调到|推迟到|提前到|移到|挪到|放到|调整到|换成|结束于|到|至)(?=(?:上午|下午|中午|晚上|早上)(?:\d|[一二三四五六七八九十两]))/g,",")
  let day=base
  let period=""
  const result:Proposal[]=[]
  const parts=text.split(/[\n，,；;。！？!]+/).flatMap(line=>changePattern.test(line) ? [line] :
    line.split(/(?<!到|至|[-~]|上午|下午|中午|早上|晚上)\s+(?=今天|明天|后天|上午|下午|晚上|早上|\d{1,2}:\d{2})/))
  for(const part of parts.map(s=>s.trim()).filter(Boolean)){
    if(changePattern.test(part)){
      const [left,right,...more]=part.split(changePattern)
      const p=revision(left,right,day,now,rows)
      if(more.length) p.problem="请分开描述每项修改。"
      result.push(p)
      continue
    }
    if(changePattern.test(text)&&/^(今天|明天)?(下午|上午|晚上)?(突然|临时)?有事$/.test(part)) continue
    const prefix=datePrefix(clean(part),day,now)
    day=prefix.day
    if(prefix.explicit) period=""
    let s=clean(prefix.rest.replace(/^(?:的)?(?:计划|安排|待办|行程)[:：]?\s*/,""))
    if(!s || /^(?:上午|下午|晚上)?休息(日)?$/.test(s)) continue
    period=s.match(slotPattern)?.[1]||period
    if((period==="下午"||period==="晚上") && /^(?:[1-9一二三四五六七八九两]|十[一]?)[点时]/.test(s))
      s=period+s
    const row=(/计划|待办|预算|预计|打算|准备/.test(part) ? undefined : dataRow(s.replace(slotPattern,"").trim(),day)) || plan(s,day)
    const problem=unsupported.test(s) || /^(下周|周末|下个月|每[天周月]|把|将)/.test(s) ||
      (row.kind==="task" && /余额|(?:体重|睡眠)\s*\d|\d\s*(元|块)|收入\d|花了\d|转账/.test(s))
      ? "未确定「"+part+"」的操作，请改写或使用长文识别。" : undefined
    // 同一天出现同名新时段或同一时刻的新安排，只提出替换建议。
    const similar=row.kind==="task" && row.begin ? rows.filter(r=>r.kind==="task"&&!r.doneOn&&r.day===day&&
      (r.begin===row.begin || r.title===row.title)&&
      !(r.title===row.title && r.begin===row.begin && (r.finish||"")===row.finish)) : []
    if(similar.length) result.push({row,problem,target:row,choices:similar,alternative:true})
    else result.push({row,problem})
  }
  return result
}

export function describe(r:Item){
  const time=r.begin ? r.begin+(r.finish?"–"+r.finish:"") : r.slot
  const value=r.kind==="body" ? r.weight ? r.weight+" kg" : r.sleep+" 小时" :
    r.kind==="money" ? r.amount+" 元" : ""
  return [r.day,time,r.title,value,r.due&&"截止 "+r.due+" "+(r.deadline||"")].filter(Boolean).join(" · ")
}

const same=(a:Item|undefined,b:Item)=>!!a&&Object.keys(a).length===Object.keys(b).length&&Object.keys(b).every(k=>a[k]===b[k])
export function issueFor(plan:Proposal[],rows:Item[]){
  if(!plan.length||plan.length>50) return "请一次输入 1 至 50 项，不含休息日。"
  const ids=new Set<string>()
  for(const {before,row,choices,problem} of plan){
    if(problem) return problem
    if(choices&&!before) return "请选择要修改的原行动。"
    if(before){
      if(ids.has(before.id)) return "同一行动只能修改一次。"
      if(before.doneOn || !same(rows.find(r=>r.id===before.id),before)) return "原行动已变化，请重新识别。"
      ids.add(before.id)
    }
    if(!isDay(row.day)||row.due&&!isDay(row.due)) return "请检查日期。"
    const error=validate(row)
    if(error) return error
  }
  const tasks=plan.map(p=>p.row).filter(t=>t.kind==="task")
  if(distinct(rows.filter(r=>!ids.has(r.id)),tasks).length!==tasks.length) return "存在相同计划，请调整或移除重复项。"
  return ""
}

export function collision(plan:Proposal[],rows:Item[]){
  const kept=rows.filter(r=>!plan.some(p=>p.before?.id===r.id))
  return plan.some(({row},i)=>row.kind==="task"&& (kept.some(r=>overlaps(row,r))||
    plan.slice(i+1).some(p=>overlaps({...row,id:"preview:"+i},p.row))))
}

export function writeEntry(book:Book,plan:Proposal[],text:string,day:string){
  const error=issueFor(plan,book.rows)
  if(error) throw Error(error)
  const changes=plan.map(({before,row})=>({before,after:prepare({...row,id:before?.id||""})}))
  const log:QuickLog={id:crypto.randomUUID(),day,text,changes}
  const updates=new Map(changes.filter(c=>c.before).map(c=>[c.after.id,c.after]))
  const fresh=changes.filter(c=>!c.before).map(c=>c.after)
  const next={...book,rows:[...fresh,...book.rows.map(r=>updates.get(r.id)||r)]}
  if(!book.quickHistoryOff) next.quickHistory=[log,...book.quickHistory||[]].slice(0,200)
  return {book:next,log}
}

export function undoEntry(book:Book,log:QuickLog):Book{
  const edits=new Map(log.changes.map(c=>[c.after.id,c]))
  if(log.changes.some(c=>!same(book.rows.find(r=>r.id===c.after.id),c.after)))
    throw Error("记录已变化，不能撤销。")
  const rows=book.rows.flatMap(r=>{
    const c=edits.get(r.id)
    return !c?[r]:c.before?[c.before]:[]
  })
  return {...book,rows,quickHistory:book.quickHistory?.filter(h=>h.id!==log.id)}
}
