import type { Item } from "./model.ts"

export const quadrants = ["重要且紧急","重要不紧急","紧急不重要","不重要不紧急"]
export const clock = () => new Date().toTimeString().slice(0,5)
export function late(r: Item, today: string, time = clock()) {
  const end = r.due || r.day
  return !!end && !r.doneOn && (end < today || (end === today && (r.deadline || "23:59") < time))
}
export function orderTasks(a: Item,b: Item) {
  const rank = (r: Item) => quadrants.includes(r.quadrant) ? quadrants.indexOf(r.quadrant) : 4
  return rank(a)-rank(b) || (a.day || "9999").localeCompare(b.day || "9999") ||
    (a.begin || "24:00").localeCompare(b.begin || "24:00")
}
export function taskError(r: Item) {
  if ([r.begin,r.finish,r.deadline].some(t=>t && !/^([01]\d|2[0-3]):[0-5]\d$/.test(t))) return "时间格式应为时:分。"
  if ((r.begin || r.finish) && (!r.day || !r.begin || (!r.finish ? r.timeMode!=="point" : r.begin >= r.finish)))
    return "请填写计划日期和完整时段，结束时间须晚于开始时间。"
  if (r.deadline && !r.due) return "请填写截止日期。"
  if (r.due && (r.due < r.day || (r.due === r.day && r.deadline && r.deadline < (r.finish || r.begin))))
    return "截止时间不能早于计划结束时间。"
  return ""
}
export function cents(value: string) {
  if (!/^\d{1,10}(\.\d{1,2})?$/.test(value)) return 0
  const [whole,part=""]=value.split(".")
  return Number(whole)*100+Number(part.padEnd(2,"0"))
}
export function monthly(rows: Item[], month: string) {
  const entries=rows.filter(r=>r.kind==="money" && r.flow && r.day.slice(0,7)===month)
    .sort((a,b)=>b.day.localeCompare(a.day))
  const categories=new Map<string,number>(), motives=new Map<string,number>()
  let income=0, expense=0
  for (const r of entries) {
    const n=cents(r.amount)
    if (r.flow==="收入") income+=n
    if (r.flow!=="支出") continue
    expense+=n
    const label=r.category.trim()
    categories.set(label,(categories.get(label)||0)+n)
    const motive=r.motive||"未判断"
    motives.set(motive,(motives.get(motive)||0)+n)
  }
  return {entries,income,expense,categories,motives}
}
