import { useState, type FormEvent } from "react"
import { Plus, ClipboardCheck } from "lucide-react"
import { shift, sortRows } from "./model"
import { weekly, achievement } from "./progress"
import { Modal, useApp } from "./ui"

export function Weekly() {
  const { book, now, edit, view } = useApp()
  const x = weekly(book, now)
  return (
    <section className="panel weekly">
      <div className="between">
        <h2>这周进展如何？</h2>
        <button className="soft" onClick={() => (x.record ? view(x.record) : edit(x.proposed))}>
          {x.record ? "查看本周复盘" : "生成周复盘草稿"}
        </button>
      </div>
      <div className="week-stats">
        <div>
          <small>本周已完成</small>
          <b>{x.done.length} 项</b>
        </div>
        <div>
          <small>上周已完成</small>
          <b>{x.previous.length} 项</b>
        </div>
        <div>
          <small>至今已逾期</small>
          <b>{x.overdue.length} 项</b>
        </div>
      </div>
      {x.overdue[0] ? (
        <button className="entry-link" onClick={() => view(x.overdue[0])}>
          <span>最早逾期</span>
          {x.overdue[0].title}　<small>查看或改期</small>
        </button>
      ) : (
        <p>按完成日期统计行动计划。每周从周一开始。</p>
      )}
      {x.record && <p>已保存的复盘保留原文，新增进展请在详情中编辑。</p>}
    </section>
  )
}

export function Achievements() {
  const { book, pop, view } = useApp()
  const list = sortRows(
    book.rows.filter((r) => r.template === "achievement" && r.kind === "review"),
  )
  return (
    <section className="panel achievements">
      <div className="between">
        <h2>
          <ClipboardCheck size={19} />
          实习与项目成果
        </h2>
        <button className="soft" onClick={() => pop({ type: "achievement" })}>
          <Plus size={16} />
          记录成果
        </button>
      </div>
      {list.length === 0 ? (
        <p>记录你亲手做了什么、得到什么结果。还不确定的细节，可以直接安排跟进。</p>
      ) : (
        list.map((r) => {
          const follow = book.rows.find((t) => t.kind === "task" && t.origin === r.id)
          const cv = book.rows.find((t) => t.kind === "resume" && t.origin === r.id)
          return (
            <button className="entry-link achievement-line" onClick={() => view(r)} key={r.id}>
              <b>{r.title}</b>
              <small>
                {follow && !follow.doneOn
                  ? "待跟进 · " + follow.day
                  : !r.gain
                    ? "待补结果"
                    : cv
                      ? "已整理到简历"
                      : "已记录结果"}
              </small>
            </button>
          )
        })
      )}
    </section>
  )
}

export function AchievementEditor() {
  const { now, book, busy, pop, error, save } = useApp()
  const [fields, set] = useState({
    title: "",
    action: "",
    outcome: "",
    proof: "",
    question: "",
    due: shift(now, 7),
  })
  const [err, hint] = useState("")
  function change(key: keyof typeof fields, value: string) {
    set({ ...fields, [key]: value })
    hint("")
  }
  const exit = () => {
    if (
      ![fields.title, fields.action, fields.outcome, fields.proof, fields.question].some(Boolean) ||
      confirm("放弃未保存的成果？")
    )
      pop(null)
  }
  async function send(event: FormEvent) {
    event.preventDefault()
    try {
      const result = achievement(book, fields, now)
      if (await save(result.book, "已保存项目成果")) pop({ type: "detail", id: result.item.id })
    } catch (e) {
      hint((e as Error).message)
    }
  }
  return (
    <Modal title="记录成果" onExit={exit}>
      <form onSubmit={send} autoComplete="off">
        <div className="content stack">
          <label>
            实习或项目名称
            <input
              required
              maxLength={120}
              value={fields.title}
              onChange={(e) => change("title", e.target.value)}
              placeholder="如课程项目 · 数据核对"
            />
          </label>
          <label>
            我亲自做了什么？
            <textarea
              required
              rows={3}
              maxLength={5000}
              value={fields.action}
              onChange={(e) => change("action", e.target.value)}
              placeholder="写下你的操作和判断，区分自己与团队的分工。"
            />
          </label>
          <label>
            已经确认的结果
            <textarea
              rows={2}
              maxLength={5000}
              value={fields.outcome}
              onChange={(e) => change("outcome", e.target.value)}
              placeholder="暂时没有结果可以留空。"
            />
          </label>
          <label>
            核对依据（仅保存在档案）
            <input
              maxLength={600}
              value={fields.proof}
              onChange={(e) => change("proof", e.target.value)}
              placeholder="只记允许保存的线索，不写公司机密。"
            />
          </label>
          <label>
            下一步要核实什么？
            <input
              maxLength={150}
              value={fields.question}
              onChange={(e) => change("question", e.target.value)}
              placeholder="填入后会创建一条关联的行动计划。"
            />
          </label>
          {fields.question.trim() && (
            <label>
              跟进日期
              <input
                type="date"
                min={now}
                max="9998-12-31"
                required
                value={fields.due}
                onChange={(e) => change("due", e.target.value)}
              />
            </label>
          )}
          <p className="hint">保存为项目复盘。在详情中可以更新结果，再选择整理到简历。</p>
        </div>
        <div className="dialog-foot">
          {(err || error) && <p className="error">{err || error}</p>}
          <button type="button" className="outline" disabled={busy} onClick={exit}>
            取消
          </button>
          <button type="submit" className="primary" disabled={busy}>
            保存成果
          </button>
        </div>
      </form>
    </Modal>
  )
}
