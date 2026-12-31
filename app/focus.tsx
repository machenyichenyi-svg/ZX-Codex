import { useState } from "react"
import { ChartNoAxesCombined, ChevronDown, Pin, Plus, SlidersHorizontal, Target } from "lucide-react"
import { type Item } from "./model"
import { featured, groups, pins, tones, periodKey } from "./today"
import { Modal, Task, useApp } from "./ui"
import { Pulse } from "./assistant-ui"

const count=(tasks:Item[])=>tasks.filter(t=>t.doneOn).length

function Milestone({goal,field,level}:{goal:Item;field:string;level:number}) {
  const {book,save,busy,error}=useApp()
  const [editing,edit]=useState(false)
  const [text,set]=useState("")
  const label=["年度","季度","月度","本周"][level]+"目标"
  if(!editing) return <button className="more" onClick={()=>{set(goal[field]||"");edit(true)}}>
    {goal[field] ? "修改" : "设置"}{label}
  </button>
  return <form className="milestone" onSubmit={async e=>{
    e.preventDefault()
    const updated={...goal}
    if(text.trim()) updated[field]=text.trim()
    else delete updated[field]
    const rows=book.rows.map(row=>row.id===goal.id ? updated : row)
    if(await save({...book,rows},"已更新阶段目标")) edit(false)
  }}>
    <input autoFocus aria-label={label} placeholder={label} value={text} maxLength={100} onChange={e=>set(e.target.value)}/>
    <button type="button" className="more" disabled={busy} onClick={()=>edit(false)}>取消</button>
    <button className="soft" disabled={busy}>保存</button>
    {error && <small role="alert">{error}</small>}
  </form>
}

function Branch({goal,tasks,level=0}:{goal:Item;tasks:Item[];level?:number}) {
  return <div className="goal-branch">
    {groups(tasks,level).map(([label,rows])=>{
      const field=periodKey(rows[0].day,level)
      return <details key={field||label}>
      <summary><small>{count(rows)} / {rows.length}</small>{label}{goal[field] && " · "+goal[field]}</summary>
      {field && <Milestone goal={goal} field={field} level={level}/>}
      {level===3 || label==="未排期" ? rows.map(r=><Task key={r.id} r={r}/>)
        : <Branch goal={goal} tasks={rows} level={level+1}/>}
    </details>})}
  </div>
}

function Preferences({goals}:{goals:Item[]}) {
  const {book,busy,save,pop,error}=useApp()
  const [ids,set]=useState(()=>pins(book.profile.focusIds).filter(id=>goals.some(g=>g.id===id)).slice(0,3))
  const [tone,choose]=useState(book.profile.tone||tones[0])
  async function submit() {
    const profile={...book.profile,focusIds:JSON.stringify(ids),tone}
    if(await save({...book,profile},"已更新首页")) pop(null)
  }
  return <Modal title="首页偏好">
    <div className="focus-prefs stack">
      <label>反馈风格<select value={tone} onChange={e=>choose(e.target.value)}>
        {tones.map(t=><option key={t}>{t}</option>)}
      </select></label>
      <div>
        <h3>置顶目标 · {ids.length} / 3</h3>
        <small>按选择顺序排列，未置顶时显示进行中的目标。</small>
        {goals.map(g=>{
          const index=ids.indexOf(g.id)
          return <label key={g.id} className="rowcheck">
            <input type="checkbox" checked={index>=0} disabled={index<0 && ids.length>=3}
              onChange={()=>set(index<0 ? [...ids,g.id] : ids.filter(id=>id!==g.id))}/>
            {g.title}<small>{index>=0 ? "第 "+(index+1)+" 位" : g.type}</small>
          </label>
        })}
      </div>
      {error && <p role="alert">{error}</p>}
    </div>
    <div className="dialog-foot"><button className="soft" disabled={busy} onClick={()=>pop(null)}>取消</button>
      <button className="primary" disabled={busy} onClick={submit}>保存偏好</button></div>
  </Modal>
}

export function FocusSettings() {
  const {book}=useApp()
  return <Preferences goals={book.rows.filter(r=>r.kind==="goal")}/>
}

export function Focus({goals,tasks}:{goals:Item[];tasks:Item[]}) {
  const {book,pop,go,add,view}=useApp()
  const [opened,open]=useState("")
  const selected=featured(goals,book.profile.focusIds)
  const active=selected.find(g=>g.id===opened)
  const linked=tasks.filter(t=>t.goal===active?.id)
  return <section className="panel focus-panel">
    <div className="section-h"><h2>目标进度</h2>
      <div className="actions">
        <button className="more" onClick={()=>pop({type:"focus"})}><SlidersHorizontal size={15}/>首页偏好</button>
        <button className="more" onClick={()=>go("goal")}>全部目标</button>
      </div>
    </div>
    <div className="focus-grid">
      {selected.map(g=>{
        const parts=tasks.filter(t=>t.goal===g.id)
        const done=count(parts)
        const pct=parts.length ? Math.round(100*done/parts.length) : null
        return <button className="focus-card" key={g.id} aria-expanded={active===g}
          onClick={()=>open(active===g ? "" : g.id)}>
          <span>{pins(book.profile.focusIds).includes(g.id) ? <Pin size={15}/> : <Target size={16}/>}
            <b>{g.title}</b><strong>{pct===null ? "—" : pct+"%"}</strong></span>
          <progress aria-label={g.title+"行动进度"} max={parts.length||1} value={done}/>
          <small>{g.type} · {parts.length ? "行动 "+done+" / "+parts.length : "尚无关联行动"}<ChevronDown size={15}/></small>
        </button>
      })}
      {!selected.length && <button className="soft" onClick={()=>add("goal")}><Plus size={16}/>新建目标</button>}
    </div>
    {active && <div className="focus-detail">
      <div className="between"><button className="more" onClick={()=>view(active)}>目标详情</button>
        <button className="more" onClick={()=>add("task",{goal:active.id})}><Plus size={15}/>添加关联行动</button></div>
      {!!linked.length && <Branch key={active.id} goal={active} tasks={linked}/>}
    </div>}
    <div className="between"><button className="more growth-link" onClick={()=>pop({type:"growth"})}>
      <ChartNoAxesCombined size={16}/>成长回顾
    </button><Pulse/></div>
  </section>
}
