import { dateOf, isDay, shift, type Item } from "./model.ts"
import { overlaps } from "./agenda.ts"
import { message } from "./today.ts"

export type Notice = { at: number; body: string }
export function notices(rows: Item[], today: string, time: string, tone=""): Notice[] {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return []
  const days = new Map<string,{ done:number; pending:number }>()
  for (const r of rows) {
    if (r.kind!=="task" || !r.day || r.day<today || !isDay(r.day)) continue
    const count = days.get(r.day) ?? {done:0,pending:0}
    if (r.doneOn) count.done++
    else count.pending++
    days.set(r.day,count)
  }
  return [...days.keys()].sort().map(day=>{
    const {done,pending} = days.get(day)!
    return {
      at: Date.parse(day+"T"+time+":00+08:00"),
      body: tone && tone!=="温和＋数据" ? message(tone,done,done+pending)+(pending ? " 打开今日回顾，移到明天或重新安排。" : "")
        : pending ? `已完成 ${done} 项，待完成 ${pending} 项。打开今日回顾，移到明天或重新安排。`
        : `今天的 ${done} 项计划全部完成！做得好，给自己留点休息时间吧。`,
    }
  })
}

export function moveTask(rows: Item[], task: Item, day: string) {
  if (task.kind!=="task" || task.doneOn || !isDay(task.day) || !isDay(day) || day<=task.day)
    throw Error("请为未完成计划选择之后的日期。")
  const item: Item = {...task,day}
  if (task.due) {
    item.due = shift(task.due,(+dateOf(day)-+dateOf(task.day))/86400000)
    if (!isDay(item.due)) throw Error("截止日期超出范围。")
  }
  if (rows.some(r=>r.kind==="task" && r.day===day && (r.goal||"")===(task.goal||"") &&
      r.title.trim()===task.title.trim() && (r.begin||"")===(task.begin||"") && (r.finish||"")===(task.finish||"")))
    throw Error("目标日期已有相同计划，请另选日期。")
  return {item,conflict:rows.find(r=>overlaps(item,r))}
}
