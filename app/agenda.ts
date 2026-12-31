import { dateOf, draft, isDay, month, prepare, shift, type Item } from "./model.ts"
import { orderTasks, taskError } from "./planner.ts"

export function daily(rows: Item[], day: string) {
  const items = rows.filter(r => r.kind === "task" && r.day === day)
    .sort((a,b) => (a.begin || "24:00").localeCompare(b.begin || "24:00") || orderTasks(a,b))
  return { items, done: items.filter(r => r.doneOn).length }
}

export function overlaps(a: Item, b: Item) {
  return !!(a.id !== b.id && b.kind === "task" && a.day && a.day === b.day &&
    a.begin && a.finish && b.begin && b.finish && a.begin < b.finish && b.begin < a.finish)
}

export const modes = ["每天","工作日","每周","每月","自定义"]

export function distinct(rows: Item[], candidates: Item[]) {
  const key = (t: Item) => JSON.stringify([t.goal || "", t.day, t.title.trim(), t.begin || "", t.finish || ""])
  const seen = new Set(rows.filter(r=>r.kind==="task").map(key))
  return candidates.filter(t=>{
    const k = key(t)
    if (seen.has(k)) return false
    seen.add(k)
    return true
  })
}

export function series(rows: Item[], task: Item, mode: string, count: number, interval = 1) {
  if (!isDay(task.day) || !modes.includes(mode) || task.doneOn || taskError(task))
    throw Error("请填写有效的计划日期和时间，已完成的行动不能重复。")
  if (!Number.isInteger(count) || count < 2 || count > 100) throw Error("次数须为 2 至 100 的整数。")
  if (mode === "自定义" && (!Number.isInteger(interval) || interval < 1 || interval > 365))
    throw Error("间隔须为 1 至 365 天。")
  let day = task.day
  const candidates: Item[] = []
  for (let i=0; i<count; i++) {
    if (mode === "每月") {
      const first = month(task.day,i)
      const same = first.slice(0,8) + task.day.slice(8)
      day = isDay(same) ? same : shift(month(first,1),-1)
    } else if (mode === "工作日") {
      if (i) day = shift(day,1)
      while ([0,6].includes(dateOf(day).getUTCDay())) day = shift(day,1)
    } else day = shift(task.day,i * (mode === "每周" ? 7 : mode === "自定义" ? interval : 1))
    if (!isDay(day)) throw Error("重复日期超出范围。")
    const offset = (+dateOf(day) - +dateOf(task.day))/86400000
    const due = task.due ? shift(task.due,offset) : ""
    if (due && !isDay(due)) throw Error("截止日期超出范围。")
    candidates.push(prepare({...task,id:"",day,due,stage:i ? "" : task.stage || ""}))
  }
  const items = distinct(rows,candidates)
  return { items, skipped: count-items.length }
}

export function breakdown(rows: Item[], goal: Item, steps: string, start: string, spread: boolean) {
  const names = steps.split("\n").map(s=>s.trim()).filter(Boolean)
  if (names.length && !isDay(start)) throw Error("请选择首项日期。")
  return distinct(rows,names.map((title,i)=>{
    const day = spread ? shift(start,i) : start
    if (!isDay(day)) throw Error("行动日期超出范围。")
    return prepare(draft("task",day,{goal:goal.id,title}))
  }))
}
