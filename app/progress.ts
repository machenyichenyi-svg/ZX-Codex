import { late } from "./planner.ts"
import { type Book, type Item, draft, insert, monday, prepare, shift, sortRows } from "./model.ts"

// 只使用真实的完成日。延期、未安排、已完成是不同的概念。
export function weekly(book: Book, now: string) {
  const start = monday(now)
  const prior = shift(start, -7)
  const tasks = book.rows.filter((r) => r.kind === "task")
  const done = tasks.filter((r) => r.doneOn >= start && r.doneOn <= now)
  const previous = tasks.filter((r) => r.doneOn >= prior && r.doneOn < start)
  const overdue = tasks
    .filter((r) => late(r, now))
    .sort((a, b) => a.day.localeCompare(b.day))
  const gains = sortRows(
    book.rows.filter(
      (r) =>
        r.day >= start &&
        r.day <= now &&
        r.kind === "note" &&
        !r.monthOnly &&
        (r.gain || r.type === "思考"),
    ),
  )
  const record = book.rows.find(
    (r) => r.kind === "review" && r.type === "周复盘" && r.fromDay === start,
  )
  const proposed = draft("review", now, {
    type: "周复盘",
    title: start + " 起的周复盘",
    fromDay: start,
    text: done.map((t) => "· " + t.title + (t.gain ? "，" + t.gain : "")).join("\n"),
    gain: gains
      .slice(0, 6)
      .map((r) => r.gain || r.text || r.title)
      .join("\n"),
    change: overdue
      .slice(0, 6)
      .map((t) => "重新安排或取消「" + t.title + "」")
      .join("\n"),
  })
  return { start, done, previous, overdue, record, proposed }
}

// 成果以「项目复盘」保存，沿用既有 schema，无需额外数据库或 AI 服务。
export function achievement(
  book: Book,
  fields: {
    title: string
    action: string
    outcome: string
    proof: string
    question: string
    due: string
  },
  now: string,
) {
  const { title, action, outcome, proof, question, due } = fields
  if (!title.trim() || !action.trim()) throw Error("请填写项目名和你亲自做的事。")
  if (question.trim() && (!due || due < now)) throw Error("请选择今天或以后的跟进日期。")
  const item = prepare(
    draft("review", now, {
      title: title.trim(),
      type: "项目复盘",
      text: action.trim(),
      gain: outcome.trim(),
      evidence: proof.trim(),
      next: question.trim(),
      tags: "项目成果",
      template: "achievement",
    }),
  )
  let result = insert(book, item, [], "")
  if (item.next) {
    const task = prepare(
      draft("task", due, { title: item.next, origin: item.id, tags: "成果跟进" }),
    )
    result = insert(result, task, [], "")
  }
  return { book: result, item }
}
export function resumeFields(r: Item) {
  // 仅将成果中明确准备对外使用的内容放入简历草稿，不导入依据、问题、联系方式。
  return {
    type: "项目经历",
    skill: r.kind === "skill" ? r.id : r.skill || "",
    origin: r.id,
    title: r.title,
    text: [r.text, r.gain].filter(Boolean).join("\n"),
  }
}

// G01 只从已保存任务推导，不向旧档案写入统计字段。
export function goalHistory(rows: Item[], id: string, now: string) {
  const days = Array.from({ length: 7 }, (_, i) => ({ date: shift(now, i - 6), count: 0 }))
  const index = new Map(days.map((d) => [d.date, d]))
  for (const row of rows) {
    if (row.kind !== "task" || !id || row.goal !== id || !row.doneOn) continue
    const d = index.get(row.doneOn)
    if (d) d.count++
  }
  return {
    days,
    today: days[6].count,
    total: days.reduce((n, d) => n + d.count, 0),
    active: days.filter((d) => d.count > 0).length,
  }
}
