import { draft, isDay, monday, shift, validate, type Item } from "./model.ts"
import { distinct } from "./agenda.ts"
import { quadrants } from "./planner.ts"

export function pins(value=""): string[] {
  try {
    const ids=JSON.parse(value)
    return Array.isArray(ids) ? [...new Set<string>(ids.filter(id=>typeof id==="string"))] : []
  } catch { return [] }
}

export function featured(goals:Item[],value:string) {
  const selected=pins(value).flatMap(id=>goals.filter(g=>g.id===id))
  return (selected.length ? selected : goals.filter(g=>g.type==="进行中")).slice(0,3)
}

export function groups(items:Item[],depth:number) {
  const buckets=new Map<string,Item[]>()
  for (const row of items.slice().sort((a,b)=> (a.day||"~").localeCompare(b.day||"~"))) {
    const m=Number(row.day.slice(5,7))
    const key=!isDay(row.day) ? "未排期" : depth===0 ? row.day.slice(0,4)+"年"
      : depth===1 ? "第 "+Math.ceil(m/3)+" 季度" : depth===2 ? m+"月" : monday(row.day).slice(5)+" 起"
    if (!buckets.has(key)) buckets.set(key,[])
    buckets.get(key)!.push(row)
  }
  return [...buckets]
}

export function periodKey(day:string,level:number) {
  if(!isDay(day)) return ""
  const m=day.slice(5,7)
  const parts=["focusY"+day.slice(0,4),"Q"+Math.ceil(Number(m)/3),"M"+m,"W"+monday(day).replaceAll("-","")]
  return parts.slice(0,level+1).join("")
}

export function lanes(items:Item[]): [string,Item[]][] {
  const result:[string,Item[]][]=quadrants.map(q=>[q,items.filter(t=>t.quadrant===q)])
  const other=items.filter(t=>!quadrants.includes(t.quadrant))
  if(other.length) result.push(["未分类",other])
  return result
}

export const tones=["温和＋数据","温和","数据","教练"]
export function message(tone:string,done:number,total:number) {
  if(!total) return "还没有安排"
  const stat="已完成 "+done+" / "+total+" 项"
  const all=done===total
  if(tone==="数据") return stat+" · "+Math.round(done/total*100)+"%"
  if(tone==="教练") return all ? "全部完成，回顾今天的成果。" : "还剩 "+(total-done)+" 项，先做最重要的一件。"
  const gentle=all ? "全部完成，安心休息吧。" : done ? "稳步前进，继续加油。" : "从一件小事开始吧。"
  return tone==="温和" ? gentle : stat+" · "+gentle
}

const numeral=(s:string)=>{
  if(/^\d+$/.test(s)) return +s
  const digit=(v:string)=>"零一二三四五六七八九".indexOf(v.replace("两","二"))
  if(!s.includes("十")) return Number([...s].map(digit).join(""))
  const [a,b]=s.split("十")
  return (a ? digit(a) : 1)*10+(b ? digit(b) : 0)
}

const clock=/^(凌晨|早上|上午|中午|下午|晚上)?\s*(\d{1,2}|[零一二两三四五六七八九十]{1,3})(?:[:：](\d{1,2})|[点时](半|(?:\d{1,2}|[零一二三四五六七八九十]{1,3})分)?)/

export function readTime(text:string,period="") {
  const m=clock.exec(text)
  if(!m) return
  period=m[1]||period
  let hour=numeral(m[2])
  if((period==="下午"||period==="晚上"||period==="中午"&&hour<5)&&hour<12) hour+=12
  if((period==="凌晨"||period==="上午")&&hour===12) hour=0
  const minute=m[4]==="半" ? 30 : numeral(m[3]||m[4]?.slice(0,-1)||"0")
  const time=[hour,minute].map(n=>String(n).padStart(2,"0")).join(":")
  return {time,period,rest:text.slice(m[0].length).trim()}
}

// 仅识别明确日期和时间。单独的开始时刻留给用户补全，绝不推断时长。
export function parsePlans(text:string,base:string,now:string) {
  let day=base
  return text.split(/[\n，,；;。]+/).map(s=>s.trim()).filter(Boolean).map(part=>{
    let title=part.replace(/^(今天|明天|后天|\d{4}-\d{2}-\d{2})\s*/,(_,date:string)=>{
      const offset=["今天","明天","后天"].indexOf(date)
      day=offset<0 ? date : shift(now,offset)
      return ""
    })
    const start=readTime(title)
    const end=start && /^(?:到|至|[-—~～])/.test(start.rest)
      ? readTime(start.rest.slice(1).trim(),start.period) : undefined
    title=end?.rest ?? start?.rest ?? title
    let finish=end?.time||""
    if(start && !end) {
      const duration=title.match(/半小时|(\d{1,3})分钟/)
      if(duration) {
        const [hour,min]=start.time.split(":").map(Number)
        const total=hour*60+min+(duration[1] ? +duration[1] : 30)
        if(total<1440) finish=String(Math.floor(total/60)).padStart(2,"0")+":"+String(total%60).padStart(2,"0")
      }
    }
    return draft("task",day,{title,begin:start?.time||"",finish})
  }).filter(r=>!/^休息(日)?$/.test(r.title))
}

export function checkBatch(rows:Item[],existing:Item[]) {
  if(!rows.length) return "请先输入行动"
  for(const [i,row] of rows.entries()) {
    const error=!isDay(row.day) ? "日期无效" : validate(row)
    if(error) return "第 "+(i+1)+" 项："+error
  }
  if(distinct(existing,rows).length!==rows.length) return "存在重复行动，请删除重复项或调整时间。"
  return ""
}
