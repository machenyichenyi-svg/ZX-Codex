import { useEffect, useRef, useState } from "react"
import { Mic, Plus, Send, X } from "lucide-react"
import { type Item, isDay, prepare, shift } from "./model"
import { overlaps } from "./agenda"
import { quadrants } from "./planner"
import { checkBatch, parsePlans } from "./today"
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

export function Quick({day,voice}:{day?:string;voice:boolean}) {
  const {book,pop,now,busy,error,save}=useApp()
  const [base,date]=useState(day||now)
  const [text,set]=useState("")
  const [rows,preview]=useState<Item[]|null>(null)
  const [listening,listen]=useState(false)
  const [hint,warn]=useState("")
  const input=useRef<HTMLTextAreaElement>(null)
  const mic=useRef<Speech|null>(null)
  const goals=book.rows.filter(g=>g.kind==="goal")
  const issue=rows ? checkBatch(rows,book.rows) : ""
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
    return ()=>{const current=mic.current;mic.current=null;current?.abort()}
  },[])
  function close(){
    if(!text.trim() || window.confirm("放弃这次快记？")) pop(null)
  }
  function update(i:number,change:Partial<Item>) {
    preview(old=>old && old.map((r,j)=>i===j ? {...r,...change} as Item : r))
  }
  async function commit(){
    if(!rows || issue || busy) return
    const added=rows.map(prepare)
    if(await save({...book,rows:[...added,...book.rows]},"已添加 "+rows.length+" 项行动")) pop(null)
  }
  return <Modal title="知行快记" onExit={close}>
    <div className="quick-chat stack">
      {!rows ? <>
        <div className="reply">想安排什么？可以一次说几件事。</div>
        <div className="actions">
          {[now,shift(now,1)].map((d,i)=><button key={d} className={base===d?"primary":"soft"} onClick={()=>date(d)}>{i?"明天":"今天"}</button>)}
          <input aria-label="安排日期" type="date" min="1000-01-01" max="9998-12-31" value={base} onChange={e=>date(e.target.value)}/>
        </div>
        <textarea autoFocus ref={input} rows={4} maxLength={5000} value={text} aria-label="快记内容"
          placeholder="早上八点到九点背英语，下午 2:00-4:00 写报告，散步" onChange={e=>set(e.target.value)}/>
        {hint && <small role="status">{hint}</small>}
        <div className="between">
          <button className="more" disabled={listening} onClick={()=>pop({type:"capture",text})}>健康、余额与长文识别 →</button>
        </div>
      </> : <>
        <div className="sent">{text}</div>
        <div className="reply">整理出 {rows.length} 项行动，请核对后保存。</div>
        {rows.map((row,i)=><div className="quick-item" key={i}>
          <div className="between">
            <input aria-label={"行动 "+(i+1)} value={row.title} onChange={e=>update(i,{title:e.target.value})}/>
            <button aria-label={"移除第 "+(i+1)+" 项"} className="ghost" onClick={()=>preview(rows.length===1?null:rows.filter(r=>r!==row))}><X size={16}/></button>
          </div>
          <label>日期<input type="date" min="1000-01-01" max="9998-12-31" value={row.day} onChange={e=>update(i,{day:e.target.value})}/></label>
          <div className="quick-pair">
            <label>开始<input type="time" value={row.begin} onChange={e=>update(i,{begin:e.target.value})}/></label>
            <label>结束<input type="time" value={row.finish} onChange={e=>update(i,{finish:e.target.value})}/></label>
            <label>目标<select value={row.goal||""} onChange={e=>update(i,{goal:e.target.value})}>
              <option value="">不关联</option>{goals.map(g=><option key={g.id} value={g.id}>{g.title}</option>)}
            </select></label>
            <label>四象限<select value={row.quadrant||""} onChange={e=>update(i,{quadrant:e.target.value})}>
              <option value="">未分类</option>{quadrants.map(q=><option key={q}>{q}</option>)}
            </select></label>
          </div>
          {(book.rows.some(t=>overlaps(row,t)) || rows.some(t=>t!==row && overlaps({...row,id:"draft"},t))) && <small className="warn">与其他行动时间重叠</small>}
        </div>)}
      </>}
    </div>
    <div className="dialog-foot quick-foot">
      {(error||issue) && <small className="error" role="alert">{error||issue}</small>}
      {!rows ? <>
        <button className="soft" onClick={speak}><Mic size={16}/>{listening?"停止听写":"语音"}</button>
        <button className="primary" disabled={listening||!isDay(base)||!text.trim()} onClick={()=>{
          const parsed=parsePlans(text,base,now)
          if(!parsed.length || parsed.length>50) return warn("请一次输入 1 至 50 项行动。")
          preview(parsed)
        }}><Send size={16}/>预览行动</button>
      </> : <>
        <button className="soft" disabled={busy} onClick={()=>{if(window.confirm("返回原文会放弃预览中的调整，继续吗？")) preview(null)}}>改原文</button>
        <button className="primary" disabled={busy||!!issue} onClick={commit}>确认添加 {rows.length} 项</button>
      </>}
    </div>
  </Modal>
}
