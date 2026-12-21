import {$,runs,ids,codes,lifts,cables,paths,clamp,abs,max,min,cos,sin,PI,hypot,fmt,grades,lightColor,color,textures,toWorld,ground,grids,height,round,dist,mix,snowType} from './data'
import {S,run,ride} from './sim'
import {icon} from './icons'
let kind='run',filter=0,sel='H1',cx=-766,cz=-420,scale=.24,w,h,topH,lastMini=0,base,overview=true
let hitLabels=[],overviewImage,drag=new Map(),down,vZoom=0
const alt=(k,t)=>lifts[k]?cables[k].at(t*lifts[k].length,0).y:ground(paths[k].at(t*paths[k].len)).y
const labelFor=(k)=>runs[k]||lifts[k],full=k=>k+'　'+labelFor(k).name
function getLine(k){return runs[k]?runs[k].p:lifts[k].line.map(([x,y,z])=>[x,z])}
function point(k,t){if(runs[k])return paths[k].at(paths[k].len*t);let v=cables[k].at(t*cables[k].len,0);return[v.x,v.z]}
const fkeys=()=>kind==='lift'?codes:ids
const isVisible=k=>!filter||(kind==='lift'?(lifts[k]?.seats>4?1:lifts[k]?.seats===4?2:3):runs[k]?.g+1)===filter
const gold='#ffce57'
function backdrop(){return textures.hills.image}
function reliefSurface(){
 if(overviewImage)return overviewImage
 const canvas=overviewImage=document.createElement('canvas'),g=canvas.getContext('2d'),im=textures.relief.image
 canvas.width=im.width;canvas.height=im.height
 g.drawImage(im,0,0)
 g.globalCompositeOperation='destination-in'
 for(const [x,y] of [[canvas.width,0],[0,canvas.height]]){
   let grad=g.createLinearGradient(0,0,x,y)
   for(let side of [0,1]){grad.addColorStop(side,'#ffffff00');grad.addColorStop(side===0?.074:.926,'#ffffffff')}
   g.fillStyle=grad;g.fillRect(0,0,canvas.width,canvas.height)
 }
 return canvas
}
function paint(c,mini=false){
 let W=Math.round(c.clientWidth),H=Math.round(c.clientHeight),dpr=clamp(window.devicePixelRatio,1.5,2.5)
 if(!W||!H)return
 if(c.width!==round(W*dpr)||c.height!==round(H*dpr)){c.width=round(W*dpr);c.height=round(H*dpr)}
 const ctx=c.getContext('2d'),key=mini?(S.ride?.k||S.goal):sel,hat=mini?H:topH
 let s=scale,ox=cx,oz=cz
 if(mini){
    s=min(W/1090,H/814);ox=S.p[0]-20;oz=S.p[1]
    if(S.mode==='ski')ox+=clamp((paths[key].at(paths[key].len)[0]-ox)*.29,-107,79)
    if(S.ride&&S.ride.l.cab)s*=.49
 }else hitLabels=[]
 const X=W*.5+s*oz,Y=hat*.5-s*ox,P=([x,z]:readonly number[])=>[X-z*s,Y+x*s]
 ctx.setTransform(dpr,0,0,dpr,0,0)
 ctx.fillStyle='#203d54';ctx.fillRect(0,0,W,H)
 ctx.save();ctx.transform(0,s,-s,0,X,Y)
 let grid=grids[1]
 ctx.drawImage(backdrop(),grid.x,grid.z,grid.n*grid.d,grid.m*grid.d)
 ctx.globalAlpha=mini?.74:.97
 ctx.drawImage(reliefSurface(),-2400,-1680,3600,2640)
 ctx.restore()
 let pins=[]
 ctx.lineJoin='round';ctx.lineCap='round'
 const trace=(p,stroke,width,dash=[])=>{
   ctx.beginPath();ctx.setLineDash(dash);ctx.strokeStyle=stroke;ctx.lineWidth=width
   for(let i=0;i<p.length;i++){let [x,y]=P(p[i]);i?ctx.lineTo(x,y):ctx.moveTo(x,y)}
   ctx.stroke();ctx.setLineDash([])
 }
 function dot(x,y,r,fill,stroke='',width=1){
   ctx.beginPath();ctx.arc(x,y,r,0,2*PI);ctx.fillStyle=fill;ctx.fill()
   if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.stroke()}
 }
 function pill(x,y,txt,bg,ink,width=0,size=12,border=''){
   ctx.font='650 '+size+'px -apple-system, "PingFang TC", sans-serif'
   const m=max(width,ctx.measureText(txt).width+10),n=size+7
   ctx.fillStyle=bg;ctx.beginPath();ctx.roundRect(x-m/2,y-n/2,m,n,5);ctx.fill()
   if(border){ctx.strokeStyle=border;ctx.lineWidth=1.1;ctx.stroke()}
   ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=ink;ctx.fillText(txt,x,y+.8)
   return m
 }
 const cabinSel=!!lifts[key]||S.arrived==='DG'&&mini
 for(let k of ids){
   if(k===key&&!S.indoor)continue
   const r=runs[k]
   let pale=!mini&&(kind==='run'?!isVisible(k):true)
   ctx.globalAlpha=pale?.42:mini?.91:1
   let dw=mini?1.54:clamp(2.65*(s/.23)**.33,2.25,5.35)
   trace(r.p,r.g===2?'#e3e9f2':'#09243c9e',dw+(mini?1:1.7))
   trace(r.p,r.g===2?'#172434':lightColor[r.g],dw)
 }
 for(let k of codes){
   if(k===key)continue
   let line=getLine(k)
   ctx.globalAlpha=mini?.83:kind==='lift'&&isVisible(k)?1:.61
   trace([line[0],line.at(-1)],mini?'#e5ebf2':'#ffb69f',mini?.87:kind==='lift'?2.37:1.35,mini?[2,3]:[4,4])
   for(let p of [line[0],line.at(-1)]){let [x,y]=P(p);dot(x,y,mini?1.66:3.23,'#fee5cd','#653827')}
 }
 ctx.globalAlpha=1
 trace([toWorld(-158,5),toWorld(106,5),toWorld(209,41),toWorld(274,85)],'#c8d2d5',clamp(14*s,3.3,13))
 if(!mini||S.mode!=='walk'){
   let path=getLine(key)
   trace(path,'#112133d6',mini?4.44:7.9)
   trace(path,gold,mini?2.94:4.6)
   for(let p of[path[0],path.at(-1)]){let [x,y]=P(p);dot(x,y,mini?3:5.3,gold,'#fffef6',mini?1:1.8)}
 }
 const [px,py]=P(S.p)
 if(!mini){
   pins.push([px,py,22])
   if(key!=='DG'&&s>.136){
     for(let [p,t] of [[[-1999,33],'筍山  1,789 m'],[toWorld(-9,117),'王子飯店'],[[-1591,512],'筍平'],[[61,-1450],'往田代 ↗']] as const){
       let [x,y]=P(p)
       if(x<38||x>W-58||y<11||y>hat-5)continue
       if(t.startsWith('筍山'))y-=8
       let m=pill(x,y,t,'#10273abf','#f6faff',0,11);pins.push([x,y,m*.5])
     }
   }else if(key==='DG'){
      for(let t of[0,1]){
        let [x,y]=P(point('DG',t));pill(x,y+(t?-18:17),t?'田代站':'苗場站','#0f243b','#fff',0,12)
      }
   }
   for(let k of[key,...fkeys().filter(k=>k!==key&&isVisible(k))]){
     if(k!==key&&key==='DG'&&s<.13)break
     for(let t of [.5,.33,.63,.21,.74,.89,.12]){
       let [x,y]=P(point(k,t))
       if(x<20||x>W-23||y<17||y>hat-8||(x>W-70&&y<154)||(x<154&&y<49))continue
       if(pins.some(([a,b,r])=>abs(a-x)<r+17&&abs(b-y)<24))continue
       let bg=k===key?gold:runs[k]?color[runs[k].g]:'#a44039'
       pill(x,y,k,bg,k===key?'#102337':'#fff',27,12,k===key?'#ffffff':'#c8deeb96')
       pins.push([x,y,15]);hitLabels.push({x,y,k});break
     }
   }
 }else if(W>=140){
   for(let k of codes){
     let [x,y]=P(point(k,.48))
     if(x>13&&x<W-18&&y>12&&y<H-19&&hypot(x-px,y-py)>22&&!pins.some(([a,b])=>hypot(a-x,b-y)<20)){
       pill(x,y,k,'#10283dd0','#f8fcff',16,10);pins.push([x,y,10])
     }
   }
 }
 if(px>-16&&py>-16&&px<W+16&&py<H){
   ctx.save();ctx.translate(px,py);ctx.rotate(-(S.camA??S.a)-PI*.5)
   const r=mini?(W<130?.72:.89):1.12;ctx.scale(r,r)
   dot(0,0,14,'#fbd57438');dot(0,0,10,'#1e374eaf')
   ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(7,7);ctx.lineTo(0,4.3);ctx.lineTo(-7,7);ctx.closePath()
   ctx.fillStyle='#ffb92f';ctx.strokeStyle='#fff';ctx.lineWidth=2.2;ctx.fill();ctx.stroke();ctx.restore()
 }
}
export function miniMap(now=performance.now(),force=false){
 if(!force&&now-lastMini<136||S.hide)return
 paint($('radarMap'),true);lastMini=now
 $('radarTxt').textContent=S.ride?.k||(S.mode==='ski'?S.goal:S.indoor?S.atHotel+' 號館':S.station?.d<32?S.station.k+' 站':'步行')
}
function profile(k){
 const c=$('profile'),g=c.getContext('2d'),W=c.width,H=c.height
 const samples=Array.from({length:137},(_,i)=>alt(k,i/136)),lo=min(...samples),hi=max(...samples)
 g.clearRect(0,0,W,H)
 g.beginPath();g.moveTo(0,H)
 for(let i=0;i<samples.length;i++)g.lineTo(W*i/136,H-4-(H-14)*(samples[i]-lo)/max(.5,hi-lo))
 g.lineTo(W,H);g.strokeStyle=gold;g.lineWidth=4;g.stroke()
 let grad=g.createLinearGradient(0,0,0,H);grad.addColorStop(0,'#ffc64780');grad.addColorStop(1,'#ffbd390c')
 g.fillStyle=grad;g.fill()
 c.setAttribute('aria-label','標高剖面　最低 '+round(lo)+' 公尺，最高 '+round(hi)+' 公尺')
}
function measure(){
 const c=$('atlasMap')
 w=c.clientWidth;h=c.clientHeight;topH=max(70,document.querySelector('.routeInfo').getBoundingClientRect().top-c.getBoundingClientRect().top)
}
function fit(all=false){
 measure();overview=all
 let a=all?[[-1995,605],[515,-1445]]:getLine(sel)
 const xs=a.map(p=>p[0]),zs=a.map(p=>p[1]),x0=min(...xs),x1=max(...xs),z0=min(...zs),z1=max(...zs)
 base=min((w-60)/2050,(topH-46)/2510)
 scale=clamp(min((w-(all?60:sel==='DG'?147:98))/max(z1-z0,480),(topH-(all?52:66))/max(x1-x0,400)),.024,2)
 cx=(x0+x1)*.5;cz=(z0+z1)*.5
 paint($('atlasMap'))
}
function pick(k,all=false,scroll=true,refit=true){
 sel=k
 for(let el of $('items').children){let active=el.dataset.k===sel;el.classList.toggle('active',active);el.setAttribute('aria-pressed',active);if(active&&scroll)el.scrollIntoView({block:'nearest'})}
 const rec=labelFor(k),lift=!!lifts[k],dur=round(rec.length/(rec.ms||1)/60)
 $('selection').textContent=full(k);$('jp').textContent=rec.jp
 $('desc').textContent=lift?fmt(rec.length)+' m　'+rec.seats+' 人座　約 '+dur+' 分鐘':grades[rec.g]+'　'+fmt(rec.length)+' m　落差 '+fmt(rec.top-rec.base)+' m'
 $('routeNote').textContent=lift?(k==='DG'?'跨區至田代站，可原車折返。':'可接 '+rec.next.join('、')):snowType(k)+'　'+fmt(rec.top)+' → '+fmt(rec.base)+' m'
 $('launch').innerHTML=icon(lift?'lift':'play')+(lift?'搭乘纜車':'開始滑行')
 profile(k)
 if(refit)fit(all)
 else paint($('atlasMap'))
}
function list(next=sel,all=false){
 const l=kind==='lift',keys=fkeys().filter(isVisible)
 $('runTab').classList.toggle('active',!l);$('liftTab').classList.toggle('active',l)
 $('filters').innerHTML=(l?['全部','箱型','四人','雙人']:['全部',...grades]).map((v,i)=>'<button data-n="'+i+'" class="'+(i===filter?'active':'')+'" aria-pressed="'+(filter===i)+'">'+v+'</button>').join('')
 $('items').innerHTML=keys.map(k=>{
   let r=labelFor(k),done=(l?S.rode:S.done).has(k)
   return '<button data-k="'+k+'"><span class="code" data-rank="'+(l?3:r.g)+'"><b>'+k+'</b></span><span class="itemname">'+r.name+'<small>'+(l?r.seats+' 人座':grades[r.g])+'　'+fmt(r.length)+' m'+(done?'　已完成':'')+'</small></span>'+icon(done?'check':'next')+'</button>'
 }).join('')
 pick(keys.includes(next)?next:keys[0],all)
}
export function showMap(lift=false,target=''){
 kind=lift?'lift':'run';filter=0
 let key=target||(lift?(S.ride?.k||S.station?.k):S.goal)
 list(key,key!=='DG'&&!target)
}
function zoomAt(q,x=w*.5,y=topH*.5){
 let old=scale
 scale=clamp(q*scale,.022,3.6)
 cx+=(y-topH*.5)*(1/old-1/scale);cz-=(x-w*.5)*(1/old-1/scale);overview=false
 paint($('atlasMap'))
}
export function createAtlas(close){
 const c=$('atlasMap')
 $('runTab').onclick=()=>showMap(false)
 $('liftTab').onclick=()=>showMap(true)
 $('filters').onclick=e=>{let el=e.target.closest('button');if(!el)return;filter=Number(el.dataset.n);list(sel,true)}
 $('items').onclick=e=>{let k=e.target.closest('button')?.dataset.k;if(k)pick(k,false,false)}
 $('plus').onclick=()=>zoomAt(1.38);$('minus').onclick=()=>zoomAt(.7246)
 $('fit').onclick=()=>fit(!overview)
 $('fit').title='切換全區與所選路線'
 $('launch').onclick=()=>{close();if(kind==='lift')ride(sel);else run(sel,true,S.mode==='ski'&&S.view===1?1:0)}
 c.onwheel=e=>{e.preventDefault();zoomAt(Math.exp(-e.deltaY*.00193),e.offsetX,e.offsetY)}
 const pinch=()=>{let [a,b]=[...drag.values()];return max(18,dist(a,b))}
 c.onpointerdown=e=>{
   c.setPointerCapture(e.pointerId);drag.set(e.pointerId,[e.clientX,e.clientY])
   if(drag.size===2){vZoom=pinch();down=null}else down=[e.clientX,e.clientY]
 }
 c.onpointermove=e=>{
   if(!drag.has(e.pointerId))return
   let [x,y]=drag.get(e.pointerId);drag.set(e.pointerId,[e.clientX,e.clientY])
   if(drag.size===2){let p=pinch();zoomAt(p/vZoom);vZoom=p;return}
   if(down&&hypot(e.clientX-down[0],e.clientY-down[1])>5)down=null
   cz=clamp(cz+(e.clientX-x)/scale,-6300,1300);cx=clamp(cx-(e.clientY-y)/scale,-3650,1440);overview=false
   paint(c)
 }
 c.onpointercancel=e=>{drag.delete(e.pointerId);down=null}
 c.onpointerup=e=>{
   drag.delete(e.pointerId);if(!down||drag.size)return
   down=null
   let x=e.offsetX,y=e.offsetY,pos=[cx+(y-topH*.5)/scale,cz-(x-w*.5)/scale],k=hitLabels.find(v=>abs(v.x-x)<18&&abs(v.y-y)<13)?.k
   if(!k){
     let d=14/scale
     for(let id of fkeys().filter(isVisible)){
       let dd=runs[id]?paths[id].near(pos).d:Infinity
       if(lifts[id]){
         let [a,b]=point(id,0),[f,g]=point(id,1),dx=f-a,dz=g-b
         let t=clamp(((pos[0]-a)*dx+(pos[1]-b)*dz)/(dx*dx+dz*dz));dd=hypot(pos[0]-a-dx*t,pos[1]-b-dz*t)
       }
       if(dd<d){d=dd;k=id}
     }
   }
   if(k)pick(k,false,true,false)
 }
 addEventListener('resize',()=>{if(S.modal==='atlas')requestAnimationFrame(()=>fit(overview))})
}

