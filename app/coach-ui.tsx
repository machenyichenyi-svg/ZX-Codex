import { useMemo, useState } from "react"
import { ArrowRight, CalendarClock, ChevronRight, Clock3, MessageCircle, Plus, X } from "lucide-react"
import { dateOf, isDay, shift, type Item } from "./model"
import { describe } from "./quick-entry"
import { Modal, useApp } from "./ui"
import { backlog, causes, reasonValid, reflectOn, retryPlan, type Reflection } from "./reflection"
import { boundary, checkDraft, confirmDraft, current, generate, localTime, negotiate,
  overBudget, patterns, remember, risks, suggestion, type Choice, type Routine } from "./coach"

const weekdays="一二三四五六日"
const repeatLabel=(days:string)=>days==="1234567"?"每天":days==="12345"?"工作日":"周"+[...days].map(d=>weekdays[+d-1]).join("、")

export function CoachBar({day,onScheduled}:{day:string;onScheduled:(day:string)=>void}){
  const {book,now,pop,hide}=useApp()
  const [ignored,ignore]=useState("")
  const at=localTime()
  const history=useMemo(()=>backlog(book,now),[book,now])
  const ask=day===now&&history.prompt
  const conflict=useMemo(()=>day>=now ? risks(book,day)[0] : undefined,[book,day,now])
  const habit=useMemo(()=>day===now ? suggestion(book,now) : undefined,[book,day,now])
  const budget=!hide && day===now && overBudget(book,day)
  const proposal=useMemo(()=>generate(book,day,now,at).items[0],[book,day,now,at])
  const interval=proposal ? proposal.row.begin+"–"+proposal.row.finish : ""
  const promptId=day+":"+(ask?"retry":conflict?.row.id??habit?.title??(budget?"budget":proposal?.row.goal))
  const prompt=ask ? "过去 "+history.days+" 天每天都有行动没做完。是什么影响了安排？" :
    conflict ? "「"+conflict.row.title+"」"+conflict.reason+
      (proposal?.before?.id===conflict.row.id ? "，改到 "+interval+" 吗？" : "，没有合适空档。") :
    habit ? "近 14 天有 "+habit.count+" 天安排了「"+habit.title+"」，要记为固定习惯吗？" :
    budget ? "今天的支出已超过日常参考值。今天是例外，还是需要调整习惯？" :
    proposal ? interval+" 有空，要安排「"+proposal.row.title+"」吗？" : ""
  const open=()=>pop({type:"coach",day,onScheduled})
  const retry=()=>pop({type:"retry",onScheduled})
  const habits=()=>pop({type:"habits",day})
  return <div className="coach-bar">
    <div className="between">
      <button className="more" onClick={open}><CalendarClock size={17}/>智能排程</button>
      <button className="more" onClick={habits}><Clock3 size={15}/>生活习惯</button>
    </div>
    {prompt && ignored!==promptId && <div className="coach-tip">
      <div>{prompt}</div>
      <div className="actions">
        <button className="more" onClick={ask?retry:conflict?open:habit||budget?habits:open}>
          {ask?"聊聊原因":conflict?"讨论调整":habit?"查看习惯":budget?"调整参考值":"查看草案"}<ChevronRight size={15}/>
        </button>
        <button className="more" onClick={()=>ignore(promptId)}>{!ask&&!conflict&&!habit&&budget?"今天例外":"暂不调整"}</button>
      </div>
    </div>}
  </div>
}

function Summary({routine:r}:{routine:Routine}) {
  return <div className="habit-summary">
    <span>{r.start} 起床 · {r.end} 休息 · 每项 {r.minutes} 分钟</span>
    {r.blocks.map((b,i)=><span key={i}>{b.title} · {repeatLabel(b.days)} {b.start}–{b.end}</span>)}
    {r.budget && <span>每日支出参考 ¥{r.budget}</span>}
  </div>
}

export function Habits(){
  const {book,save,pop,now,error,busy,hide}=useApp()
  const log=patterns(book)
  const [r,set]=useState(()=>current(book))
  const [reason,explain]=useState("")
  const [warning,warn]=useState("")
  const candidate=suggestion(book,now)
  const dirty=JSON.stringify(r)!==JSON.stringify(current(book))
  const close=()=>{if(!dirty||confirm("放弃未保存的习惯设置？")) pop(null)}
  function change(i:number,patch:Partial<Routine["blocks"][number]>){
    set({...r,blocks:r.blocks.map((b,j)=>i===j?{...b,...patch}:b)})
  }
  async function submit(){
    try{
      const next=remember(book,r,now,reason)
      if(await save(next,"已记住生活习惯")) pop(null)
    }catch(e){warn((e as Error).message)}
  }
  return <Modal title="生活习惯" onExit={close}>
    <div className="quick-chat coach-body stack">
      <div className="quick-pair">
        <label>起床时间<input type="time" value={r.start} onChange={e=>set({...r,start:e.target.value})}/></label>
        <label>休息时间<input type="time" value={r.end} onChange={e=>set({...r,end:e.target.value})}/></label>
        <label>默认时长（分钟）<input type="number" min="5" max="240" value={r.minutes||""} onChange={e=>set({...r,minutes:+e.target.value})}/></label>
        <label>日支出参考（元）<input type={hide?"password":"text"} inputMode="decimal" placeholder="可选" value={r.budget||""} onChange={e=>set({...r,budget:e.target.value})}/></label>
      </div>
      <div className="between"><h3>固定安排</h3>
        <button className="more" disabled={r.blocks.length>=10} onClick={()=>set({...r,blocks:[...r.blocks,{title:"",start:"09:00",end:"10:00",days:"12345"}]})}><Plus size={16}/>添加时段</button>
      </div>
      <small>排程会避开这些时间，不会额外生成待办。</small>
      {candidate && r.blocks.length<10 && !r.blocks.some(b=>b.title===candidate.title) &&
        <div className="reply">过去 14 天有 {candidate.count} 天安排了「{candidate.title}」{candidate.start}–{candidate.end}。
          <button className="more" onClick={()=>set({...r,blocks:[...r.blocks,{title:candidate.title,start:candidate.start,end:candidate.end,days:candidate.days}]})}>加入固定安排</button>
        </div>}
      {r.blocks.map((b,i)=><div className="quick-item" key={i}>
        <div className="coach-line"><input aria-label={"固定安排 "+(i+1)} value={b.title} placeholder="课程、健身、午休…" maxLength={32} onChange={e=>change(i,{title:e.target.value})}/>
          <button className="ghost" aria-label={"移除固定安排 "+(i+1)} onClick={()=>set({...r,blocks:r.blocks.filter((_,j)=>i!==j)})}><X size={16}/></button>
        </div>
        <div className="quick-pair">
          <label>开始<input type="time" value={b.start} onChange={e=>change(i,{start:e.target.value})}/></label>
          <label>结束<input type="time" value={b.end} onChange={e=>change(i,{end:e.target.value})}/></label>
        </div>
        <div className="coach-days">{[...weekdays].map((d,j)=>{
          const n=String(j+1),on=b.days.includes(n)
          return <button key={d} aria-label={"周"+d} aria-pressed={on} onClick={()=>change(i,{days:on?b.days.replace(n,""):[...b.days,n].sort().join("")})}>{d}</button>
        })}</div>
      </div>)}
      {log.length>0 && dirty && <label>为什么改变习惯？<input maxLength={120} value={reason} onChange={e=>explain(e.target.value)} placeholder="例如：新学期调整了课表"/></label>}
      {log.length>0 && <details><summary>习惯变化 · {log.length} 次</summary>
        {log.map(({day,reason,routine},i)=><div className="coach-history" key={i}>
          <strong>{day} · {reason}</strong>
          <Summary routine={hide?{...routine,budget:""}:routine}/>
        </div>)}
      </details>}
      <small>保存最近 20 次设置。开启完整同步时，习惯和原因随个人资料加密同步。</small>
    </div>
    <div className="dialog-foot quick-foot">
      {(error||warning)&&<small className="error" role="alert">{error||warning}</small>}
      <button className="soft" disabled={busy} onClick={close}>取消</button>
      <button className="primary" disabled={busy||!!log.length&&!dirty} onClick={submit}>保存习惯</button>
    </div>
  </Modal>
}

export function Retry({onScheduled}:{onScheduled?:(day:string)=>void}){
  const {book,now,pop,save,error,busy}=useApp()
  const {tasks}=backlog(book,now)
  const [input,set]=useState<Reflection>({id:tasks[0]?.id||"",category:"",detail:""})
  const [preview,show]=useState(false)
  const allowed=reasonValid(input)&&tasks.some(t=>t.id===input.id)
  const [warning,warn]=useState("")
  async function record(){
    try{
      if(await save(reflectOn(book,now,localTime(),input,[]),"原因已存入事件复盘")) pop(null)
    }catch(e){warn((e as Error).message)}
  }
  if(preview) return <Coach initial={shift(now,1)} onScheduled={onScheduled} reflection={input} back={()=>show(false)}/>
  return <Modal title="聊聊原因">
    <div className="quick-chat stack">
      <label>近 14 天未完成的行动<select value={input.id} onChange={e=>set({...input,id:e.target.value})}>
        {tasks.map(t=><option key={t.id} value={t.id}>{t.day} {t.begin} · {t.title}</option>)}
      </select></label>
      <div className="reply">这次主要是什么影响了安排？</div>
      <div className="actions">{causes.map(category=><button key={category} aria-pressed={input.category===category}
        className={input.category===category?"primary":"soft"} onClick={()=>set({...input,category})}>{category}</button>)}</div>
      <label>补充原因{input.category==="其他"?"":"（可选）"}<input maxLength={160} value={input.detail}
        onChange={e=>set({...input,detail:e.target.value})}/></label>
      <small>只记录或确认改期后，原因会保存在事件复盘中。</small>
    </div>
    <div className="dialog-foot quick-foot">
      {(error||warning)&&<small role="alert" className="error">{error||warning}</small>}
      <button className="soft" disabled={!allowed||busy} onClick={record}>只记录原因</button>
      <button className="primary" disabled={!allowed||busy} onClick={()=>show(true)}>看看建议</button>
    </div>
  </Modal>
}

export function Coach({initial,onScheduled,reflection,back}:{initial:string;onScheduled?:(day:string)=>void;reflection?:Reflection;back?:()=>void}){
  const {book,now,busy,save,pop,error,add}=useApp()
  const [day,pick]=useState(initial<now?now:initial)
  const plan=(d:string)=>reflection?retryPlan(book,now,d,localTime(),reflection):generate(book,d,now,localTime())
  const [draft,set]=useState(()=>plan(day))
  const [warning,warn]=useState("")
  const [dirty,touch]=useState(false)
  const [chat,select]=useState(-1)
  const [request,say]=useState("")
  const [turns,reply]=useState<{user:string;assistant:string}[]>([])
  const {items,notes}=draft
  const r=current(book)
  const issue=items.length?checkDraft(book,items,now,localTime()):""
  const approved=()=>!dirty||confirm("放弃本次草案调整？")
  const close=()=>{if(approved()) pop(null)}
  function discuss(i:number){select(i);say("");reply([])}
  function refresh(d:string){
    if(!isDay(d)||d<now||!approved()) return
    pick(d);set(plan(d));touch(false);discuss(-1);warn("")
  }
  function adjust(next:Choice[]){
    set({...draft,items:next});touch(true);warn("")
  }
  function change(i:number,values:Partial<Item>){
    adjust(items.map((p,j)=>j===i?{...p,row:{...p.row,...values} as Item}:p))
  }
  function respond(words:string){
    if(!words.trim()) return
    let answer=""
    try{
      const next=negotiate(book,items,chat,words,now,localTime())
      adjust(items.map((p,j)=>j===chat?next:p))
      answer="改为 "+next.row.begin+"–"+next.row.finish+"，这样合适吗？"
    }catch(e){answer=(e as Error).message}
    reply([...turns,{user:words,assistant:answer}].slice(-3))
    say("")
  }
  async function submit(){
    try{
      if(items.some(p=>boundary(p.row,r))&&!confirm("手动调整的时段与作息冲突，仍按草案保存？")) return
      const next=reflection?reflectOn(book,now,localTime(),reflection,items):confirmDraft(book,items,now,localTime())
      if(await save(next,reflection?"已改期并记录原因":"已保存 "+items.length+" 项安排")){
        onScheduled?.(day===now?"":day)
        pop(null)
      }
    }catch(e){warn((e as Error).message)}
  }
  const tomorrow=shift(now,1)
  return <Modal title={reflection?"调整建议":"智能排程"} onExit={close}>
    <div className="quick-chat stack coach-body">
      {reflection && <div className="between"><small>{reflection.category} · 确认后将记录原因</small>
        <button className="more" onClick={()=>{if(approved()) back?.()}}>返回修改原因</button></div>}
      <div className="actions">
        {[now,tomorrow].map((d,i)=><button key={d} className={d===day?"primary":"soft"} onClick={()=>refresh(d)}>{i?"明天":"今天"}</button>)}
        <input type="date" min={now} max="9998-12-31" aria-label="排程日期" value={day} onChange={e=>refresh(e.target.value)}/>
      </div>
      <small>草案 · {day}　{r.start}–{r.end} · 默认 {r.minutes} 分钟</small>
      {r.blocks.filter(b=>b.days.includes(String(dateOf(day).getUTCDay()||7))).map((b,i)=>
        <small key={i}>已留出 {b.start}–{b.end} · {b.title}</small>)}
      {notes.map((note,i)=><div className="reply" key={i}>{note}</div>)}
      {!items.length && dirty && <small>已移除所有建议，原计划未变。</small>}
      {!items.length && <div className="actions">
        <button className="soft" onClick={()=>refresh(day)}>重新生成</button>
        {!reflection&&<button className="more" onClick={()=>add("goal")}>新建目标</button>}
      </div>}
      {items.map(({row,before,reason},i)=><div className="quick-item" key={i}>
        <div className="coach-line"><small>{reason}</small>
          <button className="ghost" aria-label={"移除建议 "+(i+1)} onClick={()=>{adjust(items.filter((_,j)=>j!==i));discuss(-1)}}><X size={16}/></button>
        </div>
        {before && <small>原来 · {describe(before)}</small>}
        <input aria-label={"行动名称 "+(i+1)} maxLength={160} value={row.title} onChange={e=>change(i,{title:e.target.value})}/>
        <div className="quick-pair">
          <label>开始<input type="time" value={row.begin} onChange={e=>change(i,{begin:e.target.value})}/></label>
          <label>结束<input type="time" value={row.finish} onChange={e=>change(i,{finish:e.target.value})}/></label>
        </div>
        {boundary(row,r)&&<small className="warn">{boundary(row,r)}</small>}
        <button className="more" aria-expanded={chat===i} onClick={()=>discuss(chat===i?-1:i)}><MessageCircle size={15}/>{chat===i?"收起":"换个时间或时长"}</button>
        {chat===i && <div className="stack coach-chat">
          <div aria-live="polite" className="stack">
            {!turns.length && <div className="reply">想什么时候做？也可以告诉我需要多久。</div>}
            {turns.map((t,j)=><div className="stack" key={j}><div className="sent">{t.user}</div><div className="reply">{t.assistant}</div></div>)}
          </div>
          <div className="actions">{["早一点","再晚一点","改成30分钟"].map(t=><button key={t} className="soft" onClick={()=>respond(t)}>{t}</button>)}</div>
          <form className="coach-line" onSubmit={e=>{e.preventDefault();respond(request)}}>
            <input placeholder="例如：晚上七点以后" aria-label="回复排程建议" value={request} maxLength={80} onChange={e=>say(e.target.value)}/>
            <button className="primary" aria-label="发送回复" disabled={!request.trim()}><ArrowRight size={18}/></button>
          </form>
        </div>}
      </div>)}
    </div>
    <div className="dialog-foot quick-foot">
      {(error||warning||issue)&&<small role="alert" className="error">{error||warning||issue}</small>}
      <button className="soft" disabled={busy} onClick={close}>保持原样</button>
      <button className="primary" disabled={busy||!items.length||!!issue} onClick={submit}>确认安排 {items.length} 项</button>
    </div>
  </Modal>
}
