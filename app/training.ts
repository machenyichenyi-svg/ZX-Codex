import { type Book, draft, isDay, prepare, shift } from "./model.ts"

// 只生成预览。休息日占一个自然日，但不属于待办。
export function buildWeek(start: string, slots: readonly string[]) {
  if (typeof start !== "string" || !isDay(start)) throw Error("起始日期无效")
  if (!isDay(shift(start, 6))) throw Error("排期超出档案支持的日期范围")
  if (!Array.isArray(slots) || slots.length !== 7) throw Error("请填写连续七天的安排")

  return Array.from(slots, (slot, index) => {
    const title = typeof slot === "string" ? slot.trim() : ""
    if (!title) throw Error(`请填写第${index + 1}天的活动或休息`)
    return { day: shift(start, index), title, rest: title === "休息" }
  })
}

export function planWeek(book: Book, goal: string, start: string, slots: readonly string[]) {
  const days = buildWeek(start, slots).map(day => ({
    ...day,
    duplicate: !day.rest && book.rows.some(r =>
      r.kind === "task" && r.goal === goal && r.day === day.day && r.title.trim() === day.title
    ),
  }))
  const skipped = days.filter(d => d.duplicate).length
  const count = days.filter(d => !d.rest && !d.duplicate).length
  return { days, skipped, count }
}

export async function saveWeek(
  book: Book,
  goal: string,
  plan: ReturnType<typeof planWeek>,
  save: (book: Book, message: string) => Promise<boolean>,
) {
  const tasks = plan.days
    .filter(d => !d.rest && !d.duplicate)
    .map(d => prepare(draft("task", d.day, { goal, title: d.title })))
  if (!tasks.length) return true
  return save({ ...book, rows: [...tasks, ...book.rows] },
    `已添加 ${tasks.length} 项计划，跳过 ${plan.skipped} 项重复`)
}
