import { useState } from "react"
import { Bell, ChevronLeft, ChevronRight, Plus } from "lucide-react"
import { dateOf, monday, month, pretty, shift } from "./model"
import { daily, overlaps } from "./agenda"
import { lanes, message } from "./today"
import { orderTasks } from "./planner"
import { Task, useApp } from "./ui"
import { CoachBar } from "./coach-ui"

export function Agenda() {
  const { book, now, add, edit, pop } = useApp()
  const [picked, pick] = useState("")
  const [mode, setMode] = useState("日")
  const [layout,layoutTo] = useState("时间轴")
  const day = picked || now
  const { items, done } = daily(book.rows,day)
  const first = month(day,0)
  const start = monday(mode==="月" ? first : day)
  const length = mode==="月" ? Math.ceil((+dateOf(month(first,1)) - +dateOf(start))/604800000)*7 : 7
  const counts = new Map<string,number>()
  const marked = new Set<string>()
  for (const r of book.rows) {
    if (r.kind==="task" && r.day) counts.set(r.day,(counts.get(r.day)||0)+1)
    for (const d of [!r.monthOnly && r.day,r.due,r.nextDate,r.doneOn]) if (d) marked.add(d)
  }
  const move = (n:number) => pick(mode==="月" ? month(first,n) : shift(day,mode==="周" ? 7*n : n))
  const review = book.rows.find(r=>r.kind==="review" && r.type==="日复盘" && r.day===day)
  function reflect() {
    if (review) return edit(review)
    const text = [`计划 ${items.length} 项，完成 ${done} 项`,
      ...items.map(t=>(t.doneOn ? "已完成：" : "未完成：")+t.title)].join("\n")
    add("review",{type:"日复盘",fromDay:day,title:pretty(day,false)+" · 日复盘",text},day)
  }
  return <section className="panel agenda">
    <div className="agenda-head">
      <h2>{day===now ? "今日行动" : "每日行动"}</h2>
      <button className="more" onClick={()=>pop({type:"daily"})}><Bell size={16}/>今日回顾</button>
      <div className="agenda-switch">
        {["日","周","月"].map(m=><button key={m} aria-pressed={mode===m} onClick={()=>setMode(m)}>{m}</button>)}
      </div>
    </div>
    <div className="agenda-nav">
      <button aria-label={"上一"+mode} onClick={()=>move(-1)}><ChevronLeft size={18}/></button>
      <strong>{pretty(day)} · 周{"日一二三四五六"[dateOf(day).getUTCDay()]}</strong>
      <button aria-label={"下一"+mode} onClick={()=>move(1)}><ChevronRight size={18}/></button>
      <button className="more" onClick={()=>pick("")}>今天</button>
    </div>
    {mode!=="日" && <div className="agenda-grid">
      {Array.from("一二三四五六日",d=><small key={d}>{d}</small>)}
      {Array.from({length},(_,i)=>{
        const d = shift(start,i)
        return <button key={d} aria-label={d+"，"+(counts.get(d)||0)+" 项行动"}
          className={mode==="月" && d.slice(0,7)!==day.slice(0,7) ? "outside" : ""}
          aria-pressed={d===day} aria-current={d===now ? "date" : undefined} onClick={()=>pick(d)}>
          {+d.slice(-2)}<small>{counts.get(d) || (marked.has(d) ? "•" : "")}</small>
        </button>
      })}
    </div>}
    <div className="agenda-meter">
      <span role="status">{day===now ? message(book.profile.tone,done,items.length) : "已完成 "+done+" / "+items.length+" 项"}</span>
      <progress value={done} max={items.length || 1} aria-label="当日完成进度"/>
      {items.length>0 && (day!==now || book.profile.tone!=="数据") && <b>{Math.round(done/items.length*100)}%</b>}
    </div>
    <CoachBar day={day} onScheduled={pick}/>
    <div className="layout-picker">
      <div className="agenda-switch">
        {["时间轴","清单","四象限"].map(v=><button key={v} aria-pressed={layout===v} onClick={()=>layoutTo(v)}>{v}</button>)}
      </div>
    </div>
    {layout==="四象限" ? <div className="today-lanes">
      {lanes(items).map(([name,rows])=><section key={name}>
        <h3>{name} · {rows.length}</h3>
        {rows.map(r=><Task key={r.id} r={r}/>)}
      </section>)}
    </div> : layout==="清单" ? items.slice().sort(orderTasks).map(t=><Task key={t.id} r={t}/>)
      : items.map(t=><div key={t.id} className="agenda-row">
      <div>{t.begin || t.slot || "待定"}<small>{t.finish}</small>
        {items.some(x=>overlaps(t,x)) && <small className="warn">冲突</small>}
      </div>
      <Task r={t} timeline/>
    </div>)}
    <div className="actions agenda-actions">
      <button className="primary" onClick={()=>pop({type:"quick",day})}><Plus size={16}/>快记</button>
      <button className="soft" onClick={()=>add("task",{},day)}>新建行动</button>
      <button className="soft" onClick={()=>pop({type:"day",day})}>当日记录</button>
      {day<=now && <button className="soft" onClick={reflect}>{review ? "编辑日复盘" : "写日复盘"}</button>}
    </div>
  </section>
}
