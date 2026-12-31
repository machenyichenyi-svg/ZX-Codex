import { useMemo, useState } from "react"
import { backlog, compare } from "./reflection"
import { Modal, useApp } from "./ui"

function Metric({label,recent,prior,unit="",scale=1,precision=0}:{
  label:string;recent:number|null;prior:number|null;unit?:string;scale?:number;precision?:number
}){
  const show=(n:number|null)=>n===null?"—":(n/scale).toFixed(precision)+unit
  return <div className="growth-row"><span>{label}</span><b>{show(recent)}</b><span>{show(prior)}</span></div>
}

export function Growth(){
  const {book,now,hide,pop,view,mask}=useApp()
  const [days,select]=useState(7)
  const {recent:a,prior:b,goals}=useMemo(()=>compare(book,now,days),[book,now,days])
  const pending=backlog(book,now).tasks.length
  const logs=book.rows.filter(r=>r.kind==="review"&&r.template==="retry")
    .sort((x,y)=>y.day.localeCompare(x.day)).slice(0,5)
  return <Modal title="成长回顾">
    <div className="quick-chat stack growth">
      <div className="actions">{[7,30,90,365].map(n=><button key={n} aria-pressed={days===n}
        className={days===n?"primary":"soft"} onClick={()=>select(n)}>{n} 天</button>)}</div>
      <small>本期　{a.from} 至 {a.to}<br/>上期　{b.from} 至 {b.to}</small>
      <section>
        <div className="growth-row"><h3>长期目标</h3><small>本期完成</small><small>上期完成</small></div>
        {!goals.length&&<small>还没有进行中或近期有行动完成的目标。</small>}
        {goals.map(({goal,done,total,recent,prior})=><details key={goal.id}>
          <summary>
            <Metric label={goal.title} recent={recent} prior={prior} unit=" 项"/>
            {total>0&&<progress aria-label={goal.title+"累计进度"} max={total} value={done}/>}
            <small>{total ? "累计 "+done+" / "+total+" · " : "尚无关联行动 · "}
              {recent!==prior ? "比上期"+(recent>prior?"多":"少")+"完成 "+Math.abs(recent-prior)+" 项" :
                recent ? "与上期持平" : "两期暂无完成记录"}</small>
          </summary>
          {book.rows.filter(t=>t.kind==="task"&&t.goal===goal.id&&t.doneOn>=b.from&&t.doneOn<=a.to)
            .sort((x,y)=>y.doneOn.localeCompare(x.doneOn))
            .map(t=><button className="more" key={t.id} onClick={()=>view(t)}>{t.doneOn} · {t.title}</button>)}
          <button className="more" onClick={()=>view(goal)}>查看目标</button>
        </details>)}
        <small>按实际完成日统计。点目标看明细，进度条为截至今天的累计行动完成比例。</small>
      </section>
      <section>
        <div className="growth-row"><h3>生活变化</h3><small>本期</small><small>上期</small></div>
        <Metric label="平均睡眠" recent={a.sleep} prior={b.sleep} unit=" 小时" precision={1}/>
        <Metric label="运动合计" recent={a.workout} prior={b.workout} unit=" 分钟"/>
        <Metric label="学习 / 读书随笔" recent={a.study} prior={b.study} unit=" 篇"/>
        <Metric label="项目复盘" recent={a.projects} prior={b.projects} unit=" 篇"/>
        {!hide&&<>
          <Metric label="记录收入" recent={a.income} prior={b.income} unit=" 元" scale={100} precision={2}/>
          <Metric label="记录支出" recent={a.expense} prior={b.expense} unit=" 元" scale={100} precision={2}/>
        </>}
        <button className="more" onClick={mask}>{hide?"显示金额":"隐藏金额"}</button>
        <small>睡眠按记录均值计算（本期 {a.samples} 条，上期 {b.samples} 条）。— 表示无数据，转账不计入收支。</small>
      </section>
      <section>
        <h3>计划调整</h3>
        {pending>0 ? <button className="more" onClick={()=>pop({type:"retry"})}>近 14 天还有 {pending} 项未完成 · 聊聊原因</button>
          : <small>过去 14 天没有待处理的行动。</small>}
        {logs.map(r=><button className="more" key={r.id} onClick={()=>view(r)}>{r.day} · {r.title}</button>)}
      </section>
    </div>
  </Modal>
}
