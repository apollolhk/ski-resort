import * as T from 'three'
import {interior} from './interior'
import {v3,C,dist,hypot,height,ground,slope,meshes,rng,paths,clamp,abs,sin,cos,PI,pow,max,min,floor,mix,round,ha,oy,hotelXYZ,doors,room,nearestDoor,local,runs,lifts,cables,codes,ids,color,lampList,valley,rad,smooth,stations,wrap} from './data'
import {env,scene,camera,surface,object,batch,finishBatch,matrix,patched,U} from './render'
const materials=new Map(),sprites=[],rect=new T.PlaneGeometry(),boxGeo=new T.BoxGeometry(),rodGeo=new T.CylinderGeometry(1,1,1,12),up=v3(0,1,0)
const rand=rng(3417),parts=[],towers=[],stations3=[],labels=[],lod=[],movable:Record<string,T.Object3D>={},chairs:Record<string,T.InstancedMesh[]>={},fleet=[],people=[],hinges=[],elevators=[],personnel=[],lamps=[],occluders=[]
const visibleSet=new T.Frustum(),projView=new T.Matrix4(),unitBounds=new T.Sphere()
function inFrame(center,radius){
 unitBounds.center.copy(center);unitBounds.radius=radius
 return visibleSet.intersectsSphere(unitBounds)
}
const M4=new T.Matrix4(),q4=new T.Quaternion(),axis=new T.Vector3(),aroot=new T.Group()
export const hazards:any[]=[]
let building,hall,suite,doorRef,hotelSigns,visitors,peopleTime=0
const typ='system-ui, "PingFang TC",sans-serif'
export function getMat(c){
 if(!materials.has(c))materials.set(c,new T.MeshLambertMaterial({color:c}))
 return materials.get(c)
}
function piece(type,pos,sx,sy,sz,tint,ry=0,rx=0,rz=0,extra=0,mat=null){
 let mtx=mat||matrix(pos,ry,sx,sy,sz,rx,rz)
 parts.push({type,mtx:mtx.clone(),tint,extra})
}
function block(p,w,h,d,c,angle=0,tag=0,rx=0,rz=0){piece(0,p,w,h,d,c,angle,rx,rz,tag)}
function line(a,b,r,c,tag=0){
 let span=axis.subVectors(b,a),d=span.length()
 if(d<.001)return
 q4.setFromUnitVectors(up,span.normalize());M4.compose(a.clone().lerp(b,.5),q4,v3(r,d,r))
 piece(1,null,1,1,1,c,0,0,0,tag,M4)
}
function flush(name,cast=true){
 const group=new T.Group();group.name=name;scene.add(group)
 for(let kind of [0,1]){
  const buckets=new Map()
  for(let p of parts)if(p.type===kind){
    const m=p.mtx.elements
    const id=floor(m[12]/378)+floor(m[14]/378)*512
    if(!buckets.has(id))buckets.set(id,[])
    buckets.get(id).push(p)
  }
  for(const a of buckets.values()){
  const g=(kind?rodGeo:boxGeo).clone(),count=g.attributes.position.count
  g.setAttribute('surface',new T.InstancedBufferAttribute(new Uint8Array(a.map(p=>p.extra)),1))
  g.setAttribute('color',new T.BufferAttribute(new Float32Array(count*3).fill(1),3))
  const mesh=new T.InstancedMesh(g,surface,a.length)
  for(let i=0;i<a.length;i++){mesh.setMatrixAt(i,a[i].mtx);mesh.setColorAt(i,C(a[i].tint))}
  mesh.castShadow=cast;mesh.receiveShadow=true;mesh.computeBoundingSphere();group.add(mesh)
  }
 }
 parts.length=0;return group
}
function boardTexture(title,subtitle,hex,ratio,{hno='',angle=0,align='center',light=false,icon='',side=false}={}){
 let canvas=document.createElement('canvas');canvas.width=1024;canvas.height=round(1024/ratio)
 const g=canvas.getContext('2d'),w=canvas.width,h=canvas.height
 if(hex){g.fillStyle=hex;g.fillRect(0,0,w,h)}
 g.textBaseline='middle';g.textAlign='center';g.fillStyle=light?'#153145':'#fff'
 let start=hno?h*.92:0
 if(hno){g.fillStyle='rgba(255,255,255,.985)';g.beginPath();if(side){g.moveTo(.19*h,.5*h);g.lineTo(.491*h,.16*h);g.lineTo(.82*h,.5*h);g.lineTo(.491*h,.84*h);g.closePath()}else if(hex==='#08845e'){g.arc(.482*h,.5*h,.358*h,0,Math.PI*2)}else g.roundRect(.13*h,.15*h,.70*h,.7*h,.06*h)
 g.fill();g.fillStyle=hex;g.font='800 '+h*.34+'px "Barlow Condensed", '+typ;g.fillText(hno,.482*h,.525*h,.56*h);g.fillStyle='#fff'}
 let avail=w-start-((icon?.length||0)>0?h*.62:0)
 g.font='700 '+h*(subtitle?.length ? .405 : .563)+'px '+typ
 g.fillText(title,start+avail*.5,subtitle?.length?h*.355:h*.495,avail*.926)
 if(subtitle){g.font='500 '+h*.204+'px '+typ;g.fillStyle='#e3edf2';g.fillText(subtitle,start+avail*.5,h*.758,avail*.924)}
 if(icon){g.save();g.translate(w-h*.35,h*.5);g.rotate(angle);g.strokeStyle='#fff';g.lineWidth=.06*h;g.lineCap='round';g.beginPath();g.moveTo(-h*.18,0);g.lineTo(h*.18,0);g.moveTo(.01*h,-.17*h);g.lineTo(h*.18,0);g.lineTo(.01*h,.17*h);g.stroke();g.restore()}
 let tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=4
 return tex
}
function label(p,yaw,w,h,text,sub,bg,range,opt={}){
 let map=boardTexture(text,sub,bg,w/h,opt)
 let plane=new T.Mesh(rect,new T.MeshBasicMaterial({map,transparent:!bg,side:T.FrontSide,alphaTest:bg?0:.075,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}))
 plane.position.copy(p);plane.scale.set(w,h,1);plane.rotation.y=yaw;scene.add(plane)
 labels.push({o:plane,r:range});return plane
}
function hotelWorld(){
 building=object('Prince',hotelXYZ(0,0,0),ha)
 hall=object('concourse',hotelXYZ(0,0,0),ha,scene,interior('concourse'),false);suite=object('twin',hotelXYZ(room[0],room[1],room[2]),ha,scene,interior('twin'),false)
 const glass=new T.MeshPhysicalMaterial({color:0xa4cadc,transparent:true,opacity:.19,metalness:.15,roughness:.12,side:T.DoubleSide,depthWrite:false})
 for(let [u,no] of doors){
  for(let dir of [-1,1]){
   const d=object('door',hotelXYZ(u+dir*.82,.02,-.09),ha)
   const gl=new T.Mesh(rect,glass);gl.scale.set(1.54,1.66,1);gl.position.set(0,1.88,.01);d.add(gl)
   hinges.push({u,no,dir,d,slide:0})
   const e=object('elevator',hotelXYZ(u+7.74+dir*.556,.03,14.226),ha)
   elevators.push({u,dir,e,slide:0})
   const a=ha+PI-dir*.075,s=object('staff'+((no+(dir>0?1:0))%3),hotelXYZ(u+dir*3.26-dir*.631,.042,13.532),a)
   personnel.push({u,a,s,phase:no*1.343+dir})
   const rack=object('rack',hotelXYZ(u+dir*8,.04,-2.63),ha)
   lod.push([rack,180])
   for(let i=0;i<2;i++){
    let pos=hotelXYZ(u+dir*(5.59+i*4.19),0,-5.3)
    block(pos.clone().add(v3(0,.45,0)),.13,1.1,.13,0x414a4a,ha,2)
    block(pos.clone().add(v3(0,1.036,0)),.149,.168,.149,0xffe2a2,ha,4)
   }
  }
  label(hotelXYZ(u,3.59,-5.308),ha+PI,8.8,.736,'NAEBA   PRINCE   HOTEL      /      '+no+' 号館','','#202e35',148)
  label(hotelXYZ(u,2.987,-.21),ha+PI,3.187,.567,'スキー出入口   ·   '+no+' 號館','','#203139',55)
  label(hotelXYZ(u,3.165,.447),ha,5.2,.592,'雪場出口    SKI SLOPES    /    '+no+' 号館','','#33464a',47)
  label(hotelXYZ(u,2.64,15.435),ha+PI,7.79,1.51,no===4?'Naeba Prince Hotel':no===3?'Naeba Ski School':'Ski Rental',no===4?'フロント    •    RECEPTION':no===3?'苗場スキースクール    /    3':'スキーレンタル    /    '+no,'#304447',52)
  label(hotelXYZ(u-10.67,2.882,1.361),ha,5.74,.574,'スキーロッカー       SKI LOCKERS','','#203540',39)
  label(hotelXYZ(u+7.74,3.139,13.847),ha+PI,2.48,.451,'客室   /   ELEVATOR','','#263337',42)
  const plate=hotelXYZ(u+4.13,1.84,-.343)
  label(plate,ha+PI,1.69,1.17,'  '+no+'  ', 'BUILDING','#213949',65)
 }
 label(hotelXYZ(-5,43.35,4.98),ha+PI,30,3.47,'Naeba Prince Hotel','',null,900)
 label(hotelXYZ(30,28.68,.987),ha+PI,4.95,2.52,'6','', '#2e4958',275)
 label(hotelXYZ(275,-7.71,111.12),ha+.08+PI,17.7,1.53,'NAEBA     /     SKI CENTER','', '#274968',375)
 flush('Prince Hotel · pathway lights')
}
export const nearTower=(p,r=.7)=>occluders.some(t=>(p[0]-t[0])**2+(p[1]-t[1])**2<(t[2]+r)**2)
function ropes(){
 const carKinds=['pair','quad','hood','A','B','DG']
 for(let k of carKinds){
    movable[k]=object('car'+k);movable[k].visible=false
    if(['A','B','DG','hood'].includes(k)){movable[k+'in']=object('inside'+k);movable[k+'in'].visible=false}
    chairs[k]=[batch('car'+k,120,true),batch('low'+k,300)]
 }
 movable.rider=object('seated0');movable.rider.visible=false
 for(let i=0;i<3;i++)chairs['seated'+i]=[batch('seated'+i,85,true)]
 for(let k of codes){
   const l=cables[k],{p,angle,offset,kind,len,cab}=l,dir=v3(sin(angle),0,cos(angle)),across=v3(cos(angle),0,-sin(angle))
   let color=0x303a41
   for(let sign of [-1,1]){
     let temp=[]
     for(let i=0;i<p.length;i+=2)temp.push(p[i].clone().addScaledVector(offset,sign))
     temp.push(p.at(-1).clone().addScaledVector(offset,sign))
     for(let i=1;i<temp.length;i++)line(temp[i-1],temp[i],.032,color)
     let cord=new T.Line(new T.BufferGeometry().setFromPoints(temp),new T.LineBasicMaterial({color,transparent:true,opacity:.65}))
     cord.name=k+' · tension';scene.add(cord)
     if(cab){
       let extra=temp.map(e=>e.clone().addScaledVector(offset,-sign*.3).add(v3(0,1.72,0)))
       const c=new T.Line(new T.BufferGeometry().setFromPoints(extra),cord.material);scene.add(c)
     }
   }
   flush(k+' · cables',false)
   for(let j=0;j<l.supports.length;j++){
     const [x,y,z,h]=l.supports[j],v=v3(x,y,z)
     if(j===0||j===l.supports.length-1){
       hazards.push({k:'station '+k,x,z,r:cab?4.5:3.65})
       let flip=j!==0,rot=angle+(flip?PI:0),towards=dir.clone().multiplyScalar(flip?-1:1)
       const station=object('station'+Number(cab),v,rot)
       stations3.push(station)
       for(let sign of [-1,1]){
        let pos=v.clone().addScaledVector(towards,(cab?8.88:4.7)*sign).add(v3(0,.54,0))
        let a=rot+(sign<0?PI:0)
        label(pos,a,cab?7.16:5.31,cab?1.18:1.16,l.name,flip?'山頂駅   /   TOP':'乗り場   /   BOARDING','#114565',280,{hno:k})
       }
       if(!flip){
        const center=v.clone().addScaledVector(towards,-(cab?12.4:8.4));center.y=height(center.x,center.z)
        for(let i=-2;i<=2;i++){
          let o=center.clone().addScaledVector(across,i*1.4);o.y=height(o.x,o.z)
          block(o.clone().add(v3(0,.55,0)),.25,1.15,.68,0x607583,angle,2)
          block(o.clone().add(v3(0,1.19,0)),.28,.19,.69,0x183947,angle,2)
          block(o.clone().add(v3(0,1.29,0)),.20,.015,.25,0x88ffce,angle,4)
          if(i<2)line(o.clone().add(v3(0,.88,0)),o.clone().add(v3(0,.88,0)).addScaledVector(across,.91),.025,0x7c8c94)
        }
       }
       continue
     }
     const fwd=l.supports[j+1],prev=l.supports[j-1]
     const pitch=-Math.atan2(fwd[1]-prev[1],hypot(fwd[0]-prev[0],fwd[2]-prev[2]))
     towers.push({v,angle,pitch,cab:Number(cab),h:y-h+1.1})
     occluders.push([x,z,.57]);hazards.push({k:'tower '+k,x,z,r:.8})
     const stem=v3(x,h,z)
     piece(1,stem.clone().add(v3(0,.78,0)),.57,2.5,.57,0xe95122,0,0,0)
     piece(1,stem.clone().add(v3(0,1.71,0)),.59,.187,.59,0xffac22)
     piece(1,stem.clone().add(v3(0,.046,0)),.85,.25,.85,0xe9edf1)
   }
   const n=Math.ceil(len/(cab?64:l.seats===2?19:31))
   for(let i=0;i<2*n;i++)fleet.push({k,l,start:(i+.3)*len/n,busy:i%4!==0,seeds:[i%3,(i+2)%3],delay:i%4})
 }
 flush('Gate readers, safety wraps')
 for(let id of ['tower','stem','sheave0','sheave1','smallSheave0','smallSheave1'])chairs[id]=[batch(id,220,!id.startsWith('small')&&id!=='stem')]
}
function liftMotion(S){
 for(let pair of Object.values(chairs))for(let o of pair)o.count=0
 const eye=camera.position
 for(let o of Object.values(movable))o.visible=false
 const ride=S.ride
 if(ride){
  const l=ride.l,interior=S.view===1&&(l.cab||l.kind==='hood')
  let car=movable[l.kind+(interior?'in':'')]
  car.visible=true;car.position.copy(ride.anchor);car.rotation.y=S.a
  if(!l.cab&&S.view!==1){
    const rider=movable.rider
    rider.visible=true;rider.position.copy(ride.anchor)
    rider.position.addScaledVector(v3(cos(S.a),0,-sin(S.a)),.285)
    rider.rotation.y=S.a
  }
 }
 for(let obj of stations3)obj.visible=eye.distanceToSquared(obj.position)<2550000
 for(let {v,angle,pitch,cab,h}of towers){
  let d=eye.distanceToSquared(v);if(d>3400000||d>7200&&!inFrame(v,h+9))continue
  let low=d>45900
  const stem=chairs[low?'stem':'tower'][0],sheave=chairs[(low?'smallSheave':'sheave')+cab][0]
  stem.setMatrixAt(stem.count++,matrix(v,angle,1,h,1));sheave.setMatrixAt(sheave.count++,matrix(v,angle,1,1,1,pitch))
 }
 const pos=new T.Vector3(),seat=new T.Vector3()
 for(let {k,l,start,busy,seeds,delay} of fleet){
  let t=(start+env.sim*l.ms)%(l.len*2),dir=t>l.len?-1:1,dist=dir===1?t:l.len*2-t
  l.at(dist,dir,pos)
  let d=pos.distanceToSquared(eye)
  if(d>min(986000,2.3/scene.fog.density**2)||d>4600&&!inFrame(pos,6)||d<3.1||ride?.k===k&&pos.distanceToSquared(ride.anchor)<(dir===ride.dir?105:3))continue
  let type=l.kind,a=l.angle+(dir<0?PI:0),o=chairs[type][d>21000?1:0]
  o.setMatrixAt(o.count++,matrix(pos,a,1,1,1,0,.011*sin(t*.17)))
  if(!l.cab&&busy&&dir===1&&d<147000){
    for(let i=0;i<(delay===1?1:2);i++){
     const q=chairs['seated'+seeds[i]][0];if(q.count>=85)continue
     let diff=(i-.5)*.568
     seat.copy(pos);seat.x+=cos(a)*diff;seat.z-=sin(a)*diff
     q.setMatrixAt(q.count++,matrix(seat,a))
    }
  }
 }
 for(let pair of Object.values(chairs))for(let o of pair)finishBatch(o)
}
export function surroundings(S,dt){
 visibleSet.setFromProjectionMatrix(projView.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
 const n=nearestDoor(S.p),indoors=S.room||S.indoor
 hall.visible=abs(n.v)<75&&S.mode!=='ride'&&!S.room
 suite.visible=!!S.room
 for(let e of hinges){
    let t=Math.abs(e.u-n.u)<.1&&Math.abs(n.delta)<3.28&&abs(n.v)<4.72&&!S.room?1:0
    e.slide=mix(e.slide,t,1-Math.exp(-dt*6.3))
    e.d.position.copy(hotelXYZ(e.u+e.dir*(.819+e.slide*1.52),.021,-.09));e.d.visible=hall.visible
 }
 for(let door of elevators){
    const {u,dir,e}=door
    e.visible=hall.visible
    if(!e.visible)continue
    const open=abs(n.u-u)<.01&&abs(n.delta-7.74)<1.52&&n.v>9.64&&n.v<15.74&&indoors
    door.slide=mix(door.slide,open?1:0,1-Math.exp(-dt*4.6))
    e.position.copy(hotelXYZ(u+7.74+dir*.556*(1+door.slide),.03,14.226))
    e.scale.x=max(.012,1-door.slide)
    if(door.slide>.989)e.visible=false
 }
 for(let {u,a,s,phase} of personnel){
    s.visible=hall.visible&&abs(n.u-u)<70
    if(s.visible)s.rotation.y=a+.075*sin(env.sim*1.346+phase)+.12*sin(env.sim*.66+phase)
 }
 for(let {o,r}of labels)o.visible=camera.position.distanceToSquared(o.position)<r*r
 for(let [o,d]of lod)o.visible=camera.position.distanceToSquared(o.position)<d*d
 for(let l of lamps){l.visible=env.night>.01&&camera.position.distanceToSquared(l.position)<980000;l.material.opacity=.72*env.night}
 liftMotion(S);crowd(S)
}
function valleyScene(){
 const white=0xe5ecf3,wall=[0xc3beb8,0xbbb7ac,0xb7b7b5,0x8a8177,0xccd0c8],blue=0x405265
 for(let [x,z,w,d,h,yaw]of valley.town){
    let pad=3
    for(let a of [-1,1])for(let b of [-1,1]){
      let cx=x+.5*(a*w*cos(yaw)-b*d*sin(yaw)),cz=z+.5*(a*w*sin(yaw)+b*d*cos(yaw))
      pad=max(pad,(height(x,z)-height(cx,cz)+1)*.5)
    }
    let y=height(x,z)
    if(h>21){h*=.69+rand()*.24}
    block(v3(x,y+h*.5-pad,z),w,h+pad*2,d,wall[Math.floor(rand()*wall.length)],-yaw)
    block(v3(x,y+h+.26,z),w+.91,.67,d+.82,white,-yaw,5)
    for(let a=2.28;a<h-.34;a+=h>24?3.0:3.32)block(v3(x,y+a,z),w+.25,1.38,d+.28,blue,-yaw,rand()<.3?3:1)
    if(h>21)for(let j=1;j<w/4;j++){
      let q=-w*.5+4*j
      block(v3(x+cos(yaw)*q,y+h*.5,z+sin(yaw)*q),.52,h,d+.36,0xdfdfd9,-yaw)
    }
 }
 for(let j=0;j<11;j++)for(let i=0;i<77;i++){
    let x=485+j*11.7+rand(),z=-363+i*5.82,a=-.081
    if(z<-198&&x<515||z<-74&&x>541||x>575&&z<5||z>32&&x>592)continue
    if(rand()<.21)continue
    let y=height(x,z)
    block(v3(x,y+.46,z),4.65,1.05,1.91,[0x7f858a,0xefeae8,0x39444c,0x8c3333,0x595b64,0x41466c][(i+j)%6],a)
    block(v3(x,y+1.21,z),3.32,.59,1.72,blue,a)
    block(v3(x,y+1.6,z),3.37,.17,1.76,white,a,5)
 }
 for(let [w,p]of [...valley.roads,...valley.streams.map(p=>[-12,p])]){
    for(let i=1;i<p.length;i++){
      let a=p[i-1],b=p[i];if(w>0&&(min(a[0],b[0])<435&&a[1]>-900&&a[1]<238||max(a[0],b[0])<415&&a[1]>-1449&&a[1]<551))continue
      let count=min(88,Math.ceil(dist(a,b)/9))
      for(let j=0;j<count;j++){
       let A=ground(a.map((u,h)=>mix(u,b[h],j/count)),.031),B=ground(a.map((u,h)=>mix(u,b[h],(j+1)/count)),.031)
       if(A.x<-3180||A.x>2560||A.z>2090||A.z< -6370)continue
       let len=A.distanceTo(B),ang=Math.atan2(B.x-A.x,B.z-A.z)
       block(A.clone().lerp(B,.5),abs(w),.13,len+.16,w<0?0x35596c:0x959ca5,ang,0,-Math.asin(clamp((B.y-A.y)/len,-1,1)))
      }
    }
 }
 flush('Mikuni village · Asagai river',false)
}
const signsCache={}
function pole(x,z,h,r,shade){let b=v3(x,height(x,z),z);piece(1,b.clone().add(v3(0,h*.5,0)),r,h+.12,r,shade);return b}
function signage(){
 const white=0xf8f8f5
 const red=0xed5721
 for(const k of ids){
   let q=paths[k],r=runs[k],w=r.width*.5,g=r.g
   const a=q.heading(20,9),side=['I1','A1','F1','G3','J2','E1','H2'].includes(k)?1:-1,t=k==='H1'?14:23
   const [x,z]=q.at(t),p=ground([x+cos(a)*side*(k==='I1'?6.2:min(7.2,w*.64)),z-sin(a)*side*(k==='I1'?6.2:min(7.2,w*.64))],2.19)
   for(let dir of [-1,1]){
     let o=p.clone().add(v3(1.49*dir*cos(a),0,-1.49*dir*sin(a)))
     line(o.clone().add(v3(0,-3.7,0)),o.clone().add(v3(0,.78,0)),.062,0x697780)
     line(o.clone().add(v3(0,-2.37,0)),o.clone().add(v3(0,-1.21,0)),.154,red)
   }
   hazards.push({k:'sign '+k,x:p.x,z:p.z,r:1.995});block(p,3.9,1.06,.15,0xc4c7c9,a,2)
   block(p.clone().add(v3(0,.592,0)),4.04,.19,.36,white,a,5)
   const face=p.clone().sub(v3(sin(a)*.082,0,cos(a)*.082))
   label(face,a+PI,3.798,.978,r.name,r.jp,color[g],135,{hno:k,side:g===2,icon:'go',angle:-PI/2})
   for(let j=18;j<q.len-15;j+=g===2?36:48){
     let [u,v]=q.at(j),angle=q.heading(j)
     for(let s of [-1,1]){
       let l=w*(.91+rand()*.19),tx=u+cos(angle)*l*s,tz=v-sin(angle)*l*s
       if((tx>235||k==='H1'||k==='H2')&&j%3!==0)continue
       let foot=pole(tx,tz,1.52,.031,0x5f6671)
       piece(1,foot.clone().add(v3(0,1.31,0)),.058,.54,.058,g===2?0x1f2834:g===1?0x155995:0x057954)
       piece(1,foot.clone().add(v3(0,1.475,0)),.062,.082,.062,white)
     }
   }
 }
 flush('Piste start signs · edge markers')
}
function netting(){
 const mat=new T.MeshBasicMaterial({color:0xec562e,transparent:true,opacity:.78,side:T.DoubleSide,depthWrite:false})
 const cv=document.createElement('canvas');cv.width=cv.height=64
 let g=cv.getContext('2d');g.lineWidth=4;g.strokeStyle='white'
 g.beginPath();g.moveTo(0,32);g.lineTo(32,64);g.lineTo(64,32);g.lineTo(32,0);g.closePath();g.stroke()
 mat.map=new T.CanvasTexture(cv);mat.map.wrapS=mat.map.wrapT=T.RepeatWrapping
 const pos=[],uv=[],idx=[]
 const fence=(pts,h=1.08,host='')=>{
   let last=null,u=0
   for(let a=0;a<pts.length-1;a++){
      const A=pts[a],B=pts[a+1],d=dist(A,B),n=Math.ceil(d/5.1)
      for(let i=0;i<=n;i++){
       if(i===0&&a>0)continue
       let p=ground([mix(A[0],B[0],i/n),mix(A[1],B[1],i/n)])
       if(last&&(!host||!ids.some(k=>k!==host&&paths[k].near([(p.x+last.x)*.5,(p.z+last.z)*.5]).d<min(12,5.8+runs[k].width*.1)))){
        hazards.push({k:'net',x:p.x,z:p.z,r:.19,x2:last.x,z2:last.z})
        let w=last.distanceTo(p),j=pos.length/3
        pos.push(last.x,last.y+.046,last.z,p.x,p.y+.046,p.z,last.x,last.y+h,last.z,p.x,p.y+h,p.z)
        uv.push(u,0,u+5*w,0,u,5*h,u+5*w,5*h);u+=w*5
        idx.push(j,j+1,j+2,j+1,j+3,j+2)
        line(last.clone().add(v3(0,h,0)),p.clone().add(v3(0,h,0)),.023,0xff6835)
        line(last.clone().add(v3(0,.14,0)),p.clone().add(v3(0,.14,0)),.014,0xf15929)
       }
       last=p
       line(p,p.clone().add(v3(0,h+.26,0)),.03,0xef4f27)
      }
   }
 }
 for(const [k,a,b,s]of [['H1',39,201,1],['H2',89,277,-1],['E1',318,521,-1],['D1',133,348,1],['F1',440,592,-1],['A1',856,1085,1],['K1',117,232,-1],['J1',79,359,-1],['G1',401,621,1],['B2',144,301,-1],['DG1',493,621,1]] as const){
   let q=paths[k],pts=[]
   for(let i=a;i<=b;i+=12){let [x,z]=q.at(i),h=q.heading(i,8),w=runs[k].width*.56*s;pts.push([x-w*cos(h),z+w*sin(h)])}
   fence(pts,1.08,k)
 }
 for(let st of stations){
   const k=st.k,l=cables[k],a=l.angle+(st.top?PI:0),b=st.p
   for(let s of [-1,1]){
     let p=(x,z)=>[b[0]+x*cos(a)*s+z*sin(a),b[1]-x*sin(a)*s+z*cos(a)]
     fence([p(4.36,-6),p(6.1,-14),p(6.6,-18)],.94)
   }
 }
 let geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2));geo.setIndex(idx)
 let net=new T.Mesh(geo,mat);scene.add(net)
 flush('Safety nets')
}
function nightSki(){
 let glow=document.createElement('canvas');glow.width=glow.height=128;let g=glow.getContext('2d'),gr=g.createRadialGradient(64,64,0,64,64,64)
 gr.addColorStop(0,'rgba(255,255,225,1)');gr.addColorStop(.14,'rgba(255,228,157,.84)');gr.addColorStop(.45,'rgba(255,221,170,.29)');gr.addColorStop(1,'rgba(255,213,148,0)');g.fillStyle=gr;g.fillRect(0,0,128,128)
 const tex=new T.CanvasTexture(glow),mat=new T.SpriteMaterial({map:tex,depthWrite:false,blending:T.AdditiveBlending,transparent:true})
 for(let [x,z,ry]of lampList){
   const p=ground([x,z]),c=object('lamp',p,ry,scene,surface,true)
   lod.push([c,1160]);occluders.push([x,z,.31]);hazards.push({k:'lamp',x,z,r:.49})
   const glare=new T.Sprite(mat)
   glare.position.copy(p).add(v3(sin(ry)*.7,13,cos(ry)*.7));glare.scale.set(17,14,1);lamps.push(glare);scene.add(glare)
 }
 for(let [x,z] of [[285,-110],[142,-192],[211,-62],[334,-280],[64,-315],[217,-441],[-101,166],[-170,486],[274,127]]){
  let o=object('cannon',ground([x,z]),-PI*.45);lod.push([o,480])
 }
}
function skiPark(){
 // A run of kickers, rails and a children's practice enclosure next to lift 5.
 const flagMat=[0xf2642b,0x004580,0x109266]
 for(let [x,z] of [[276,46],[298,54],[322,35],[325,19],[317,8],[344,166],[357,166],[370,166]]){
  const a=ground([x,z]),b=a.clone().add(v3(0,3.65,0))
  line(a,b,.085,0x3472a5)
  block(b.clone().add(v3(.08,-.83,.412)),.093,1.62,.80,flagMat[floor(rand()*3)])
 }
 for(let i=0;i<4;i++){
  const x=262+i*13,z=19-i*5,a=ground([x,z])
  piece(1,a.clone().add(v3(0,.56,0)),.48,1.21,.48,flagMat[i%3])
  piece(1,a.clone().add(v3(0,1.07,0)),.49,.21,.49,0xffdb42)
 }
 for(let i=0;i<3;i++){
   let a=ground([126+i*31,45-i*11]),b=ground([137+i*31,41-i*11])
   for(let p of [a,b])line(p,p.clone().add(v3(0,.63,0)),.066,0x225b99)
   line(a.add(v3(0,.68,0)),b.add(v3(0,.68,0)),.123,0xee6233)
 }
 const tents=[[-1188,228,11,8,6],[-1719,-240,13,9,6],[362,153,9,7,4],[308,90,7,6,3],[437,-8,9,8,4.3]]
 for(let [x,z,w,d,h] of tents){
   const p=ground([x,z])
   block(p.clone().add(v3(0,h/2-.45,0)),w,h+1,d,0x82553e)
   block(p.clone().add(v3(0,h-.8,0)),w+.125,1.5,d+.16,0x4e7283,0,3)
   block(p.clone().add(v3(0,h+.174,0)),w+.75,.33,d+.88,0x34383b)
   block(p.clone().add(v3(0,h+.55,0)),w+.88,.495,d+1.06,0xf3f7fa,0,5)
 }
 flush('Snow park · huts')
}
function visitorsSetup(){
 visitors=Array.from({length:6},(_,i)=>batch('visitor'+i,130,true))
 for(let k of ids){
  let q=paths[k]
  for(let j=0;j<max(4,round(q.len/(runs[k].g===0?40:77)));j++){
   people.push({q,k,phase:rand(),speed:4+rand()*6+runs[k].g*1.8,offset:(rand()-.5)*runs[k].width*.59,kind:floor(rand()*6),period:rand()*.062+.064,amplitude:min(4.1,runs[k].width*.136)*(.51+rand()*.68)})
  }
 }
 for(let [x,z]of [[366,-194],[357,-98],[337,-333],[390,-370],[352,81],[372,-252],[385,-155],[310,83],[401,-522],[-1186,196],[-1195,169]]){
  for(let j=0;j<8;j++)people.push({p:[x+(rand()-.5)*11,z+(rand()-.5)*18],a:rand()*2*PI,scale:.78+.25*rand(),kind:floor(rand()*6)})
 }
}
function crowd(S){
 for(let b of visitors)b.count=0
 for(let guy of people){
  const {q,k,period,amplitude,kind}=guy
  let p=guy.p,a=guy.a,tilt=0,size=guy.scale||1
  if(q){
    let t=10+((env.sim*guy.speed+guy.phase*q.len)%(q.len-24)),r=q.heading(t,6)
    p=q.at(t);if(dist(p,S.p)>445)continue
    let u=t*period+guy.phase*14,s=guy.offset+sin(u)*amplitude
    p[0]+=s*cos(r);p[1]-=s*sin(r);a=r+Math.atan(period*amplitude*cos(u));tilt=.241*sin(u)
  }
  const d=dist(p,S.p);if(d>441||d<2.65||(S.indoor&&!S.room)||env.night>.54&&q&&(!['D1','H1','H2','E1','F1','G1'].includes(k)||guy.phase>.42))continue
  const point=ground(p,.024)
  if(d>61&&!inFrame(point,3.4))continue
  const m=visitors[kind],normal=slope(p[0],p[1])
  const f=v3(sin(a),0,cos(a)),x=normal.clone().cross(f).normalize(),z=x.clone().cross(normal).normalize()
  M4.makeBasis(x,normal,z).multiply(new T.Matrix4().makeRotationZ(tilt)).scale(v3(size,size,size)).setPosition(point)
  if(m.count<130)m.setMatrixAt(m.count++,M4)
 }
 for(let o of visitors)finishBatch(o)
}
export function resort(){
 valleyScene();hotelWorld();ropes();signage();netting();nightSki();skiPark();visitorsSetup()
}
