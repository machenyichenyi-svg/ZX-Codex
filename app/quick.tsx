import { useEffect, useRef, useState } from "react"
import { Mic, Plus, Send, X } from "lucide-react"
import { type Item, isDay, shift } from "./model"
import { History, RotateCcw } from "lucide-react"
import { quadrants } from "./planner"
import { interpret, collision, issueFor, chooseMatch, writeEntry, undoEntry, describe, type Proposal, type QuickLog } from "./quick-entry"
import { Modal, useApp } from "./ui"

export function QuickButton() {
  const {pop}=useApp()
  const timer=useRef<number|undefined>(undefined)
  const held=useRef(false)
  function cancel(){ window.clearTimeout(timer.current) }
  useEffect(()=>cancel,[])
  return <button className="quick-trigger" aria-label="快记，长按语音输入"
    onPointerDown={e=>{
      if(e.button!==0 || !e.isPrimary) return
      held.current=false
      cancel()
      timer.current=window.setTimeout(()=>{ held.current=true; pop({type:"voice"}) },500)
    }}
    onPointerLeave={cancel} onPointerCancel={cancel} onPointerUp={cancel}
    onContextMenu={e=>e.preventDefault()}
    onClick={e=>{ if(!held.current || e.detail===0) pop({type:"quick"}) }}>
    <Plus/>快记
  </button>
}

interface Speech {
  lang:string
  processLocally:boolean
  start():void
  stop():void
  abort():void
  onresult:(event:{results:ArrayLike<ArrayLike<{transcript:string}>>})=>void
  onerror:()=>void
  onend:()=>void
}

export function Quick({day,voice,token,initial=""}:{day?:string;voice:boolean;token?:string;initial?:string}) {
  const {book,pop,now,busy,error,save}=useApp()
  const [base,date]=useState(day||now)
  const [text,set]=useState(initial)
  const [plan,preview]=useState<Proposal[]|null>(null)
  const [receipt,finish]=useState<QuickLog|null>(null)
  const [history,browse]=useState(false)
  const [thinking,think]=useState(false)
  const [aiText,assist]=useState("")
  const canAssist=!!token && !!document.querySelector('meta[name="zx-quick-ai"]') && window.isSecureContext
  const entries=book.quickHistory||[]
  const [listening,listen]=useState(false)
  const [hint,warn]=useState("")
  const input=useRef<HTMLTextAreaElement>(null)
  const mic=useRef<Speech|null>(null)
  const goals=book.rows.filter(g=>g.kind==="goal")
  const issue=plan ? issueFor(plan,book.rows) : ""
  const fallback="本机语音识别不可用，请用键盘上的麦克风听写，或直接输入。"

  function speak() {
    if(mic.current) { mic.current.stop(); return }
    const api=window as Window & {SpeechRecognition?:new()=>Speech;webkitSpeechRecognition?:new()=>Speech}
    const Recognizer=api.SpeechRecognition||api.webkitSpeechRecognition
    warn("")
    try {
      if(!Recognizer) throw Error()
      const recognition=new Recognizer()
      // 不降级到可能上传音频的远程识别。
      if(!("processLocally" in recognition)) throw Error()
      recognition.processLocally=true
      recognition.lang="zh-CN"
      recognition.onresult=e=>{
        if(mic.current!==recognition) return
        const words=Array.from(e.results,r=>r[0].transcript).join("")
        set(old=>old ? old+"\n"+words : words)
      }
      recognition.onerror=()=>{if(mic.current===recognition) warn(fallback)}
      recognition.onend=()=>{if(mic.current===recognition){mic.current=null;listen(false)}}
      mic.current=recognition
      recognition.start()
      listen(true)
    } catch { mic.current=null;listen(false);warn(fallback);input.current?.focus() }
  }
  useEffect(()=>{
    if(voice) speak()
    if(initial) submit(true,initial)
    return ()=>{const current=mic.current;mic.current=null;current?.abort()}
  },[])
  function close(){
    if(receipt || !text.trim() || window.confirm("放弃这次快记？")) pop(null)
  }
  function update(i:number,change:Partial<Item>) {
    preview(old=>old && old.map((p,j)=>i===j ? {...p,row:{...p.row,...change} as Item} : p))
  }
  async function commit(batch:Proposal[]){
    if(busy) return
    try {
      const result=writeEntry(book,batch,text,now)
      if(await save(result.book,"快记已保存")) finish(result.log)
    } catch(e){warn((e as Error).message)}
  }
  function submit(inspect:boolean,source=text){
    warn("")
    const batch=interpret(source,base,now,book.rows)
    if(!batch.length || batch.length>50) return warn("请一次输入 1 至 50 项。休息日无需添加行动。")
    const blocked=batch.find(p=>p.problem)
    if(blocked) return warn(blocked.problem!)
    if(inspect || batch.some(p=>p.choices) || issueFor(batch,book.rows) || collision(batch,book.rows)) preview(batch)
    else void commit(batch)
  }
  async function ai(){
    if(!canAssist || !window.confirm("仅本次将上方原文以明文交给知行服务器及其配置的模型处理。不发送档案、历史或录音。结果需确认，不自动写入。继续吗？")) return
    think(true)
    warn("")
    try {
      const response=await fetch("/v1/quick-normalize",{method:"POST",redirect:"error",signal:AbortSignal.timeout(30000),
        headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({text,consent:true})})
      if(!response.ok) throw Error()
      const result=await response.json()
      assist(result.text)
      submit(true,result.text)
    } catch { warn("AI 暂不可用，原文已保留，可以继续本地录入。") }
    finally { think(false) }
  }
  async function undo(){
    if(!receipt) return
    try {
      if(await save(undoEntry(book,receipt),"已撤销本次快记")){
        finish(null);preview(null);warn("");assist("")
      }
    } catch(e){warn((e as Error).message)}
  }
  const blocked=busy||thinking||listening
  if(history) return <Modal title="快记历史" onExit={()=>browse(false)}>
    <div className="quick-chat stack">
      <label className="rowcheck"><input type="checkbox" disabled={busy} checked={!book.quickHistoryOff}
        onChange={e=>save({...book,quickHistoryOff:!e.target.checked},"偏好已更新")}/>保留最近 200 次快记</label>
      <small>随本机档案加密保存，不参与同步。删除历史不删除计划和原有备份。</small>
      {!entries.length && <p>还没有快记记录</p>}
      {Array.from(new Set(entries.map(h=>h.day))).sort().reverse().map(d=><section key={d}>
        <h3>{d}</h3>
        {entries.filter(h=>h.day===d).map(h=><details className="quick-log" key={h.id}>
          <summary>{h.text}</summary>
          <Log log={h}/>
          <button className="more" disabled={busy} onClick={()=>{
            if(window.confirm("只删除这条历史，保留已录入的数据？"))
              void save({...book,quickHistory:entries.filter(x=>x.id!==h.id)},"历史已删除")
          }}>删除历史</button>
        </details>)}
      </section>)}
      {error && <small role="alert">{error}</small>}
    </div>
    <div className="dialog-foot"><button className="primary" disabled={busy} onClick={()=>browse(false)}>返回快记</button></div>
  </Modal>
  if(receipt) return <Modal title="已保存" onExit={()=>pop(null)}>
    <div className="quick-chat stack">
      <div className="reply">已保存 {receipt.changes.length} 项</div>
      <Log log={receipt}/>
      {(error||hint) && <p role="alert">{error||hint}</p>}
    </div>
    <div className="dialog-foot">
      <button className="soft" disabled={busy} onClick={undo}><RotateCcw size={16}/>撤销本次</button>
      <button className="primary" disabled={busy} onClick={()=>pop(null)}>完成</button>
    </div>
  </Modal>
  return <Modal title="知行快记" onExit={close}>
    <div className="quick-chat stack">
      {!plan ? <>
        <div className="between">
          <small>新增直接保存 · 修改先确认</small>
          <button className="more" disabled={blocked} onClick={()=>browse(true)}><History size={15}/>历史</button>
        </div>
        <div className="actions">
          {[now,shift(now,1)].map((d,i)=><button disabled={blocked} key={d} className={base===d?"primary":"soft"} onClick={()=>date(d)}>{i?"明天":"今天"}</button>)}
          <input aria-label="安排日期" disabled={blocked} type="date" min="1000-01-01" max="9998-12-31" value={base} onChange={e=>date(e.target.value)}/>
        </div>
        <textarea autoFocus ref={input} rows={4} maxLength={5000} value={text} aria-label="快记内容" disabled={busy||thinking}
          placeholder="早上八点开会，午饭花了25元，下午健身，晚上九点阅读半小时" onChange={e=>{set(e.target.value);warn("");assist("")}}/>
        <div className="between">
          <button className="more" disabled={blocked} onClick={()=>pop({type:"capture",text})}>长文与余额识别 →</button>
          {canAssist && <button className="more" disabled={blocked||!text.trim()||text.length>2000} onClick={ai}>{thinking?"整理中…":"授权 AI 整理"}</button>}
        </div>
      </> : <>
        <div className="sent">{text}</div>
        {aiText && <div className="reply">AI 建议：{aiText}</div>}
        {collision(plan,book.rows) && <small className="warn">时段与其他安排重叠，请确认。</small>}
        {plan.map(({row,choices,before,alternative},i)=><div className="quick-item" key={i}>
          <div className="between">
            <strong>{alternative?"已有相似计划 · "+describe(plan[i].target!):choices?"修改原计划":row.kind==="task"?"新增行动":row.kind==="body"?"健康记录":"收支流水"}</strong>
            <button aria-label={"移除第 "+(i+1)+" 项"} className="ghost" onClick={()=>preview(plan.length===1?null:plan.filter((_,j)=>i!==j))}><X size={16}/></button>
          </div>
          {choices && (choices.length>1||alternative) && <select aria-label="选择原计划" value={before?.id||""} onChange={e=>{
            if(e.target.value==="new") return preview(plan.map((p,j)=>j===i?{row:p.target!}:p))
            const r=choices.find(t=>t.id===e.target.value)
            if(r) preview(plan.map((p,j)=>j===i?chooseMatch(p,r):p))
          }}>
            <option disabled value="">选择要修改的计划</option>
            {alternative && <option value="new">保留原计划，另加一项</option>}
            {choices.map((r,n)=><option key={r.id} value={r.id}>{n+1}. {describe(r)} {goals.find(g=>g.id===r.goal)?.title}</option>)}
          </select>}
          {before && <div className="quick-diff"><small>原来 · {describe(before)}</small><div>改为 · {describe(row)}</div></div>}
          {(!choices||before) && <>
          <label>日期<input type="date" min="1000-01-01" max="9998-12-31" value={row.day} onChange={e=>update(i,{day:e.target.value})}/></label>
          {row.kind==="task" ? <>
            <input aria-label={"行动 "+(i+1)} value={row.title} onChange={e=>update(i,{title:e.target.value})}/>
            <div className="quick-pair">
              <label>开始{!row.begin && row.slot && " · "+row.slot}<input type="time" value={row.begin||""} onChange={e=>update(i,{begin:e.target.value,timeMode:"point",slot:""})}/></label>
              <label>结束（可选）<input type="time" value={row.finish||""} onChange={e=>update(i,{finish:e.target.value,timeMode:"point"})}/></label>
              <label>目标<select value={row.goal||""} onChange={e=>update(i,{goal:e.target.value})}>
                <option value="">不关联</option>{goals.map(g=><option key={g.id} value={g.id}>{g.title}</option>)}
              </select></label>
              <label>四象限<select value={row.quadrant||""} onChange={e=>update(i,{quadrant:e.target.value})}>
                <option value="">未分类</option>{quadrants.map(q=><option key={q}>{q}</option>)}
              </select></label>
            </div>
          </> : <span>{describe(row)}</span>}
          </>}
        </div>)}
      </>}
    </div>
    <div className="dialog-foot quick-foot">
      {(error||hint||issue) && <small className="error" role="alert">{error||hint||issue}</small>}
      {!plan ? <>
        <button className="soft" disabled={busy||thinking} onClick={speak}><Mic size={16}/>{listening?"停止":"语音"}</button>
        <button className="more" disabled={blocked||!isDay(base)||!text.trim()} onClick={()=>submit(true)}>先预览</button>
        <button className="primary" disabled={blocked||!isDay(base)||!text.trim()} onClick={()=>submit(false)}><Send size={16}/>一键录入</button>
      </> : <>
        <button className="soft" disabled={busy} onClick={()=>{preview(null);assist("");warn("")}}>改原文</button>
        <button className="primary" disabled={busy||!!issue} onClick={()=>commit(plan)}>{plan.some(p=>p.before)?"确认修改":"确认添加"} {plan.length} 项</button>
      </>}
    </div>
  </Modal>
}

function Log({log}:{log:QuickLog}) {
  return <div className="quick-log-items">
    {log.changes.map(({before,after})=><div key={after.id}>
      {before && <small>原来 · {describe(before)}</small>}
      <div>{before?"改为":"新增"} · {describe(after)}</div>
    </div>)}
  </div>
}
