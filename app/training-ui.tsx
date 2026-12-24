import { useState } from "react"
import { dateOf, isDay, shift, type Item } from "./model"
import { planWeek, saveWeek } from "./training"
import { Modal, useApp } from "./ui"

export function TrainingWeek({ goal }: { goal: Item }) {
  const { book, now, busy, error, pop, save } = useApp()
  const [start, setStart] = useState(now)
  const [titles, setTitles] = useState<string[]>(Array(7).fill(""))
  const [rests, setRests] = useState<boolean[]>(Array(7).fill(false))
  const [preview, setPreview] = useState(false)
  const [warning, setWarning] = useState("")
  const slots = titles.map((title, i) => rests[i] ? "休息" : title)
  const plan = preview ? planWeek(book, goal.id, start, slots) : null

  function review() {
    try {
      planWeek(book, goal.id, start, slots)
      setWarning("")
      setPreview(true)
    } catch (e) {
      setWarning(e instanceof Error ? e.message : "请检查安排")
    }
  }

  return (
    <Modal title={plan ? "七天预览" : "排一周"}>
      <div className="content training-week">
        <strong>{goal.title}</strong>
        {!plan && (
          <label>起始日期
            <input type="date" value={start} min="1000-01-01" max="9998-12-25"
              onChange={e => setStart(e.target.value)} />
          </label>
        )}
        <small>休息日不生成待办，同一目标下同日同名的任务会跳过。</small>
        {titles.map((title, i) => {
          const day = isDay(start) ? shift(start, i) : ""
          const label = day ? "周" + "日一二三四五六"[dateOf(day).getUTCDay()] : `第${i + 1}天`
          const row = plan?.days[i]
          return (
            <div className="training-row" key={i}>
              <small>{label}<br />{day}</small>
              {row ? (
                <>
                  <span>{row.title}</span>
                  <small>{row.rest ? "不建任务" : row.duplicate ? "重复跳过" : "新增"}</small>
                </>
              ) : (
                <>
                  <input aria-label={label + "训练内容"} placeholder="训练内容"
                    disabled={rests[i]} value={rests[i] ? "休息" : title}
                    onChange={e => setTitles(titles.with(i, e.target.value))} />
                  <button className={rests[i] ? "soft" : "outline"} aria-pressed={rests[i]}
                    aria-label={label + "休息"} onClick={() => setRests(rests.with(i, !rests[i]))}>
                    休息
                  </button>
                </>
              )}
            </div>
          )
        })}
        {plan && <strong>新增 {plan.count} 项 · 重复跳过 {plan.skipped} 项 · 休息 {7 - plan.count - plan.skipped} 天</strong>}
      </div>
      <div className="dialog-foot">
        {(warning || error) && <div className="error" role="alert">{warning || error}</div>}
        <button className="more" disabled={busy} onClick={() => pop(null)}>取消</button>
        {plan ? (
          <>
            <button className="outline" disabled={busy} onClick={() => setPreview(false)}>返回修改</button>
            <button className="primary" disabled={busy} onClick={async () => {
              if (await saveWeek(book, goal.id, plan, save)) pop(null)
            }}>
              {busy ? "保存中…" : plan.count ? "确认生成" : "关闭"}
            </button>
          </>
        ) : <button className="primary" onClick={review}>预览计划</button>}
      </div>
    </Modal>
  )
}
