import * as T from 'three'
import {createInitialPhysicsState,stepPhysics,defaultControlInput} from '../src/physics/engine'
import {dist,bearing,rad,clamp,hypot,sin,cos,atan2,PI,min,max,sqrt,abs,mix,wrap,smooth,round,v3,height,ground,slope,hotel,doors,ha,room,hotelXYZ,oy,local,toWorld,nearestDoor,paths,path2,closest,ids,runs,stations,nearest,cables,lifts,grades} from './data'
import {env} from './render'
import {nearTower} from './resort'
export const S:any={
 mode:'ski',goal:'H1',p:[0,0],a:PI/2,state:null,auto:null,ride:null,journey:null,room:false,indoor:false,view:0,orbit:0,tilt:0,zoom:1,rate:1,
 ready:true,paused:false,modal:'',hide:false,keys:new Set(),push:0,turn:0,look:0,gesture:false,clock:0,acc:0,manual:false,lab:false,xray:false,hold:true,fall:false,instant:true,phase:0,
 elapsed:0,progress:0,meters:0,vertical:0,topSpeed:0,done:new Set(),rode:new Set(),last:'',msg:'',until:0,presses:0,strap:false,reason:'',arrived:'',motion:0,staff:0,style:0,
 station:null,hit:null,guideCamera:false,previous:null,foot:0,walkSpeed:0,handed:0,peek:0
}
export const say=(m,t=2.7)=>{S.msg=m;S.until=performance.now()+1000*t}
export const events=new EventTarget()
export function emit(name:string){events.dispatchEvent(new Event(name))}
const V=()=>S.state?.speedMs||0
export const speed=()=>S.mode==='ride'?S.ride.vel:S.mode==='walk'?S.walkSpeed:V()
export function where(){
 if(S.ride)return S.ride.anchor.clone().add(v3(0,S.ride.l.cab?-3.95:-2.84,0))
 if(S.room)return v3(S.p[0],oy+room[1]+.015,S.p[1])
 const q=ground(S.p)
 const [u,v]=local(S.p)
 if(u>-158&&u<106&&v>-7&&v<18)q.y=mix(q.y,oy+.034,smooth(-7,-3.8,v))
 return q
}
function sample(x,z){
 const n=slope(x,z,2.35),h=hypot(n.x,n.z)
 const slopeDeg=Math.atan2(h,n.y)/rad,g=S.hit,k=g?.k||S.goal
 const on=!g||g.d<(runs[k]?.width||24)*.62||x>280&&z>-552&&z<158
 let groomed=on?clamp((['B2','B3','B4','A2','F2','F3','K2'].includes(k)?.43:.98)-env.snow*.34):.04
 return {height:height(x,z),normal:[n.x,n.y,n.z],slopeDeg,fallLine:[n.x*n.y/(h||1),-h,n.z*n.y/(h||1)],trail:on?['green','blue','black'][runs[k].g]:'offpiste',groomed,boundaryMargin:90}
}
const terrain:any={spawns:[],sample,bounds:{minX:-2270,maxX:763,minZ:-1535,maxZ:805}}
export function updateNear(){S.station=nearest(S.p);S.hit=closest(S.p);S.door=nearestDoor(S.p)}
export function recenter(){S.orbit=0;S.tilt=0;S.zoom=1;S.instant=true}
export function clearInput(){S.keys.clear();S.push=0;S.turn=0;S.look=0;S.gesture=false}
function initState(){
 const [x,z]=S.p,h=-S.a/rad
 updateNear()
 S.state={...createInitialPhysicsState(terrain),x,z,headingDeg:h,travelDeg:h,terrain:sample(x,z),time:S.elapsed}
 S.previous=null;S.foot=0;S.walkSpeed=0;S.acc=0;S.motion=0;S.hold=true;S.elapsedRun=0
}
function place(p,a,mode='walk',view=1){
 S.intro=false;S.mode=mode;S.startM=0;S.auto=S.ride=S.journey=null;S.indoor=S.room=false;S.hotspot=''
 S.p=p.slice();S.a=a;S.view=view;S.paused=false;S.ready=false;S.arrived='';S.rate=1;S.progress=0;S.until=0;S.pivot=false
 recenter();clearInput();initState()
 S.change=(S.change||0)+1
}
export function run(k,start=true,view=0){
 const q=paths[k]
 if(!q)return
 S.goal=k;place(q.at(0),q.heading(0,15),'ski',view);S.ready=!start
 S.startM=0;S.lastRun=k
 if(start)guide(true)
}
export function home(){
 run('H1',false)
 S.a=bearing(S.p,[406,-198]);S.state.headingDeg=-S.a/rad;S.state.travelDeg=-S.a/rad
 S.intro=true;S.until=0
}
export function restart(){
 if(S.ride){ride(S.ride.k,S.ride.dir<0);return}
 if(S.room)return roomView()
 if(S.indoor)return lobby(S.atHotel||4)
 if(S.mode==='walk'&&S.arrived&&S.arrived!=='run'){ride(S.arrived,!S.arrivedTop);instantArrival();return}
 if(S.mode==='walk')return hotelFront(S.atHotel||4)
 run(S.goal,false,S.view)
}
export function guide(initial=false){
 if(S.mode==='ride'){instantArrival();return}
 if(S.auto){S.auto=null;S.rate=1;S.hold=false;say('自由滑行');return}
 if(S.room||S.indoor){exitHotel();return}
 let k=S.goal,q=paths[k],near=q.near(S.p)
 if(!initial&&(near.d>runs[k].width*.65||near.m>q.len-6)){
    const hit=closest(S.p)
    if(hit.d<42&&hit.m<paths[hit.k].len-6){k=hit.k;q=paths[k];near=hit}
    else{run(k,true,S.view===1?1:0);return}
 }
 S.mode='ski';S.hold=false;S.paused=false;S.ready=false;S.arrived='';S.journey=null;S.intro=false;S.goal=k
 const info=getGuidance(k),track=info.q,s=initial?0:track.near(S.p).m
 const [x,z]=track.at(s),dx=S.p[0]-x,dz=S.p[1]-z
 S.auto={...info,k,t:s,start:s,dx,dz,join:clamp(12+2.3*hypot(dx,dz),19,82),velocity:max(2.35,min(15,V()))};S.progress=s/track.len
 S.startM=min(S.startM||s,s)
 if(!initial)say('自動帶滑中，按方向鍵就能接手')
}
export function chooseView(){
 S.view=(S.view+1)%4
 if(S.indoor||S.room)S.view=1
 recenter()
}
export function switchMode(){
 if(S.ride||S.indoor||S.room||S.arrived==='DG'&&S.arrivedTop)return
 const was=S.mode
 place(S.p,S.a,was==='ski'?'walk':'ski',was==='ski'?1:0)
 if(was==='walk'){S.goal=S.hit.k;S.ready=true;S.startM=S.hit.m}
 say(was==='ski'?'步行中，拖曳可以轉頭':'已穿上雙板，按 W 起步')
}
export function hotelFront(no=4){
 const [u]=doors.find(v=>v[1]===no)
 place(toWorld(u,-14),ha)
 S.goal='H1';S.last='hotel';S.atHotel=no
 S.tilt=.034
}
export function lobby(no=4){
 const [u]=doors.find(v=>v[1]===no)
 place(toWorld(u,5.47),ha)
 S.indoor=true;S.atHotel=no;S.last='lobby'
 S.tilt=.054
}
export function roomView(){
 place(toWorld(room[0]+1.03,room[2]+5.77),ha+PI+.206)
 S.room=true;S.indoor=true;S.atHotel=4;S.last='room';S.tilt=-.077
 emit('chime')
}
export function windowView(){
 place(toWorld(room[0]+.41,room[2]+1.25),ha+PI-.054)
 S.room=true;S.indoor=true;S.atHotel=4;S.last='window';S.tilt=.05
}
function walkPath(a,name,option=''){
 const wasInside=S.indoor
 let start=a[0],angle=bearing(start,a[1])
 if(S.mode!=='walk'||S.room)place(start,angle)
 S.indoor=wasInside;S.hotspot='';S.auto=S.ride=null;S.arrived='';S.view=1;S.mode='walk';S.rate=1;S.paused=false
 S.journey={q:path2(a,false),t:0,name,option};S.progress=0;S.ready=false
 S.a=angle;S.orbit=0;S.tilt=.065;S.until=0;clearInput();S.instant=true
}
export function enterHotel(no=0){
 if(S.room){lobby(4);return}
 if(S.indoor){exitHotel();return}
 let n=nearestDoor(S.p)
 if(!no)no=n.dist<89?n.no:4
 if(S.ride||n.no!==no||n.dist>86||n.v>0)hotelFront(no)
 const [u]=doors.find(v=>v[1]===no)
 n=nearestDoor(S.p)
 let way=[S.p]
 if(Math.abs(n.delta)>2)way.push(toWorld(u,-6.65))
 way.push(toWorld(u,-1.7),toWorld(u,2.4),toWorld(u,6.37))
 walkPath(way,'進入 '+no+' 號館','lobby');S.atHotel=no
}
const amenity={
 lockers:{du:-10.67,v:5.24,look:ha+PI,tilt:.059,name:'寄物櫃'},
 desk:{du:1.54,v:9.36,look:ha+.354,tilt:.089,name:'服務台'},
 lift:{du:7.74,v:10.02,look:ha,tilt:.147,name:'電梯'},
 cafe:{du:12.44,v:9.2,look:ha,tilt:-.059,name:'休息區'}
}
function corridor(n){
 const p=[S.p]
 if(n.v<5.95||n.v>7.89)p.push(toWorld(n.u+n.delta,6.62))
 return p
}
export function nearElevator(n=nearestDoor(S.p)){
 return S.indoor&&!S.room&&abs(n.delta-7.74)<1.47&&n.v>9.82
}
export function visitLobby(key){
 if(!S.indoor||S.room||S.journey||!amenity[key])return
 const n=nearestDoor(S.p),d=amenity[key],way=corridor(n)
 way.push(toWorld(n.u+d.du,6.62),toWorld(n.u+d.du,d.v))
 walkPath(way,'走向'+d.name,'amenity');S.journey.hotspot=key
}
export function boardElevator(){
 if(!nearElevator())return
 const n=nearestDoor(S.p)
 if(n.v>=14.65){roomView();return}
 walkPath([S.p,toWorld(n.u+7.74,14.75)],'搭電梯到 4 號館客房','upstairs')
}
export function exitHotel(){
 if(S.room){lobby();return}
 const n=nearestDoor(S.p)
 const p=abs(n.delta)>.7?corridor(n):[S.p]
 if(abs(n.delta)>.7)p.push(toWorld(n.u,6.62))
 p.push(toWorld(n.u,1.47),toWorld(n.u,-3.2),toWorld(n.u,-11.6))
 walkPath(p,'走向雪場','out')
}
export function walkToStation(k='H',top=false){
 const st=stations.find(v=>v.k===k&&v.top===top),c=cables[k]
 if(S.ride||S.room||S.indoor)return
 const near=dist(S.p,st.p)
 if(near>500){ride(k,top);return}
 let dest=[st.p[0]+sin(c.angle)*(st.top?9:-10),st.p[1]+cos(c.angle)*(st.top?9:-10)]
 const a=[S.p]
 if(S.p[0]>300&&st.p[0]>300&&abs(st.p[1]-S.p[1])>56){
    let m=Math.ceil(abs(st.p[1]-S.p[1])/36)
    for(let i=1;i<m;i++)a.push([min(323,mix(S.p[0],dest[0],i/m)),mix(S.p[1],dest[1],i/m)])
 }
 a.push(dest)
 walkPath(a,'前往 '+k+' 站','station');S.dest=st
}
export function ride(k='H',down=false){
 const l=cables[k];if(!l)return
 const start=down?l.len:0,dir=down?-1:1,anchor=l.at(start,dir)
 place([anchor.x,anchor.z],l.angle+(down?PI:0),'ride',1)
 S.ride={k,l,dir,anchor,pos:start,trav:0,vel:0,board:0,base:env.sim};S.last=k;S.progress=0;S.ready=false
 S.tilt=l.cab?-.086:-.164;S.intro=false
 emit('chime')
}
export function rideSeek(v){
 if(!S.ride)return
 const r=S.ride;r.trav=clamp(v)*r.l.len;r.board=3;r.vel=r.l.ms
 if(v>=1){instantArrival();return}
 ridePos()
}
function ridePos(){
 let r=S.ride;S.progress=r.trav/r.l.len;r.pos=r.dir>0?r.trav:r.l.len-r.trav
 r.l.at(r.pos,r.dir,r.anchor);S.p=[r.anchor.x,r.anchor.z]
}
// Side of the terminal open to passengers. Keep the first view clear of the bullwheel,
 // operator hut and the row of entry gates. Coordinates use the same survey grid as the lifts.
const unload={
 H:[[383,-223,401,-228],[68,-133,133,-106]],
 E:[[365,-103,407,-101],[-203,166,-146,142]],
 D:[[367,109,327,169],[-241,542,-164,532]],
 A:[[405,-79,379,-122],[-1187,139,-1094,90]],
 B:[[343,-368,299,-411],[-1706,-211,-1650,-126]],
 F:[[350,-325,365,-292],[-364,-282,-280,-301]],
 G:[[420,-508,446,-567],[-255,-442,-191,-417]],
 L:[[298,-1344,222,-1357],[-81,-1066,-15,-1072]],
 I:[[-691,-300,-614,-255],[-1247,108,-1151,130]],
 J:[[-1175,213,-1123,156],[-1576,303,-1495,273]],
 K:[[-1456,111,-1540,137],[-1938,39,-1961,-48]],
 DG:[[84,-1380,49,-1417],[-2800,-5863,-2765,-5797]]
}
export function instantArrival(){
 const r=S.ride;if(!r)return
 const {k,l,dir}=r,next=dir>0?l.next:[]
 const [x,z,tx,tz]=unload[k][Number(dir>0)]
 const end=[x,z]
 place(end,bearing(end,[tx,tz]));S.arrived=k;S.arrivedTop=dir>0;S.rode.add(k);S.goal=next[0]||S.hit.k;S.progress=1
 const delta=height(tx,tz)-height(x,z)
 S.last=k;S.tilt=clamp(.061+Math.atan2(delta,hypot(tx-x,tz-z))*.68,-.39,.25);S.from=r;emit('chime');emit('arrival')
}
export function take(){
 if(S.ride){instantArrival();return}
 if(S.journey){skipWalk();return}
 if(S.room){lobby(4);return}
 if(nearElevator()){boardElevator();return}
 if(S.indoor){exitHotel();return}
 let n=nearestDoor(S.p),st=nearest(S.p)
 if(n.dist<18&&(n.dist<st.d+2||n.dist<12&&abs(wrap(S.a-ha))<1.38))return enterHotel()
 if(st.d<33)return ride(st.k,st.top)
 if(n.dist<37)return enterHotel()
 if(S.mode==='ski')guide()
 else say('附近沒有車站。可從雪場圖選擇目的地。')
}
export function skipWalk(){
 let q=S.journey
 if(!q)return
 S.p=q.q.at(q.q.len);finishWalk(q)
}
function finishWalk(q){
 S.journey=null;S.walkSpeed=0;S.rate=1;S.progress=0;S.orbit=0
 if(q.option==='upstairs'){roomView();return}
 S.indoor=q.option==='lobby'||q.option==='amenity';S.a=q.q.heading(q.q.len,1);S.tilt=.058
 if(q.option==='amenity'){
    const info=amenity[q.hotspot]
    S.hotspot=q.hotspot;S.a=info.look;S.tilt=info.tilt
    if(q.hotspot==='lift')emit('chime')
 }
 if(q.option==='station'){
  S.a=bearing(S.p,S.dest.p);S.atStation=S.dest;S.last='station'
 }else if(q.option==='lobby'){S.a=ha;emit('chime')}
 else if(q.option==='out'){S.a=ha+PI;S.tilt=.23}
 updateNear()
}
function inAnnex(u,v){
  if(u<106||u>394||v>151)return false
  if(u<120)return v>0
  if(u<192)return v>2.6+.334*(u-114)
  if(u<250)return v>28+1.12*(u-192)
  return v>108
}
function resolveWalk(p){
 let [x,z]=p,[u,v]=local(p),n=nearestDoor(p)
 if(S.room){
    const a=u-room[0],b=v-room[2]
    if(abs(a)>1.298||b<.40||b>7.81||(a<.58&&b>5.45)||(a<.86&&b>2.48&&b<5.38)||(a<.794&&b<1.41)||(a>.876&&b<2.021)||(hypot(a+.316,b-1.66)<.52))return false
    return true
 }
 if(u>=-158.5&&u<=106.4&&v>-.53&&v<30){
   if(abs(n.delta)>1.33&&v<.52||u<-157.7||u>105.06||v>15.0)return false
   if(v>11.54&&abs(n.delta)<6.29)return false
   if(v>13.62&&abs(n.delta-7.74)<1.89&&abs(n.delta-7.74)>.92)return false
   if(v>11.73&&n.delta< -6.12&&n.delta> -8.94&&v<12.87)return false
   if(v<2.11&&n.delta< -6.6&&n.delta>-14.7)return false
   if(v<3.94&&n.delta>7.25&&n.delta<12.28)return false
   if(hypot(abs(n.delta)-5.97,v-3.83)<.65)return false
   if(v>10.4&&n.delta>9.1&&n.delta<15.9)return false
 }else if(S.indoor&&v>.5)return false
 if(v<0&&v>-3.6&&abs(n.delta)>5.77&&abs(n.delta)<10.2)return false
 if(x< -2280||x>764||z>801||z< -1525){
    if(z< -1525&&dist(p,cables.DG.line.at(-1).filter((_,i)=>i!==1))<44)return true
    return false
 }
 if(nearTower(p,.28))return false
 if(inAnnex(u,v))return false
 return true
}
function walk(dt,turn,push,shift){
 let j=S.journey
 if(j&&(turn||push)){S.journey=null;S.rate=1;j=null;S.walkSpeed=0}
 if(j){
    let v=j.option==='station'?3.36:2.34
    j.t=min(j.q.len,j.t+dt*v);S.progress=j.t/j.q.len
    S.a+=wrap(j.q.heading(j.t,1.78)-S.a)*min(1,dt*7.4)
    S.p=j.q.at(j.t);S.walkSpeed=v
    if(j.t>=j.q.len)finishWalk(j)
 }else{
    S.a=wrap(S.a-turn*dt*(S.room?1.62:1.98))
    const strafe=+S.keys.has('KeyE')- +S.keys.has('KeyQ')
    let v=(S.room?1.26:S.indoor?2.41:2.74)*(shift?1.82:1),a=S.a
    let dx=(sin(a)*push-cos(a)*strafe)*v*dt,dz=(cos(a)*push+sin(a)*strafe)*v*dt
    if(abs(dx)+abs(dz)>.000001){
      S.hotspot=''
      let options=[[dx,dz],[dx,0],[0,dz]]
      let cur=S.p
      for(let [ux,uz]of options){
        if(ux===0&&uz===0)continue
        let fresh=[cur[0]+ux,cur[1]+uz];if(resolveWalk(fresh)){S.p=fresh;break}
      }
      S.walkSpeed=dist(cur,S.p)/dt;if(!(S.arrived==='DG'&&S.arrivedTop))S.arrived=''
    }else S.walkSpeed=0
 }
 if(!S.room){
  const [u,v]=local(S.p)
  S.indoor=u>-158&&u<106&&v>0&&v<17.2
  if(S.indoor)S.atHotel=nearestDoor(S.p).no
 }
 S.foot+=S.walkSpeed*dt
}
function onFinish(k){
 const view=S.view
 S.done.add(k);S.last=k;S.goal=k;S.rate=1;S.auto=null;S.journey=null
 S.hold=true;S.ready=false;S.progress=1;S.arrived='run';S.intro=false
 initState();emit('runEnd')
}
// Smoothed centre lines, alternating carving arcs and curvature-limited approach speeds.
const guideCache=new Map()
function getGuidance(k){
 if(guideCache.has(k))return guideCache.get(k)
 const c=paths[k],width=runs[k].width,grade=runs[k].g,cap=k==='F3'?8.41:[9.35,12.96,15.45][grade]
 const steps=Math.ceil(c.len/.72),pts=[],amp=min(width*.108,3.45)
 for(let i=0;i<=steps;i++){
    let t=i*c.len/steps,[x,z]=c.at(t),a=c.heading(t,7)
    const bend=abs(wrap(c.heading(t+8,8)-c.heading(t-8,8)))
    const off=sin(t*.102)*amp*smooth(0,19,t)*smooth(c.len,c.len-19,t)*(1-.96*smooth(.26,1.14,bend))
    pts.push([x+cos(a)*off,z-sin(a)*off])
 }
 const sm=pts.map((v,i)=>{
   if(i===0||i===steps)return v
   let x=0,z=0,total=0
   for(let j=-8;j<=8;j++){
      let f=Math.exp(-j*j/18),p=pts[i+j]||[v[0]*2-pts[i-j][0],v[1]*2-pts[i-j][1]]
      x+=p[0]*f;z+=p[1]*f;total+=f
   }
   return [x/total,z/total]
 })
 const q=path2(sm),limits=new Float32Array(Math.ceil(q.len)+1)
 for(let i=0;i<limits.length;i++){
    const bend=abs(wrap(q.heading(i+2,2)-q.heading(i-2,2)))*.25
    limits[i]=clamp(min(sqrt((3.4+grade*.75)/max(bend,.0001)),1.12/max(bend,.01)),1.8,cap)
 }
 limits[limits.length-1]=.67
 for(let i=limits.length-2;i>=0;i--)limits[i]=min(limits[i],sqrt(limits[i+1]**2+4.6))
 const info={q,cap,limits}
 guideCache.set(k,info);return info
}
function guideStep(dt,input){
 const g=S.auto,{q,k,limits,cap}=g
 const old=S.p,n=S.state.terrain,remain=q.len-g.t
 let target=min(clamp(3.31+n.slopeDeg*.536,5.3,cap),limits[Math.floor(g.t)])*(1-env.snow*.163)
 g.velocity+=clamp(target-g.velocity,-dt*4,dt*(1.16+3.2*sin(n.slopeDeg*rad)))
 g.t=min(q.len,g.t+g.velocity*dt);S.progress=g.t/q.len
 function line(t){
   let b=q.at(t)
   const f=1-smooth(g.start,g.start+g.join,t)
   return [b[0]+g.dx*f,b[1]+g.dz*f]
 }
 let p=line(g.t),gap=clamp(1+g.velocity*.19,1.42,3.55),a=bearing(line(max(g.t-gap*.77,g.start)),line(g.t+gap)),dA=wrap(a-S.a)
 const da=clamp(dA*min(1,dt*8.31),-dt*1.54,dt*1.54)
 input.edgeInput=clamp(-dA*5.26,-.81,.81)
 input.rotaryInput=clamp(-dA*1.22,-.47,.47);input.flexInput=.126+.37*abs(sin(g.t*.102))
 if(k==='F3')input.flexInput=clamp(.42+.36*sin((S.p[0]+266)*1.167),.01,.87)
 input.foreAftInput=.16;input.wedgeTargetDeg=remain<12?30*clamp(1-remain/12):0
 S.state=stepPhysics(S.state,input,terrain,dt)
 S.a=wrap(S.a+da);S.p=p
 let v=min(cap*1.17,hypot(dist(old,p),height(old[0],old[1])-height(p[0],p[1]))/dt)
 Object.assign(S.state,{x:p[0],z:p[1],headingDeg:-S.a/rad,travelDeg:-S.a/rad,yawRateDeg:-da/dt/rad,speedMs:v,vx:sin(S.a)*v,vz:cos(S.a)*v,terrain:sample(p[0],p[1]),fallen:false})
 if(g.t>=q.len)onFinish(k)
}
function freeStep(dt,input,push,turn,brake){
 if(push>0||turn!==0||input.rotaryInput||input.polePlantTrigger){S.ready=false;S.hold=false;S.intro=false;S.arrived=''}
 if(brake&&V()<1.8){S.hold=true;Object.assign(S.state,{vx:0,vz:0,speedMs:0,yawRateDeg:0})}
 if(S.hold)return
 let old=S.p
 let st=stepPhysics(S.state,input,terrain,dt)
 if(brake||push<0){
    const decel=(brake?9.7:5.1)*dt,k=clamp(1-decel/max(.001,st.speedMs))
    st.speedMs*=k;st.vx*=k;st.vz*=k
    if(st.speedMs<.56){S.hold=true;st.speedMs=st.vx=st.vz=0}
 }
 if(!Number.isFinite(st.x+st.z))return restart()
 S.a=-st.headingDeg*rad
 let next=[st.x,st.z],n=nearestDoor(next)
 if(n.v>-5.7&&n.u+n.delta>-158&&n.u+n.delta<106&&n.v<24){
   place(old,ha);say('已卸下雪板，步行靠近入口即可進門');return
 }
 if(nearTower(next,.38)||inAnnex(n.u+n.delta,n.v)){
   place(old,S.a,'ski',S.view);say('已在障礙物前停下，可換方向或按 G 帶滑');return
 }
 S.state=st;S.p=next
 let q=paths[S.goal],hit=q.near(next);S.progress=hit.m/q.len
 if(hit.d<26&&q.len-hit.m<3.8&&S.startM<q.len-15)onFinish(S.goal)
}
export function recover(){
 if(S.mode==='ski'){initState();S.hold=true;S.paused=false;S.ready=true;S.auto=null;say('已站穩，按 W 起步')}
}
export function step(dt){
 S.elapsed+=dt;env.sim+=dt;S.staff++
 if(env.clock)env.hour=6+((env.hour-6+dt*env.clock/3600)%14.5+14.5)%14.5
 const key=k=>+S.keys.has(k)
 const turn=clamp(key('ArrowRight')+key('KeyD')-key('ArrowLeft')-key('KeyA')+S.turn,-1,1)
 const push=clamp(key('ArrowUp')+key('KeyW')-key('ArrowDown')-key('KeyS')+S.push,-1,1)
 const shift=!!(key('ShiftLeft')||key('ShiftRight')),brake=key('KeyB')||shift&&push<0
 if(S.ride){
    let r=S.ride;r.board+=dt;r.vel=r.l.ms*max(.19,smooth(0,3.1,r.board))*max(.26,smooth(0,6,r.l.len-r.trav))
    r.trav=min(r.l.len,r.trav+r.vel*dt);ridePos()
    if(r.trav>=r.l.len)instantArrival()
 }else if(S.mode==='walk')walk(dt,turn,push,shift)
 else{
    const wedge=key('KeyV')||key('BracketRight')
    if(S.auto&&(turn||push||brake||wedge||key('KeyE')||key('KeyQ')||key('Space')||key('KeyF'))){
      S.auto=null;S.rate=1;S.hold=false;say('已接手滑行',1.6)
    }
    const input=defaultControlInput()
    input.edgeInput=shift?0:turn
    input.rotaryInput=clamp(key('KeyE')-key('KeyQ')+(shift?turn:turn*(V()<3?.72:.114)),-1,1)
    input.wedgeTargetDeg=wedge?35:push<0?32:0;input.hockeyBrakeHeld=!!brake
    input.flexInput=key('Space')?.84:S.relax>0?-.86:0;S.relax=(S.relax||0)-dt
    input.foreAftInput=push;input.polePlantTrigger=!!key('KeyF')||push>0&&V()<4.5
    let old=S.p
    if(S.auto)guideStep(dt,input);else freeStep(dt,input,push,turn,brake)
    const d=dist(old,S.p)
    if(d>0&&d<4){const drop=height(old[0],old[1])-height(S.p[0],S.p[1]);S.meters+=hypot(d,drop);S.vertical+=max(0,drop);S.topSpeed=max(S.topSpeed,V()*3.6);S.elapsedRun+=dt;emit('track')}
 }
 if(S.staff%7===0)updateNear()
}
