import { useMemo, useState } from "react"
import { ArrowUp, ChevronRight, FlaskConical, MessagesSquare } from "lucide-react"
import { daily } from "./agenda"
import { localTime } from "./coach"
import { shift, type Item, type Kind } from "./model"
import { intent, memories, relation, saveMemory, scene, startTrial, trials, trialState, updateTrial, type MemoryInput } from "./assistant"
import { Modal, pages, Task, useApp, type Page } from "./ui"

const currentScene=()=>scene(Number(localTime().slice(0,2)))
const shortcuts={"早晨":"规划今天","白天":"查看待办","晚上":"今日回顾"}
const kinds:Record<string,Kind>={目标:"goal",计划:"task",随笔:"note",复盘:"review",身体数据:"body",联系人:"person",技能:"skill",余额:"money",简历经历:"resume"}

type Group=ReturnType<typeof relation>["low"]
function Sample({name,data}:{name:string;data:Group}){
  return <div className="mind-stat"><span>{name} · {data.n} 天</span>
    <b>{data.sleep===null?"—":data.sleep.toFixed(1)+" 小时"}</b>
    <b>{data.rate===null?"—":data.rate+"%"}</b></div>
}

export function Experiment({initial}:{initial?:string}){
  const {book,now,pop,busy,error,save,view}=useApp()
  const all=trials(book)
  const [id,choose]=useState(initial)
  const [proposing,propose]=useState(false)
  const [change,set]=useState("")
  const [result,write]=useState("")
  const [warning,warn]=useState("")
  const finding=useMemo(()=>relation(book,now),[book,now])
  const selected=all.find(t=>t.id===id)??all[0]
  const state=selected&&trialState(book,selected,now)
  const active=all.some(t=>!t.stopped&&shift(t.trialStart,6)>=now)
  const {low,high,signal,days}=finding
  async function commit(action:"start"|"check"|"stop"|"result"){
    if(action==="stop"&&!confirm("停止实验并保留已记录的观察？")) return
    try{
      const next=action==="start"?startTrial(book,now,change):updateTrial(book,selected,now,action,result)
      if(await save(next,action==="start"?"已创建七天实验":"实验已更新")){
        if(action==="start"){choose(next.rows[0].id);set("");propose(false)}
        warn("");write("")
      }
    }catch(e){warn((e as Error).message)}
  }
  return <Modal title="关联与实验">
    <div className="quick-chat stack mind">
      <section className="quick-item">
        <h3>睡眠与行动 · 过去 28 天</h3>
        {low.n>0?<><small>按睡眠时长分组 · 平均睡眠 · 平均当日完成率</small>
          <Sample name="较短" data={low}/><Sample name="较长" data={high}/>
          <div className="reply">{signal?"睡眠较长组的当日完成率比另一组"+(high.rate!>low.rate!?"高":"低")+
            Math.abs(high.rate!-low.rate!)+" 个百分点。":"两组差异不到 15 个百分点，暂不提示关联。"}这不能说明因果。</div>
        </>:<small>有 {days.length} 天同时记录了睡眠和计划。需要两组各至少 4 天，且睡眠时长有差别。</small>}
        <details><summary>查看依据</summary>
          <small>排除今天。每天的睡眠记录取平均，同日完成数除以计划数，再按天平均。按接近中位数的位置分组，同值不拆分。15 个百分点是提示门槛，不是显著性检验。</small>
          {days.map(d=><div className="mind-stat" key={d.day}><span>{d.day}</span><span>{d.sleep.toFixed(1)} 小时</span><span>{d.done} / {d.tasks} 项</span></div>)}
        </details>
      </section>
      {proposing?<section className="quick-item">
        <h3>七天实验 · 明天开始</h3>
        <small>{shift(now,1)} 至 {shift(now,7)}，和开始前 7 天比较。</small>
        <label>只改变一件事<input value={change} maxLength={150} onChange={e=>set(e.target.value)} placeholder="例如：睡前提前 15 分钟放下手机"/></label>
        <small>每天记录睡眠、正常执行计划，并回来标记是否做了这项改变。不新增待办，不修改原计划。实验保存在事件复盘中。</small>
      </section>:<>
        {selected&&state&&<section className="quick-item">
          {all.length>1&&<select aria-label="实验记录" value={selected.id} onChange={e=>{choose(e.target.value);write("");warn("")}}>
            {all.map(t=><option key={t.id} value={t.id}>{t.trialStart} · {t.text}</option>)}
          </select>}
          <h3>{state.status} · {selected.text}</h3>
          <small>{state.start} 至 {state.end} · 已执行 {state.checks.length} / 7 天</small>
          <div className="trial-days">{Array.from({length:7},(_,i)=>{
            const d=shift(state.start,i)
            return <span key={d} aria-current={d===now?"date":undefined}>{d.slice(5)}<b>{state.checks.includes(d)?"已做":"—"}</b></span>
          })}</div>
          <small>配对天数 · 平均睡眠 · 平均当日完成率</small>
          <Sample name="之前" data={state.before}/><Sample name="实验" data={state.during}/>
          <small>只比较已结束且两项数据齐全的日期，不能据此判定因果。</small>
          {state.status==="进行中"&&<button className="primary" disabled={busy} onClick={()=>commit("check")}>
            {state.checks.includes(now)?"撤销今日标记":"今天做到了"}</button>}
          {["进行中","待开始"].includes(state.status)?
            <button className="more" disabled={busy} onClick={()=>commit("stop")}>停止实验</button>:
            <><div className="prose">{selected.gain}</div>
              <label>观察结果<input maxLength={300} placeholder="有什么发现？" value={result} onChange={e=>write(e.target.value)}/></label>
              <button className="soft" disabled={busy||!result.trim()} onClick={()=>commit("result")}>{selected.gain?"更新结果":"保存结果"}</button></>}
          <button className="more" onClick={()=>view(selected)}>查看复盘</button>
        </section>}
        {!active&&<button className="soft" onClick={()=>propose(true)}>设计七天实验</button>}
      </>}
    </div>
    <div className="dialog-foot quick-foot">
      {(error||warning)&&<small className="error" role="alert">{error||warning}</small>}
      {proposing?<><button className="soft" disabled={busy} onClick={()=>propose(false)}>取消</button>
        <button className="primary" disabled={busy||!change.trim()} onClick={()=>commit("start")}>确认开始实验</button></>:
        <button className="soft" disabled={busy} onClick={()=>pop({type:"assistant"})}>问知行</button>}
    </div>
  </Modal>
}

export function Pulse(){
  const {book,now,pop}=useApp()
  const hit=useMemo(()=>relation(book,now).signal,[book,now])
  const latest=trials(book)[0]
  const status=latest&&trialState(book,latest,now).status
  const label=status==="进行中"?"实验打卡":status==="待开始"?"实验待开始":
    status==="已结束"&&!latest.gain?"查看实验结果":hit?"发现睡眠与行动关联":""
  return label?<button className="more growth-link" onClick={()=>pop({type:"trial"})}>
    <FlaskConical size={15}/>{label}
  </button>:<button className="more growth-link" onClick={()=>pop({type:"assistant"})}>
    <MessagesSquare size={15}/>{shortcuts[currentScene()]}
  </button>
}

export function MemoryForm({original,seed,back}:{original?:Item;seed?:MemoryInput;back?:()=>void}){
  const {book,now,save,busy,pop,error}=useApp()
  const [input,set]=useState<MemoryInput>(seed??{
    action:original?.template==="lifeDecision"?"decision":"event",day:original?.day||now,
    text:original?.title||"",reason:original?.text||"",outcome:original?.gain||"",
  })
  const [warning,warn]=useState("")
  const decision=input.action==="decision"
  const cancel=back??(()=>pop(null))
  async function store(){
    try{
      const next=saveMemory(book,now,input,original)
      if(await save(next,"记忆已保存")) cancel()
    }catch(e){warn((e as Error).message)}
  }
  return <Modal title={decision?"重要决策":"重要经历"} onExit={cancel}>
    <div className="quick-chat stack mind">
      <label>发生日期<input type="date" max={now} value={input.day} onChange={e=>set({...input,day:e.target.value})}/></label>
      <label>{decision?"做了什么决定":"发生了什么"}<input value={input.text} onChange={e=>set({...input,text:e.target.value})}/></label>
      <label>{decision?"为什么这样选":"经历详情（可选）"}<textarea rows={3} value={input.reason||""}
        onChange={e=>set({...input,reason:e.target.value})}/></label>
      <label>{decision?"结果":"收获"}<textarea rows={2} placeholder="可以以后再补" value={input.outcome||""}
        onChange={e=>set({...input,outcome:e.target.value})}/></label>
      <small>存入事件复盘。开启完整同步时随档案加密同步。</small>
    </div>
    <div className="dialog-foot quick-foot">
      {(error||warning)&&<small role="alert" className="error">{error||warning}</small>}
      <button className="soft" disabled={busy} onClick={cancel}>取消</button>
      <button className="primary" disabled={busy} onClick={store}>保存记忆</button>
    </div>
  </Modal>
}

function MemoryList({query,back}:{query:string;back:()=>void}){
  const {book,now,view,pop}=useApp()
  const [q,search]=useState(query)
  const [seed,create]=useState<MemoryInput>()
  const rows=memories(book,q)
  if(seed) return <MemoryForm seed={seed} back={()=>{create(undefined);search("")}}/>
  return <Modal title="我的记忆" onExit={back}>
    <div className="quick-chat stack mind">
      <input type="search" aria-label="搜索记忆" placeholder="搜索经历、决策、原因和结果" value={q} onChange={e=>search(e.target.value)}/>
      <div className="actions">{["event","decision"].map((action,i)=>
        <button className="soft" key={action} onClick={()=>create({action,day:now,text:""})}>{i?"记决策":"记经历"}</button>)}</div>
      {!rows.length&&<small>{q?"没有匹配的记忆。":"还没有主动保存的经历或决策。"}</small>}
      {rows.map(r=><article className="quick-item" key={r.id}>
        <small>{r.day} · {r.tags}</small><h3>{r.title}</h3>
        {(r.template==="lifeDecision"||r.text!==r.title)&&<div className="prose">{r.template==="lifeDecision"?"原因：":""}{r.text}</div>}
        {r.gain&&<div className="prose">结果：{r.gain}</div>}
        <div className="between">
          <button className="more" onClick={()=>pop({type:"edit",draft:r})}>编辑与补充</button>
          <button className="more" onClick={()=>view(r)}>详情与删除<ChevronRight size={14}/></button>
        </div>
      </article>)}
    </div>
    <div className="dialog-foot"><button className="soft" onClick={back}>返回对话</button></div>
  </Modal>
}

export function Assistant(){
  const {book,now,pop,go,add}=useApp()
  const [words,set]=useState("")
  const [seed,create]=useState<MemoryInput>()
  const [query,search]=useState<string>()
  const [answer,reply]=useState<{question:string;pending?:boolean;quick?:boolean;recall?:string;message?:string}>()
  const [editing,edit]=useState<Item>()
  const recalled=answer?.recall?memories(book,"").find(t=>t.id===answer.recall):undefined
  const stage=currentScene()
  const tasks=daily(book.rows,now).items.filter(t=>!t.doneOn)
  const count=tasks.length?"今天还有 "+tasks.length+" 项待办。":"今天没有待办。"
  if(query!==undefined) return <MemoryList query={query} back={()=>search(undefined)}/>
  if(seed) return <MemoryForm seed={seed} original={editing} back={()=>{create(undefined);edit(undefined)}}/>
  function send(question:string){
    if(!question.trim()) return
    const result=intent(question)
    set("")
    switch(result.action){
      case "event":case "decision": return create({...result,day:now})
      case "memory":{
        const matches=memories(book,result.text)
        if(result.text&&matches.length===1) return reply({question,recall:matches[0].id})
        return search(result.text)
      }
      case "outcome":{
        if(!recalled) return reply({question,message:"先用“回忆 + 关键词”找到一条记忆，再补充结果。"})
        edit(recalled)
        return create({action:recalled.template==="lifeDecision"?"decision":"event",day:recalled.day,
          text:recalled.title,reason:recalled.text,outcome:[recalled.gain,result.text].filter(Boolean).join("\n")})
      }
      case "create":return add(kinds[result.text])
      case "trial":case "growth":case "daily":case "coach": return pop({type:result.action})
      case "pending": return reply({question,pending:true})
      case "page":{
        const label=result.text==="首页"?"生活总览":result.text==="联系人"?"社交关系":result.text==="随笔"?"思想随笔":result.text
        const page=(Object.keys(pages) as Page[]).find(k=>pages[k]===label)
        if(page) return go(page)
      }
    }
    reply({question,quick:true})
  }
  return <Modal title="问知行">
    <div className="quick-chat stack mind">
      <small>{stage} · 本地助手</small>
      <div className="reply">{count}{stage==="早晨"?"要一起安排今天吗？":stage==="白天"?"先看看下一件事？":"回顾今天，还是准备明天？"}</div>
      <div className="actions">
        <button className="primary" onClick={()=>send(stage==="早晨"?"智能排程":stage==="白天"?"今天待办":"今日回顾")}>{shortcuts[stage]}</button>
        <button className="soft" onClick={()=>search("")}>我的记忆</button>
        <button className="soft" onClick={()=>pop({type:"trial"})}>关联与实验</button>
        <button className="soft" onClick={()=>pop({type:"growth"})}>成长回顾</button>
        {stage==="晚上"&&<button className="soft" onClick={()=>pop({type:"coach",day:shift(now,1)})}>规划明天</button>}
      </div>
      {answer?<div className="stack" aria-live="polite">
        <div className="sent">{answer.question}</div>
        {answer.message&&<div className="reply">{answer.message}</div>}
        {recalled&&<><div className="reply">
          <small>{recalled.day} · {recalled.tags}</small>
          <h3>{recalled.title}</h3>
          <div className="prose">{recalled.template==="lifeDecision"?"原因：":""}{recalled.text}</div>
          {recalled.gain&&<div className="prose">结果：{recalled.gain}</div>}
        </div>
        <div className="actions"><button className="more" onClick={()=>set("结果是")}>补充结果</button>
          <button className="more" onClick={()=>pop({type:"edit",draft:recalled})}>编辑与补充</button>
          <button className="more" onClick={()=>pop({type:"detail",id:recalled.id})}>详情与删除</button></div></>}
        {answer.pending&&<><div className="reply">{count}</div>{tasks.map(t=><Task key={t.id} r={t}/>)}</>}
        {answer.quick&&<><div className="reply">可以把这段话交给快记识别，预览后再决定是否保存。</div>
          <div className="actions"><button className="soft" onClick={()=>pop({type:"quick",text:answer.question})}>按快记预览</button>
            <button className="more" onClick={()=>set(answer.question)}>改写</button></div></>}
      </div>:<div className="stack mind-examples">
        <small>试着说</small>
        <button className="more" onClick={()=>set("我决定学习统计，因为想理解数据")}>我决定学习统计，因为想理解数据</button>
        <button className="more" onClick={()=>set("我为什么决定学习统计？")}>我为什么决定学习统计？</button>
        <button className="more" onClick={()=>set("记住：第一次完成独立项目")}>记住：第一次完成独立项目</button>
        <button className="more" onClick={()=>set("今天还有哪些没做完？")}>今天还有哪些没做完？</button>
        <small>也可以说“打开个人财务”“新建目标”或直接输入一段安排。</small>
      </div>}
    </div>
    <form className="dialog-foot mind-input" onSubmit={e=>{e.preventDefault();send(words)}}>
      <textarea aria-label="对知行说" placeholder="说说你的计划，或问问过去的决定…" rows={2} value={words}
        maxLength={5000} onChange={e=>set(e.target.value)} onKeyDown={e=>{
          if(e.key==="Enter"&&!e.shiftKey&&!e.nativeEvent.isComposing){e.preventDefault();send(words)}
        }}/>
      <button className="primary" disabled={!words.trim()} aria-label="发送" type="submit"><ArrowUp size={18}/></button>
    </form>
  </Modal>
}
