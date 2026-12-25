import { useRef, useState } from "react"
import { type Item, body, metric } from "./model"
import { monthly, cents } from "./planner"
import { Section, useApp } from "./ui"
import { Figure, parts } from "./figure"

const yuan = (n:number) => "¥" + (n/100).toFixed(2)
export function Ledger() {
  const { book, add, view, now, hide, mask } = useApp()
  const [month,setMonth]=useState(now.slice(0,7))
  const [by,setBy]=useState("支出分类")
  const data=monthly(book.rows,month)
  const bars=by==="收支对比" ? [["收入",data.income],["支出",data.expense]] as [string,number][]
    : Array.from(by==="消费动机"?data.motives:data.categories).sort((a,b)=>b[1]-a[1])
  const max=bars.reduce((m,x)=>Math.max(m,x[1]),1)
  return <Section title="月度收支" action={<button className="primary" onClick={()=>add("money",
    {flow:"支出",motive:"未判断"},month===now.slice(0,7)?now:month+"-01")}>记一笔</button>}>
    <div className="insight">
      <div className="between">
        <input type="month" aria-label="查看月份" value={month} max={now.slice(0,7)} min="1000-01"
          onChange={e=>{const m=e.target.value;if(m>="1000-01" && m<=now.slice(0,7))setMonth(m)}}/>
        <button className="more" onClick={mask}>{hide?"显示金额":"隐藏金额"}</button>
      </div>
      <div className="ledger-stats">{(["收入","支出","结余"] as const).map((name,i)=>
        <div key={name}><small>{name}</small><b>{hide?"••••":yuan([data.income,data.expense,data.income-data.expense][i])}</b></div>)}</div>
      <div className="chips">{["支出分类","消费动机","收支对比"].map(t=>
        <button key={t} aria-pressed={by===t} onClick={()=>setBy(t)}>{t}</button>)}</div>
      {hide ? <small>显示金额后可查看图表和明细。</small> : <>
        {!bars.length && <small>这个月暂无支出</small>}
        {bars.map(([name,n])=><div key={name} className="money-bar">
          <div className="between"><span>{name}</span><b>{yuan(n)}</b></div>
          <div className="track"><div style={{width:n/max*100+"%",background:name==="支出"?"#eab07b":"var(--green)"}}/></div>
        </div>)}
        <strong>本月明细 · {data.entries.length} 笔</strong>
        {data.entries.map(r=><button className="ledger-item" key={r.id} onClick={()=>view(r)}>
          <span>{r.day.slice(5)} · {r.category}<small>{r.flow} {r.flow==="支出" && (r.motive||"未判断")}　{r.text}</small></span>
          <b>{r.flow==="收入"?"+":r.flow==="支出"?"−":"↔"}{yuan(cents(r.amount))}</b>
        </button>)}
      </>}
      <small>转账不计入收支。流水与余额快照独立。</small>
    </div>
  </Section>
}

export function BodyMap({rows}:{rows:Item[]}) {
  const { add,view }=useApp()
  const [part,select]=useState("腰腹")
  const [angle,rotate]=useState(0)
  const drag=useRef<number|null>(null)
  const key=parts[part]
  const history=rows.filter(r=>r.part===part || (key && r[key]))
  const latest=key && history.find(r=>r[key])
  return <Section title="身体分区" action={<button className="primary" onClick={()=>add("body",{part,title:part+"记录"})}>记录{part}</button>}>
    <div className="insight">
      <div className="anatomy">
        <div onPointerDown={e=>{drag.current=e.clientX}}
          onPointerMove={e=>{
            if(drag.current===null || !e.buttons)return
            const delta=e.clientX-drag.current
            if(Math.abs(delta)<3)return
            e.currentTarget.setPointerCapture(e.pointerId)
            drag.current=e.clientX
            rotate(a=>(a+delta+360)%360)
          }} onPointerUp={()=>drag.current=null} onPointerCancel={()=>drag.current=null}>
          <Figure angle={angle} selected={part} select={select}/>
          <input type="range" aria-label="旋转人体" min="0" max="360" value={angle} onChange={e=>rotate(+e.target.value)}/>
        </div>
        <div><h3>{part}</h3>
          {latest ? <p>{body[key]} · {metric(latest,key)}<br/><small>{latest.day}</small></p>:<small>{history.length} 条部位记录</small>}
          <div className="chips">{Object.keys(parts).map(p=><button key={p} aria-pressed={part===p} onClick={()=>select(p)}>{p}</button>)}</div>
        </div>
      </div>
      <small>左右拖动旋转，点选部位查看记录。模型为示意，不代表真实体型。</small>
      {history.map(r=><button key={r.id} className="ledger-item" onClick={()=>view(r)}>
        <span>{r.day} · {r.title}<small>{r.part===part && (r.custom||r.text)}</small></span>
        {key && r[key] && <b>{metric(r,key)}</b>}
      </button>)}
    </div>
  </Section>
}
