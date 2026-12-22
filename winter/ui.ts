import {$,paths,ids,runs,cables,codes,lifts,ground,height,doors,ha,nearestDoor,hotel,local,toWorld,stations,dist,grades,files,catalog,fmt,abs,min,max,atan2,round,clamp,wrap,bearing,hypot,rad,PI,sin,cos,v3} from './data'
import {env,resize,canvas,camera,sharp,sharperShadows} from './render'
import {quality as terrainQuality} from './terrain'
import {hd,loadHD} from './hd'
import {icon,icons} from './icons'
import {miniMap,showMap,createAtlas} from './atlas'
import {enabled,flipAudio,mixAudio} from './audio'
import {drawFootMap,topZone,ZONE_LABEL} from '../src/render/foot-map'
import {S,where,events,speed,say,run,home,restart,guide,take,clearInput,recenter,chooseView,switchMode,ride,rideSeek,instantArrival,walkToStation,skipWalk,hotelFront,lobby,visitLobby,nearElevator,boardElevator,enterHotel,exitHotel,roomView,windowView,recover,updateNear} from './sim'

const all=(s:string)=>Array.from(document.querySelectorAll(s)) as any[],on=(id,f)=>$(id).onclick=f
const put=(id,a)=>{let el=$(id);if(el.textContent!==String(a))el.textContent=a}
const decorate=(id,i)=>{let el=$(id);if(el.dataset.icon!==i){el.innerHTML=icon(i);el.dataset.icon=i}}
const markup=(id,v)=>{let el=$(id);if(el._html!==v){el._html=v;el.innerHTML=v}}
const btn=(id,i,text,title='')=>{const el=$(id);markup(id,icon(i)+'<span>'+text+'</span>');el.title=title||text;el.setAttribute('aria-label',text)}
const name=(id,t)=>{$(id).title=t;$(id).setAttribute('aria-label',t)}
const active=(el,v)=>{el.classList.toggle('active',v);el.setAttribute('aria-pressed',v)}
const now=()=>performance.now()
const onTouch=()=>matchMedia('(pointer: coarse)').matches||innerWidth<=850
const held=new Map(),actionKeys=new Map(),steer=new Set('KeyW KeyA KeyS KeyD ArrowUp ArrowDown ArrowLeft ArrowRight KeyQ KeyE KeyV KeyB KeyF Space ShiftLeft ShiftRight BracketRight'.split(' '))
const views=['跟拍','第一人稱','遠景','鳥瞰'],climates=['sun','flurry','snow','mist']
let go,secondary,context=[],hints=true,modalReturn,dragPad=null,zoomD=1,prevMsg='',lastChange=-1,countDown=0
const screens=['guide','settings','data']
const timeFormat=mins=>[Math.floor(mins/60),mins%60].map(x=>String(x).padStart(2,'0')).join(':')
const hms=(v)=>Math.floor(max(0,v)/60)+':'+String(Math.floor(max(0,v))%60).padStart(2,'0')
function dismiss(){
 if(S.modal){let d=$(S.modal);S.modal='';d.close();clear();if(modalReturn&&modalReturn.isConnected)modalReturn.focus({preventScroll:true})}
}
function open(id){
 if(S.modal===id){dismiss();return false}
 if(S.modal)dismiss()
 clear();S.modal=id
 modalReturn=document.activeElement;$(id).showModal()
 return true
}
function atlas(lift=false,key=''){
 if(open('atlas'))showMap(lift,key)
}
function openInfo(t='guide'){
 if(open('manual'))info(t)
}
function info(t){
 for(let id of screens)$(id).hidden=t!==id
 for(let tab of all('[data-info]'))active(tab,tab.dataset.info===t)
 document.querySelector('.scroll').scrollTop=0
 preferences()
}
function preferences(){
 for(let tab of all('[data-quality]'))active(tab,Number(tab.dataset.quality)===env.quality)
 for(let [id,v] of Object.entries({hints,lab:S.lab,bones:S.xray,motion:S.steady,audioToggle:enabled})){
   put(id,v?'開啟':'關閉');active($(id),!!v)
 }
 put('record','滑行 '+(S.meters/1000).toFixed(2)+' km，累計下降 '+fmt(S.vertical)+' m，最高時速 '+fmt(S.topSpeed)+' km/h。完成 '+S.done.size+' / 24 條雪道，搭過 '+S.rode.size+' / 12 條纜車。')
}
function weather(){
 const t=round(env.hour*60)
 put('time',timeFormat(t));put('clock',timeFormat(t))
 const temp=round(-8.8+Math.cos((env.hour-13)*.31)*5.26-(where().y-900)*.0059-env.snow*2.6)
 put('temp',(temp<0?'−':'')+abs(temp)+'°')
 decorate('weatherIcon',env.weather===0&&env.night>.4?'moon':climates[env.weather])
 if(S.modal!=='weather')return
 $('hour').value=t
 for(let k of['weather','clock','minute'])for(let b of all('[data-'+k+']'))active(b,Number(b.dataset[k])===(k==='minute'?t:env[k]))
 const tips=['壓雪紋路清晰，能見度佳。','薄雪覆上雪道，視野稍微變短。','積雪鬆軟，轉彎與滑行阻力會改變。','山霧籠罩，遠處的地形會隱入霧中。']
 put('weatherInfo',tips[env.weather]+(env.hour>16.92||env.hour<6.67?'夜間照明集中在山麓，推薦 H1。':'氣溫與光線依模擬時間、標高變化。'))
}
function pause(){
 S.paused=!S.paused;clear();S.until=0
}
function clear(){
 clearInput();held.clear();dragPad=null;$('pad').lastElementChild.style.transform=''
}
function reset(){clear();restart()}
function hide(){
 S.hide=!S.hide;$('hud').hidden=!!S.hide;$('show').hidden=!S.hide
}
async function sound(){
 const ok=await flipAudio()
 if(!ok)say('瀏覽器無法啟動聲音，請檢查音訊設定')
 decorate('sound',enabled?'sound':'mute');name('sound',enabled?'關閉環境音':'開啟環境音')
 preferences()
}
function fullState(){
 let large=!!(document.fullscreenElement||(document as any).webkitFullscreenElement)
 decorate('full',large?'small':'focus');name('full',large?'離開全螢幕':'全螢幕')
}
async function full(){
 try{
 let d:any=document,el:any=d.documentElement
 if(d.fullscreenElement||d.webkitFullscreenElement)await (d.exitFullscreen||d.webkitExitFullscreen).call(d)
 else if(el.requestFullscreen||el.webkitRequestFullscreen)await (el.requestFullscreen||el.webkitRequestFullscreen).call(el)
 else hide()
 }catch{say('此瀏覽器未提供全螢幕，按 H 可以隱藏介面。')}
 fullState()
}
function free(){
 if(S.mode!=='ski')return
 if(S.auto)guide()
 else {
   S.hold=S.ready=S.intro=S.paused=false;S.arrived='';S.rate=1
   let v=max(2.16,speed())
   Object.assign(S.state,{vx:sin(S.a)*v,vz:cos(S.a)*v,speedMs:v})
   say(onTouch()?'拖動左邊的搖桿轉彎':'A、D 轉彎，B 煞停',2.1)
 }
}
function turnCam(){
 if(S.mode==='walk'){
   S.a=wrap(S.a+PI);recenter()
 }else chooseView()
}
function add(i,t,f){context.push({i,t,f})}
function closeBy(){
 const n=S.door,st=S.station
 if(n?.dist<29)add('hotel','進入 '+n.no+' 號館',()=>enterHotel(n.no))
 if(st?.d<29)add('lift',(st.top?'回程 ':'搭乘 ')+st.k,()=>ride(st.k,st.top))
}
function arriveRun(){
 const n=S.door,st=S.station,p=S.p
 let hasN=n.dist<58
 if(hasN)add('hotel',n.no+' 號館',()=>enterHotel(n.no))
 let a=ids.filter(k=>k!==S.goal&&dist(p,paths[k].p[0])<93).sort((a,b)=>dist(p,paths[a].p[0])-dist(p,paths[b].p[0]))
 for(let k of a.slice(0,hasN?1:2))add('ski','接 '+k,()=>run(k,true,S.view))
 if(!st.top&&st.d<160&&st.d>14)add('walk','走到 '+st.k+' 站',()=>walkToStation(st.k))
 if(!context.length)add('map','選擇雪道',()=>atlas())
 if(!st.top&&st.d<182){
   go=()=>ride(st.k);btn('primaryGo','lift','搭乘 '+st.k+' 纜車')
 }else if(a.length){
   let k=a[0];go=()=>run(k,true,S.view);btn('primaryGo','play','滑向 '+k);context=context.filter(v=>v.t!=='接 '+k)
 }else{go=()=>atlas();btn('primaryGo','map','下一條雪道');context=[]}
 btn('auto','redo','再滑一次');secondary=()=>run(S.goal,true,S.view)
}
function walking(){
 const n=S.door,st=S.station,k=S.arrived,at=!!k&&lifts[k],journey=S.journey
 if(journey){
   btn('primaryGo','next','直接抵達');go=skipWalk
   btn('auto','pause','停止步行');secondary=()=>{S.journey=null;S.rate=1;S.walkSpeed=0;S.orbit=0;S.tilt=0}
 }else if(S.room){
   const far=local(S.p)[1]-hotel.room[2]>2.6
   btn('primaryGo',far?'window':'bed',far?'窗邊看雪':'看看客房');go=far?windowView:roomView
   btn('auto','back','回大廳');secondary=()=>lobby()
   add('hotel','前往雪場',()=>{lobby();exitHotel()})
 }else if(S.indoor){
   if(nearElevator(n)){
     btn('primaryGo','bed','前往客房');go=boardElevator
     btn('auto','ski','走向雪場');secondary=exitHotel
   }else{
     btn('primaryGo','ski','走向雪場');go=exitHotel
     btn('auto','bed','4 號館客房');secondary=roomView
   }
   for(const [key,name] of [['lockers','寄物櫃'],['desk','服務台'],['lift','電梯'],['cafe','休息區']]){
     if(S.hotspot===key||key==='lift'&&nearElevator(n))continue
     add('pin',name,()=>visitLobby(key))
   }
 }else if(at){
   let a=S.arrivedTop?at.next:[]
   if(a.length){
     btn('primaryGo','ski','滑 '+a[0]);go=()=>run(a[0])
     for(let t of a.slice(1))add('ski','滑 '+t,()=>run(t))
     if(k==='A'||k==='B'||k==='J')add('lift','轉乘 K',()=>ride('K'))
     btn('auto','lift','搭回山下');secondary=()=>ride(k,true)
   }else{
     btn('primaryGo','lift',k==='DG'?(S.arrivedTop?'返回苗場':'前往田代'):'搭回山上');go=()=>ride(k,S.arrivedTop)
     btn('auto','map','選擇雪道');secondary=()=>atlas()
     if(n.dist<106)add('hotel','走進飯店',()=>enterHotel(n.no))
     if(k==='DG'&&!S.arrivedTop)add('ski','滑 G2',()=>run('G2'))
   }
 }else if(n.dist<18.6&&n.dist<st.d+4&&abs(wrap(S.a-ha))<2.12){
   btn('primaryGo','hotel','進入飯店');go=()=>enterHotel(n.no)
   btn('auto','walk','走到 H 站');secondary=()=>walkToStation('H')
   for(let [u,no] of doors)if(no!==n.no)add('hotel',no+' 號館',()=>hotelFront(no))
 }else if(st.d<38){
   btn('primaryGo','lift',(st.top?'回程 ':'搭乘 ')+st.k+' 纜車');go=()=>ride(st.k,st.top)
   if(n.dist<36){btn('auto','hotel','進入飯店');secondary=()=>enterHotel(n.no)}
   else{btn('auto','ski','穿上雪板');secondary=switchMode}
   if(n.dist<48&&st.d>11.7)add('walk','走到 '+st.k+' 站',()=>walkToStation(st.k,st.top))
   if(n.dist<106&&st.k!=='H')add('walk','走到 H 站',()=>walkToStation('H'))
 }else{
   btn('primaryGo','ski','穿上雪板');go=switchMode
   if(n.dist<37){btn('auto','hotel','進入飯店');secondary=()=>enterHotel(n.no)}
   else{btn('auto','map','選擇雪道');secondary=()=>atlas()}
 }
}
function dock(){
 const r=S.ride,m=S.mode,l=S.state,n=S.door,walk=m==='walk',ski=m==='ski',j=S.journey
 let info=''
 context=[]
 btn('cam',walk?'flip':'camera',walk?'轉身':views[S.view],walk?'轉身 C':'切換視角 C')
 $('cam').hidden=!!j
 $('auto').classList.toggle('active',!!S.auto)
 $('rate').hidden=walk&&!j
 put('rate',S.rate+'×')
 if(r){
   btn('primaryGo','pause','暫停');go=pause
   btn('auto','next','直接到站');secondary=instantArrival
 }else if(walk){
   walking()
   if(j)info=j.name+'　'+fmt(j.q.len-j.t)+' m'
   else if(S.arrived)info='已抵達 '+(S.arrived==='DG'?(S.arrivedTop?'田代站':'苗場站'):S.arrived+(S.arrivedTop?' 山頂站':' 山麓站'))
 }else if(S.arrived==='run'){
    info=S.goal+' 完成　'+fmt(runs[S.goal].length)+' m';arriveRun()
 }else if(l.fallen){
    btn('primaryGo','walk','重新站穩');go=recover
    btn('auto','redo','回到起點');secondary=reset
    info='失去平衡，先站穩再出發'
 }else if(S.ready){
   btn('primaryGo','play','開始滑行','跟著雪道自動滑行');go=()=>guide(!S.startM&&dist(S.p,paths[S.goal].at(0))<.8)
   btn('auto','ski','自己滑','自由滑行，W 起步');secondary=free
 }else{
   if(S.hold){
     btn('primaryGo','play','繼續滑行');go=free
   }else{
     btn('primaryGo','pause','暫停');go=pause
   }
   btn('auto','ski',S.auto?'接手滑行':'自動帶滑','切換自動帶滑 G');secondary=()=>guide()
   if(!S.auto&&speed()<2.3)closeBy()
 }
 if(S.paused){
   btn('primaryGo','play','繼續');go=pause;info='已暫停'
 }
 $('statusLine').hidden=!info;if(info)put('statusLine',info)
 $('context').hidden=!context.length
 markup('context',context.map(({i,t},j)=>'<button data-action="'+j+'">'+icon(i)+t+'</button>').join(''))
 const keys=walk?[['W S','前後'],['A D','轉向'],['Q E','側移'],['T','互動']]:r?[['C','切換視角'],['T','到站'],['drag','環視']]:[['W','起步'],['A D','轉彎'],['S','減速'],['B','煞停'],['drag','環視']]
 $('keyHints').hidden=!hints
 if(hints)markup('keyHints',keys.map(([ks,t])=>'<span>'+(ks==='drag'?icon('move'):ks.split(' ').map(k=>'<kbd>'+k+'</kbd>').join(''))+t+'</span>').join(''))
 $('touch').hidden=!onTouch()||!!r||S.paused
 $('brake').dataset.key=walk?'KeyS':'KeyB';put('brake',walk?'後退':'煞車')
}
function gauges(){
 const r=S.ride,w=S.mode==='walk',n=S.door,m=S.state,a=S.station
 let k=r?.k||S.goal,g=0,label,detail,u='km/h',v=fmt(speed()*3.6),incl=round(m.terrain.slopeDeg)+'°'
 let ic='slope'
 if(r){
   g=3;label=r.l.name;detail=r.l.seats+' 人座 ・ '+fmt(r.l.length)+' m'
   incl=round(S.progress*100)+'%';ic='lift'
   $('seek').value=round(S.progress*1000)
   put('riding',k==='DG'?(r.dir===1?'前往田代':'返回苗場'):r.dir===1?'往山頂站':'往山麓站');put('left','約 '+hms((r.l.length-r.trav)/r.l.ms))
 }else if(w){
   let atHotel=(n.dist<36&&n.dist<a.d+5)||S.indoor
   label=S.room?'4 號館雙人房':S.indoor?n.no+' 號館大廳':atHotel?'王子飯店':S.arrived?lifts[S.arrived].name:a.d<37?a.k+' 纜車站':'苗場滑雪場'
   g=4;k=atHotel?'' :S.arrived||''
   detail=S.room?'Twin A ・ 雪場側':S.indoor?({lockers:'滑雪寄物櫃',desk:'服務台',lift:'客房電梯',cafe:'休息區'}[S.hotspot]||'苗場王子飯店'):atHotel?n.no+' 號館入口':'戶外步行'
   ic=atHotel?'hotel':'pin';incl=atHotel?S.room?'Twin A':n.no+'F':a.k+' · '+fmt(a.d)+' m'
   if(atHotel&&!S.room)incl=n.no+' 號館'
 }else{
   let near=S.hit
   if(!S.auto&&!S.ready&&!S.arrived&&near.d+9<paths[k].near(S.p).d&&near.d<25)k=near.k
   g=runs[k].g;label=runs[k].name;detail=grades[g]+(S.auto?' ・ 自動帶滑':S.ready?'':S.arrived?' ・ 抵達終點':' ・ 自由滑行')
 }
 $('badge').dataset.rank=g
 markup('badge',k?'<b>'+k+'</b>':icon(S.room?'bed':S.indoor?'hotel':'walk'))
 put('loc',label);$('loc').title=label;put('class',detail);put('speed',v);put('unit',u)
 $('readout').hidden=w
 put('alt',fmt(where().y)+' m');put('grade',incl);decorate('stat2',ic)
 $('timeline').hidden=!r
 $('trailProgress').hidden=!!r||S.progress===0||S.progress>=1
 if(!$('trailProgress').hidden)$('trailProgress').firstElementChild.style.width=(S.progress*100).toFixed(2)+'%'
 $('pressure').hidden=!S.lab||w||!!r
 if(!$('pressure').hidden&&S.pose){
  for(let k of ['left','right'] as const){
   let f=S.pose[k],s=k[0]
   drawFootMap($(s+'f'),f.pressure,{side:k,load:f.load});put(s+'p',(k==='left'?'左 ':'右 ')+round(100*f.load)+'%')
  }
  put('tech','立刃 '+round(m.effEdgeDeg||0)+'°　側滑 '+round(abs(m.skidDeg))+'°')
 }
}
export function updateHUD(t=now(),force=false){
 mixAudio()
 if(S.hide)return
 if(lastChange!==S.change){lastChange=S.change;force=true}
 weather();gauges();dock();miniMap(t,force)
 $('message').hidden=t>S.until||!S.msg
 if(!$('message').hidden)put('message',S.msg)
}

function keyboard(e){
 const k=e.code
 if(e.type==='keyup'){
   S.keys.delete(k)
   if(k==='Space')S.relax=.153
   return
 }
 if(e.metaKey||e.ctrlKey||e.altKey||e.isComposing)return
 if(S.modal){
   if(k==='Escape'||k==='KeyM'&&S.modal==='atlas'||k==='Slash'&&S.modal==='manual'){
     e.preventDefault();if(!e.repeat)dismiss()
   }
   return
 }
 if(k==='Escape'){if(S.hide)hide();else if(!document.fullscreenElement)pause();return}
 if(e.target.type==='range'&&(k.startsWith('Arrow')||k==='Home'||k==='End'))return
 if(e.target.tagName==='BUTTON'&&k==='Space'&&e.target.matches(':focus-visible'))return
 if(steer.has(k)){
   e.preventDefault()
   if(!e.repeat&&S.paused)pause()
   if(S.mode==='ski'&&S.state.fallen&&k==='KeyW')recover()
   S.keys.add(k)
 }else if(!e.repeat){
   const f=actionKeys.get(k)
   if(f){e.preventDefault();f();updateHUD()}
 }
}
function bindView(){
 const dragFactor=()=>clamp(3.5/min(innerHeight,innerWidth),.0034,.0086)
 const two=()=>{let [a,b]=[...held.values()];return max(16,dist(a,b))}
 canvas.onpointerdown=e=>{
   if(e.button>0)return
   canvas.setPointerCapture(e.pointerId);canvas.focus({preventScroll:true})
   held.set(e.pointerId,[e.clientX,e.clientY])
   if(held.size>1)zoomD=two()
   S.gesture=true
 }
 canvas.onpointermove=e=>{
   if(!held.has(e.pointerId))return
   let [x,y]=held.get(e.pointerId);held.set(e.pointerId,[e.clientX,e.clientY])
   if(held.size>1){let d=two();S.zoom=clamp(S.zoom*zoomD/d,.48,2.85);zoomD=d;return}
   const f=dragFactor(),dx=(e.clientX-x)*f,dy=(e.clientY-y)*f
   if(S.mode==='walk'&&!S.journey)S.a=wrap(S.a-dx)
   else S.orbit=wrap(S.orbit-dx)
   S.tilt=clamp(S.tilt-dy,-1.23,S.view===1?1.4:.72)
 }
 canvas.onpointerup=canvas.onpointercancel=e=>{held.delete(e.pointerId);S.gesture=!!held.size}
 canvas.onwheel=e=>{
   if(S.modal)return;e.preventDefault()
   S.zoom=clamp(S.zoom*Math.exp(e.deltaY*.00163),.48,2.85)
 }
 canvas.ondblclick=()=>{if(S.mode==='walk'&&!S.journey){S.tilt=0;S.zoom=1}else recenter()}
 canvas.oncontextmenu=e=>e.preventDefault()
 const pad=$('pad')
 function slide(e){
   if(e.pointerId!==dragPad)return
   let b=pad.getBoundingClientRect(),x=(e.clientX-b.left)/b.width-.5,y=(e.clientY-b.top)/b.height-.5
   let l=max(.355,hypot(x,y)),a=x/l,z=-y/l
   pad.lastElementChild.style.transform='translate('+(a*66)+'%,'+(-z*66)+'%)'
   S.turn=abs(a)<.11?0:a;S.push=abs(z)<.15?0:z
 }
 pad.onpointerdown=e=>{e.preventDefault();dragPad=e.pointerId;pad.setPointerCapture(e.pointerId);slide(e)}
 pad.onpointermove=slide
 pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{
   if(e.pointerId!==dragPad)return;dragPad=null;S.turn=S.push=0;pad.lastElementChild.style.transform=''
 }
 for(let b of all('#feet button')){
   let key
   b.onpointerdown=e=>{e.preventDefault();b.setPointerCapture(e.pointerId);key=b.dataset.key;S.keys.add(key)}
   b.onlostpointercapture=b.onpointerup=b.onpointercancel=e=>{if(key)S.keys.delete(key);key=null}
 }
}
export function setupUI(){
 icons();$('hud').hidden=false
 S.steady=matchMedia('(prefers-reduced-motion: reduce)').matches
 $('getData').href=URL.createObjectURL(new Blob([JSON.stringify({...catalog,license:'ODbL 1.0 https://opendatacommons.org/licenses/odbl/1-0/',source:'© OpenStreetMap contributors, GSI Japan elevation tiles, Naeba trail map. Coordinates in metres east and south relative to 138.78 E, 36.79 N.',valley:JSON.parse(new TextDecoder().decode(files['valley.json']))})],{type:'application/json'}))
 for(let dialog of all('dialog')){
   dialog.oncancel=e=>{e.preventDefault();dismiss()}
   dialog.onclick=e=>{
     if(e.target!==dialog)return
     const b=dialog.getBoundingClientRect()
     if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)dismiss()
   }
   dialog.querySelector('[data-close]').onclick=dismiss
 }
 on('map',()=>atlas());on('lift',()=>atlas(true));on('radar',()=>atlas(!!S.ride))
 createAtlas(dismiss)
 on('brand',home);on('hotel',()=>hotelFront(4))
 on('climate',()=>{open('weather');weather()})
 on('help',()=>openInfo());on('sound',sound);on('audioToggle',sound);on('full',full)
 for(let t of ['fullscreenchange','webkitfullscreenchange'])document.addEventListener(t,fullState)
 for(let b of all('[data-info]'))b.onclick=()=>info(b.dataset.info)
 for(let b of all('[data-minute]'))b.onclick=()=>{env.hour=+b.dataset.minute/60;weather()}
 for(let b of all('[data-weather]'))b.onclick=()=>{env.weather=+b.dataset.weather;weather()}
 for(let b of all('[data-clock]'))b.onclick=()=>{env.clock=+b.dataset.clock;weather()}
 for(let b of all('[data-quality]'))b.onclick=()=>{env.quality=+b.dataset.quality;env.perf=1;resize();terrainQuality();if(sharp)sharperShadows();if(hd.state==='skipped'&&env.quality>0){hd.state='idle';loadHD()}preferences()}
 $('hour').oninput=e=>{env.hour=Number(e.target.value)/60;weather()}
 $('seek').oninput=e=>{if(S.ride)rideSeek(Number(e.target.value)/1000)}
 $('seek').onchange=e=>e.target.blur()
 on('primaryGo',()=>{go?.();updateHUD()})
 on('auto',()=>{if(S.paused)pause();secondary?.();updateHUD()})
 on('cam',turnCam)
 on('context',e=>{
   let n=e.target.closest('button')?.dataset.action
   if(n!==undefined){if(S.paused)pause();context[n]?.f();updateHUD()}
 })
 on('rate',()=>{
   let a=S.ride?[1,4,12,30,60]:S.journey?[1,2,4,8]:[1,2,4,8]
   S.rate=a[(a.indexOf(S.rate)+1)%a.length]
   if(S.paused)pause()
   updateHUD()
 })
 on('reset',reset);on('clean',hide);on('show',hide)
 const pressure=()=>{S.lab=!S.lab;preferences()}
 const bones=()=>{S.xray=!S.xray;preferences()}
 on('lab',pressure);on('bones',bones);on('hints',()=>{hints=!hints;preferences()})
 on('motion',()=>{S.steady=!S.steady;preferences()})
 $('pressure').querySelector('button').onclick=pressure
 for(let [k,f] of Object.entries({
   KeyT:()=>{if(S.ride||S.journey||S.room||S.indoor||S.door?.dist<37||S.station?.d<33)take();else atlas(true)},
   KeyZ:switchMode,KeyM:()=>atlas(),KeyL:pressure,KeyX:bones,KeyP:pause,KeyG:()=>{if(S.mode==='ski')guide();else if(S.ride)instantArrival();else take()},
   KeyR:reset,KeyC:turnCam,KeyH:hide,Slash:()=>openInfo(),
   KeyO:()=>hotelFront(),KeyY:()=>{open('weather');weather()},KeyN:sound,
   Enter:()=>{if(document.activeElement instanceof HTMLButtonElement)document.activeElement.click();else go?.()}
 }))actionKeys.set(k,f)
 window.addEventListener('keydown',keyboard);window.addEventListener('keyup',keyboard)
 window.addEventListener('blur',clear)
 window.addEventListener('resize',()=>updateHUD(now(),true))
 document.addEventListener('visibilitychange',()=>{if(document.hidden){clear();if((S.auto||S.journey||S.ride||speed()>.05)&&!S.modal)S.paused=true}})
 document.addEventListener('click',e=>{if(e.detail>0)(e.target as any).closest('button')?.blur()})
 bindView();updateHUD(now(),true)
}
