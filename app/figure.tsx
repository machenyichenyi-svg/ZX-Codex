import { useEffect, useRef } from "react"

export const parts:Record<string,string> = {
  头颈:"",肩部:"shoulder",胸部:"chest",背部:"",手臂:"arm",腰腹:"waist",
  臀部:"hip",大腿:"thigh",小腿:"",足部:""
}
// 横截面：高度、中心横坐标、横向半径、前后半径、前后偏移。正面朝 +Z。
type Ring=[number,number,number,number,number?]
type Point=[number,number,number]
type Face={part:string, points:Point[], light:number}
function model(){
  const faces:Face[]=[]
  function tube(part:string,rings:Ring[],side=1){
    const point=([y,x,w,d,z=0]:Ring,t:number):Point=>[side*x+w*Math.cos(t),y,z+d*Math.sin(t)]
    for(let j=1;j<rings.length;j++) for(let i=0;i<24;i++){
      const t=i*Math.PI/12,u=(i+1)*Math.PI/12
      const points=[point(rings[j-1],t),point(rings[j-1],u),point(rings[j],u),point(rings[j],t)]
      faces.push({part:part==="胸部" && i>=12?"背部":part,points,light:(t+u)/2})
    }
  }
  tube("头颈",[[6,0,1,1],[9,0,10,11],[17,0,14,15],[30,0,13,14,1],[43,0,7,8,5],[44,0,1,1,5]])
  tube("头颈",[[23,0,1,1,13],[30,0,3,3,15],[32,0,1,1,14]])
  tube("头颈",[[34,0,8,8],[51,0,9,9]])
  tube("肩部",[[46,0,9,8],[53,0,31,13],[61,0,34,16]])
  tube("胸部",[[61,0,34,16],[74,0,30,19],[91,0,25,15]])
  tube("腰腹",[[91,0,25,15],[108,0,21,14],[124,0,24,16]])
  tube("臀部",[[124,0,24,16],[139,0,29,20,-3],[151,0,23,16,-2],[157,0,1,1]])
  for(const s of [-1,1]){
    tube("肩部",[[53,29,2,3],[60,32,10,11],[72,34,9,10]],s)
    tube("手臂",[[72,34,9,10],[85,37,9,10],[106,42,6,7],[116,44,7,8],[144,50,4,5,5],[155,51,5,7,6],[169,52,2,3,7]],s)
    tube("大腿",[[133,14,13,14],[153,15,14,17],[178,16,12,13],[207,17,8,9,2]],s)
    tube("小腿",[[207,17,8,9,2],[216,17,8,9],[231,18,10,11,-3],[263,19,5,6,-2],[272,19,5,6]],s)
    tube("足部",[[268,19,5,6],[276,19,7,14,6],[282,19,8,16,8],[284,19,1,1,8]],s)
  }
  return faces
}
const mesh=model()
export function Figure({angle,selected,select}:{angle:number,selected:string,select:(s:string)=>void}){
  const canvas=useRef<HTMLCanvasElement>(null)
  const hits=useRef<{path:Path2D,part:string}[]>([])
  useEffect(()=>{
    const ctx=canvas.current!.getContext("2d")!
    const a=angle*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
    ctx.setTransform(2,0,0,2,0,0)
    ctx.clearRect(0,0,160,290)
    const projected=mesh.map(face=>{
      const path=new Path2D()
      let depth=0
      for(const [x,y,z] of face.points){
        depth+=z*c-x*s
        path.lineTo(80+x*c+z*s,y)
      }
      path.closePath()
      return {path,depth,part:face.part,shade:Math.sin(face.light-a-0.5)}
    }).sort((a,b)=>a.depth-b.depth)
    for(const f of projected){
      const active=f.part===selected
      ctx.fillStyle=ctx.strokeStyle=active?
        `hsl(165 56% ${49+f.shade*20}%)`:`hsl(205 15% ${37+f.shade*21}%)`
      ctx.lineWidth=0.6
      ctx.fill(f.path)
      ctx.stroke(f.path)
    }
    hits.current=projected.reverse()
  },[angle,selected])
  return <canvas ref={canvas} width={320} height={580} aria-label="可旋转的三维身体分区示意图"
    onClick={e=>{
      const el=e.currentTarget,b=el.getBoundingClientRect(),ctx=el.getContext("2d")!
      const hit=hits.current.find(f=>ctx.isPointInPath(f.path,(e.clientX-b.left)*320/b.width,(e.clientY-b.top)*580/b.height))
      if(hit)select(hit.part)
    }}/>
}
