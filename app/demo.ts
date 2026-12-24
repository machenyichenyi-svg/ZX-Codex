import { type Book, parseBook, shift, today } from "./model.ts"

// 只在选择「体验示例」后临时创建。退出时丢弃本次试用内容。
export function preview(now = today()): Book {
  const rows: Record<string, string>[] = []
  const add = (
    kind: string,
    title: string,
    text: string,
    n: number,
    extra: Record<string, string> = {},
  ) => {
    const id = "demo" + rows.length
    rows.push({ kind, title, text, day: shift(now, -n), id, ...extra })
    return id
  }
  const goal = add("goal", "完成第一份分析报告", "选择公开数据，回答一个可以验证的问题。", 13, {
    type: "进行中",
    area: "学习",
    due: shift(now, 9),
  })
  add("goal", "每周走两次绿道", "选两条不同的路线，记录体验。", 6, { type: "进行中", area: "身体" })
  const sql = add("skill", "SQL", "能按日期汇总数据，正在练习多表关联。", 4, {
    type: "专业技能",
    level: "学习中",
  })
  add("body", "晨起测量", "", 0, { weight: "68.2", waist: "76", workout: "25" })
  add("body", "训练后记录", "完成了轻松的恢复训练。", 4, { weight: "68.6", workout: "30" })
  add("body", "第一次记录", "", 11, { weight: "69", height: "175", waist: "77", arm: "30" })
  add("money", "余额快照", "虚构示例", 4, { cash: "125", wechat: "208", alipay: "360" })
  const friend = add("person", "小林", "一起练习数据分析。", 2, {
    type: "同学",
    nextDate: shift(now, 3),
  })
  add("resume", "课程项目 · 图书借阅分析", "按月份整理了公开样例中的借阅量。", 8, {
    type: "项目经历",
    role: "数据整理",
  })
  add("review", "上周复盘", "选好了数据集，画了第一版图。", 7, {
    type: "周复盘",
    fromDay: shift(now, -12),
    next: "核对统计口径",
    goal,
  })
  add("task", "核对报表中的重复项", "", 0, { goal, skill: sql })
  add("task", "试走河边的新路线", "", -1)
  add("task", "整理项目汇报提纲", "", -2, { goal })
  add("task", "确定分析问题", "", 3, { goal, doneOn: now })
  add("note", "沿着绿道散步", "找到一条可以安静走路的路线。", 3, { type: "日常" })
  add("note", "两份报表为什么不同", "讨论了两张图的统计范围。下一步先检查时间窗口。", 0, {
    type: "工作",
    goal,
    skill: sql,
    person: friend,
  })
  return parseBook(
    JSON.stringify({
      schema: 1,
      profile: { name: "林知远", nick: "知远", headline: "数据分析学习者" },
      rows,
    }),
  )
}
