import { draft, insert, isDay, prepare, shift, type Book, type Item } from "./model.ts"

export const scene=(hour:number)=>hour<5||hour>=18?"晚上":hour<12?"早晨":"白天"

// 识别意图只生成草稿或查询，不在此处执行写操作。
export function intent(raw:string){
  const text=raw.trim().replace(/[。？?！!]+$/,"")
  const query=text.match(/^(?:我?当时)?(?:我?为什么(?:要)?(?:决定|选择)|查找记忆|搜索记忆|回忆|找记忆)[：:，,\s]*(.*)$/s)
  if(query) return {action:"memory",text:query[1]}
  const update=text.match(/^(?:后来|最终)?结果(?:是|为|：|:)\s*(.+)$/s)
  if(update) return {action:"outcome",text:update[1]}
  const decision=text.match(/^(?:记下(?:一个)?决策|(?:记录|记住)?(?:我)?决定|我的决定是)[：:，,\s]*(.*)$/s)
  if(decision){
    const [,main,outcome=""]=decision[1].match(/^(.*?)(?:[，,。；;\s]+(?:结果|最终)[：:是\s]*(.*))?$/s)!
    const [,title,reason=""]=main.match(/^(.*?)(?:[，,。；;\s]*(?:因为|原因是|理由是)[：:\s]*(.*))?$/s)!
    return {action:"decision",text:title.trim(),reason:reason.trim(),outcome:outcome.trim()}
  }
  const event=text.match(/^(?:请?记住|记录经历|记下经历|重要经历)[：:，,\s]*(.*)$/s)
  if(event) return {action:"event",text:event[1]}
  if(/^(我的)?(记忆|决策|经历|记忆库|重要事件|决策记录)$/.test(text)) return {action:"memory",text:""}
  if(/^(?:看看|查看|我的)?(?:关联|关联与实验|有什么关联|睡眠.*(?:关联|相关性|完成率|关系))$|^(查看|开始|我的|停止|短期|七天|7天)?实验$/.test(text)) return {action:"trial",text:""}
  if(/^(帮我|请)?(安排今天|排一下今天|智能排程|生成今天的计划|今天怎么安排)$/.test(text)) return {action:"coach",text:""}
  if(/^(今日回顾|今天完成了什么|回顾今天|今晚复盘)$/.test(text)) return {action:"daily",text:""}
  if(/^(今天|今日|我)?(我)?(还有|有哪些|还有哪些|什么|哪些)?(没完成|没做完|未完成|待办|还有什么任务|的任务|的计划)(的任务|的事|的计划|任务|呢|吗)?$/.test(text)) return {action:"pending",text:""}
  if(/^(我的)?(成长回顾|目标进度|最近的变化|最近有什么变化|最近怎么样)$/.test(text)) return {action:"growth",text:""}
  const page=text.match(/^(?:帮我)?(?:查看|打开|看看|进入|去)?(?:我的)?(生活总览|首页|身体健康|个人财务|目标规划|随笔|思想随笔|复盘总结|联系人|社交关系|能力与简历|时间轴)$/)
  if(page) return {action:"page",text:page[1]}
  const create=text.match(/^(?:帮我)?(?:新建|添加|记录|写)(?:一条|一个|一篇)?(目标|计划|随笔|复盘|身体数据|联系人|技能|余额|简历经历)$/)
  if(create) return {action:"create",text:create[1]}
  return {action:"quick",text:raw.trim()}
}

export const isMemory=(r:Item)=>r.kind==="review"&&["lifeEvent","lifeDecision"].includes(r.template)
export function memories(book:Book,query:string){
  const q=query.trim().toLowerCase()
  return book.rows.filter(r=>isMemory(r)&&[r.day,r.title,r.text,r.gain].some(s=>s?.toLowerCase().includes(q)))
    .sort((a,b)=>b.day.localeCompare(a.day))
}

function unchanged(book:Book,row:Item){
  const saved=book.rows.find(r=>r.id===row.id)
  if(!saved||JSON.stringify(saved)!==JSON.stringify(row)) throw Error("原记录已变化，请重新打开。")
}

export type MemoryInput={action:string;day:string;text:string;reason?:string;outcome?:string}
export function saveMemory(book:Book,now:string,input:MemoryInput,prior?:Item){
  if(prior) unchanged(book,prior)
  const decision=input.action==="decision"
  const title=input.text.trim(),reason=input.reason?.trim()||"",gain=input.outcome?.trim()||""
  if(!["event","decision"].includes(input.action)||!title||!isDay(input.day)||input.day>now)
    throw Error("请填写主题并选择今天或之前的日期。")
  if(decision&&!reason) throw Error("请写下做出这个决定的原因。")
  if(prior&&!isMemory(prior)) throw Error("原记录不是记忆。")
  const template=decision?"lifeDecision":"lifeEvent"
  if(memories(book,"").some(r=>r.id!==prior?.id&&r.template===template&&r.day===input.day&&r.title===title))
    throw Error("已有同日同名记忆，请编辑原记录。")
  const row=prepare({...prior??draft("review",input.day),template,type:"事件复盘",day:input.day,
    fromDay:input.day,title,text:reason||title,gain,tags:decision?"重要决策":"重要经历"})
  return insert(book,row,[],"")
}

// 睡眠按记录所属日配对。重复测量先按日平均，再按日（而不是任务数）等权。
function pairs(book:Book,from:string,to:string){
  const map=new Map<string,{sum:number;n:number;tasks:number;done:number}>()
  for(const r of book.rows){
    if(!r.day||r.day<from||r.day>to||r.monthOnly||!["body","task"].includes(r.kind)) continue
    const d=map.get(r.day)??{sum:0,n:0,tasks:0,done:0}
    if(r.kind==="body"&&r.sleep?.trim()&&+r.sleep>=0&&+r.sleep<=24){d.sum+=+r.sleep;d.n++}
    if(r.kind==="task"){d.tasks++;if(r.doneOn===r.day)d.done++}
    map.set(r.day,d)
  }
  return [...map].filter(([,d])=>d.n&&d.tasks).map(([day,d])=>({
    day,sleep:d.sum/d.n,rate:d.done/d.tasks,done:d.done,tasks:d.tasks,
  }))
}
function stats(days:ReturnType<typeof pairs>){
  const n=days.length
  return {n,rate:n?Math.round(100*days.reduce((a,d)=>a+d.rate,0)/n):null,
    sleep:n?days.reduce((a,d)=>a+d.sleep,0)/n:null}
}
export function relation(book:Book,now:string){
  const days=pairs(book,shift(now,-28),shift(now,-1)).sort((a,b)=>a.sleep-b.sleep)
  // 找最接近中位数的分界，避免将相同睡眠时长拆入两组。
  let cut=0
  for(let i=4;i<=days.length-4;i++){
    if(days[i-1].sleep<days[i].sleep&&Math.abs(i-days.length/2)<Math.abs(cut-days.length/2)) cut=i
  }
  const low=stats(days.slice(0,cut)),high=stats(days.slice(cut))
  return {days,low,high,signal:low.rate!==null&&high.rate!==null&&Math.abs(high.rate-low.rate)>=15}
}

export const isTrial=(r:Item)=>r.kind==="review"&&r.template==="sleepTrial"&&isDay(r.trialStart)
export const trials=(book:Book)=>book.rows.filter(isTrial).sort((a,b)=>b.trialStart.localeCompare(a.trialStart))
export function trialState(book:Book,r:Item,now:string){
  const start=r.trialStart,end=shift(start,6)
  const status=r.stopped?"已停止":now<start?"待开始":now>end?"已结束":"进行中"
  const checks=(r.checks||"").split(",").filter(d=>d>=start&&d<=end)
  const last=[end,shift(now,-1),r.stopped?shift(r.stopped,-1):end].sort()[0]
  return {start,end,status,checks,before:stats(pairs(book,shift(start,-7),shift(now<start?now:start,-1))),
    during:stats(pairs(book,start,last))}
}

export function startTrial(book:Book,now:string,change:string){
  if(!isDay(now)||!isDay(shift(now,7))||!change.trim()) throw Error("请填写要尝试的改变，并检查日期。")
  if(trials(book).some(t=>!t.stopped&&shift(t.trialStart,6)>=now)) throw Error("已有未结束的实验。")
  const row=prepare(draft("review",now,{type:"事件复盘",title:"七天实验 · 睡眠与行动",template:"sleepTrial",
    trialStart:shift(now,1),text:change.trim(),checks:"",tags:"短期实验"}))
  return insert(book,row,[],"")
}

export function updateTrial(book:Book,r:Item,now:string,action:"check"|"stop"|"result",result=""){
  unchanged(book,r)
  if(!isTrial(r)) throw Error("请检查实验记录。")
  const {status,checks}=trialState(book,r,now)
  const next={...r}
  if(action==="check"&&status==="进行中"){
    next.checks=(checks.includes(now)?checks.filter(d=>d!==now):[...checks,now]).join(",")
  }else if(action==="stop"&&["待开始","进行中"].includes(status)) next.stopped=now
  else if(action==="result"&&["已停止","已结束"].includes(status)&&result.trim()) next.gain=result.trim()
  else throw Error("请检查实验状态或填写观察结果。")
  return insert(book,next,[],"")
}
