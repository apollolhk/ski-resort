import * as T from 'three'
import {createFigure} from '../src/render/figure'
import {createSki,createBoot} from '../src/render/ski-model'
import {poseFromPhysics} from '../src/biomech/solver'
import {height,ground,slope,v3,rnd,dist,PI,min,max,abs,sin,cos,rad,smooth,mix,clamp,wrap,local,ha,room,nearestDoor} from './data'
import {scene,camera,renderer,env,U,gear} from './render'
import {S,where,events,speed} from './sim'
const body=new T.Group(),boots={},skis={},legs=['left','right'] as const
let fig,contact,streaks,spray,sideA=0,tiltA=0,angleA=0,roll=0,instant=0,camY=0
const footrest=new T.Group()
const matrix=new T.Matrix4(),fromPose=([x,y,z])=>v3(-x,y,z)
const bump=new T.Quaternion()
const N=4600,positions=new Float32Array(N*3*2*6),ash=new Float32Array(380*3),dots=[]
let head=0,ring=0
export function skier(){
 fig=createFigure(true);body.add(fig.object)
 for(let f of legs){
   let ski=skis[f]=createSki(f);boots[f]=createBoot(f);ski.add(boots[f].object);body.add(ski)
 }
 scene.add(footrest);footrest.visible=false
 for(let f of legs){
    const sign=f==='left'?1:-1,model=skis[f].clone()
    model.position.set(.156*sign,-.422,.553);model.rotation.set(-.178,.049*sign,0,'YXZ')
    footrest.add(model)
    const pant=new T.MeshStandardMaterial({color:0x1e2733,roughness:.78})
    const thigh=new T.Mesh(new T.CapsuleGeometry(.104,.29,4,10),pant)
    const shin=new T.Mesh(new T.CapsuleGeometry(.088,.239,3,10),pant)
    thigh.position.set(.128*sign,.088,.183);thigh.rotation.x=PI*.478
    shin.position.set(.151*sign,-.108,.443);shin.rotation.x=-.302
    footrest.add(thigh,shin)
 }
 const warmed=new Set()
 for(let group of [body,footrest])group.traverse(o=>{
   if(!(o instanceof T.Mesh))return
   o.castShadow=true;o.receiveShadow=true
   const m=o.material
   if(warmed.has(m)||!(m.isMeshStandardMaterial||m.isMeshPhongMaterial||m.isMeshLambertMaterial))return
   warmed.add(m);if(m.isMeshStandardMaterial)gear.set(m,m.envMapIntensity??1)
   // 布料（粗糙、非金屬）加上織紋與細皺褶
   const cloth=m.isMeshStandardMaterial&&m.roughness>=.66&&!m.metalness
   m.customProgramCacheKey=()=>'lit-suit'+(cloth?'-cloth':'')
   m.onBeforeCompile=s=>{
     s.uniforms.uNight=U.uNight;s.uniforms.uNoise=U.uNoise
     if(cloth){
       s.vertexShader='varying vec3 vCloth;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nvCloth=position;')
       s.fragmentShader='uniform sampler2D uNoise;varying vec3 vCloth;\n'+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
       vec2 cq=vec2(atan(vCloth.x,vCloth.z)*.16+vCloth.x*.3,vCloth.y);float cd=length(vViewPosition);
       float weave=sin(cq.x*2600.)*sin(cq.y*2600.)*(1.-smoothstep(.8,2.4,cd));
       float crease=texture2D(uNoise,cq*vec2(.055,.13)).r*.6+texture2D(uNoise,cq*vec2(.17,.31)+.4).g*.4;
       diffuseColor.rgb*=1.+.07*weave+.26*(crease-.5);`)
     }
     s.fragmentShader='uniform float uNight;\n'+s.fragmentShader.replace('#include <opaque_fragment>',`
       float outer=.45+.55*max(dot(normal,normalize(vec3(.35,.68,.72))),0.);
       float rim=pow(max(0.,1.-abs(dot(normal,normalize(vViewPosition)))),3.);
       outgoingLight+=uNight*outer*(diffuseColor.rgb*vec3(.385,.368,.345)+rim*vec3(.093,.13,.171));
       #include <opaque_fragment>`)
   }
 })
 const img=document.createElement('canvas');img.width=img.height=128;let g=img.getContext('2d'),gr=g.createRadialGradient(64,64,0,64,64,64)
 gr.addColorStop(0,'rgba(23,40,62,.66)');gr.addColorStop(.46,'rgba(22,58,87,.35)');gr.addColorStop(1,'rgba(27,43,57,0)');g.fillStyle=gr;g.fillRect(0,0,128,128)
 contact=new T.Mesh(new T.PlaneGeometry(1.53,2.78),new T.MeshBasicMaterial({map:new T.CanvasTexture(img),transparent:true,opacity:.62,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1}))
 contact.rotation.x=-PI/2;contact.position.y=.014;body.add(contact);scene.add(body)
 let geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.BufferAttribute(positions,3).setUsage(T.DynamicDrawUsage))
 geo.setDrawRange(0,0)
 streaks=new T.Mesh(geo,new T.MeshBasicMaterial({color:0x7890ab,side:T.DoubleSide,transparent:true,opacity:.225,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));streaks.frustumCulled=false;streaks.renderOrder=10;scene.add(streaks)
 let mist=new T.BufferGeometry();mist.setAttribute('position',new T.BufferAttribute(ash,3).setUsage(T.DynamicDrawUsage))
 let mat=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{px:{value:1},amount:{value:1}},vertexShader:`
 uniform float px;varying float ttl;
 void main(){
  vec4 p=modelViewMatrix*vec4(position,1.);
  gl_Position=projectionMatrix*p;
  float f=fract(float(gl_VertexID)*123.174);
  gl_PointSize=clamp(px*(8.+42.*f)/max(1.,-p.z),1.,39.);
  ttl=.13+.49*f;
 }`,
 fragmentShader:`varying float ttl;uniform float amount;void main(){float d=length(gl_PointCoord-.5);gl_FragColor=vec4(.945,.964,1.,(1.-smoothstep(.03,.5,d))*ttl*amount);}`})
 spray=new T.Points(mist,mat);spray.renderOrder=13;spray.frustumCulled=false;scene.add(spray)
 events.addEventListener('track',trace)
}
function trace(){
 if(!S.previous){S.previous={p:S.p,a:S.a};return}
 let d=dist(S.p,S.previous.p);if(d<.18)return
 let last=S.previous,now={p:S.p,a:S.a};S.previous=now
 if(d>4.1)return
 let i=(head++%N)*36,t=0
 for(let side of [-1,1]){
    const ab=[]
    for(let {p,a}of[last,now]){
      for(let sign of[-1,1]){
       let w=side*.186+sign*(.036+min(.083,abs(S.state.skidDeg)*.0034))
       let x=p[0]+cos(a)*w-.37*sin(a),z=p[1]-sin(a)*w-.37*cos(a)
       ab.push([x,height(x,z)+.012,z])
      }
    }
    for(let j of [0,1,3,0,3,2]){positions.set(ab[j],i+t);t+=3}
 }
 streaks.geometry.attributes.position.needsUpdate=true
 streaks.geometry.setDrawRange(0,min(head,N)*12)
}
export function shine(dt){
 if(!spray)return
 const m=S.state,vel=speed()
 if(S.mode==='ski'&&vel>2&&!S.paused){
   const a=S.a,p=S.p,v=Math.abs(m.skidDeg)*.036+(.011*m.effEdgeDeg||0)+(m.wedgeDeg||0)*.016
   const amount=clamp((vel*.044)*(1.14+1.8*v),0,1.58)
   const n=Math.floor(amount*(10+env.snow*4)*dt*60+rnd())
   for(let i=0;i<n;i++){
     const side=rnd()<.5?1:-1,w=side*(.15+rnd()*.13)
     const x=p[0]+cos(a)*w-sin(a)*.49,z=p[1]-sin(a)*w-cos(a)*.49
     const lateral=side*(.54+rnd()*3.5)*(1+v),back=vel*(rnd()*.29-.08)
     dots.push({x,y:height(x,z)+.093,z,vx:cos(a)*lateral+back*sin(a),vz:-sin(a)*lateral+back*cos(a),vy:(.36+rnd()*3.32)*min(1,amount),life:.16+rnd()*.37})
   }
 }
 const n=dots.length-380;if(n>0)dots.splice(0,n)
 let count=0
 for(let i=dots.length-1;i>=0;i--){
   const p=dots[i];p.y+=p.vy*dt;p.vy-=9.81*dt;p.x+=p.vx*dt;p.z+=p.vz*dt;p.life-=dt
   if(p.life<=0||p.y<height(p.x,p.z)){dots.splice(i,1);continue}
   ash[count*3]=p.x;ash[count*3+1]=p.y;ash[count*3+2]=p.z;count++
 }
 spray.visible=count>0
 if(count){spray.material.uniforms.px.value=renderer.getPixelRatio();spray.material.uniforms.amount.value=1-env.night*.4;spray.geometry.attributes.position.needsUpdate=true;spray.geometry.setDrawRange(0,count)}
}
export function animateBody(poseFrame=true){
 const m=S.state;body.visible=S.mode==='ski'
 footrest.visible=!!S.ride&&!S.ride.l.cab&&S.view===1
 if(footrest.visible){
   footrest.position.copy(where()).addScaledVector(v3(cos(S.a),0,-sin(S.a)),.285)
   footrest.rotation.y=S.a
 }
 if(!body.visible)return
 const a=S.a,f=v3(sin(a),0,cos(a)),n=slope(S.p[0],S.p[1],1.78),x=n.clone().cross(f).normalize()
 const p=where().addScaledVector(n,.027)
 body.quaternion.setFromRotationMatrix(matrix.makeBasis(x,n,f.crossVectors(x,n)));body.position.copy(p)
 if(S.lastXray!==S.xray){fig.setXray(S.xray);S.lastXray=S.xray}
 fig.object.visible=S.view!==1
 if(poseFrame||S.instant||!S.pose){
    let pose=S.pose=poseFromPhysics(S.ready?{...m,flexionLevel:.26,foreAft:.15,lateralCom:.024+.017*sin(env.sim*1.8),time:env.sim}:m)
    if(fig.object.visible)fig.apply(pose)
    for(let f of legs){
      let leg=pose[f],o=skis[f]
      o.position.copy(fromPose(leg.skiCenter));o.rotation.set(0,-leg.skiYaw*rad,leg.skiRoll*rad,'YXZ');o.updateMatrix()
      let inv=o.matrix.clone().invert()
      boots[f].setShin(fromPose(leg.ankle).applyMatrix4(inv),fromPose(leg.knee).applyMatrix4(inv))
    }
 }
}
export function follow(dt){
 const p=where(),view=S.view,ride=S.ride,walking=S.mode==='walk',fps=walking||view===1
 const drag=S.orbit,vel=speed(),isSki=S.mode==='ski'
 let a=S.a+drag,damp=S.instant?1:1-Math.exp(-dt*(fps?21:10))
 angleA+=wrap(a-angleA)*damp
 const sn=sin(angleA),cs=cos(angleA)
 let head=walking?1.635:ride?ride.l.cab?1.343:.904:1.56-.118*(S.state.flexionLevel||0)
 if(S.room)head=1.425
 let targetRoll=0,tilt=S.tilt,ax=0
 const profile=walking?0:Math.atan2(height(p.x+sn*7,p.z+cs*7)-p.y,7)
 if(fps){
   if(walking){
     const moving=S.steady?0:clamp(S.walkSpeed/1.8)
     head+=sin(S.foot*7.33)*.017*moving
     ax=sin(S.foot*3.665)*.021*moving;tilt-=.079
   }else if(ride){
     head+=S.steady?0:.012*sin(env.sim*1.32)
     targetRoll=.004*sin(env.sim*.76)
     if(ride.l.cab)ax=.09
   }else{
     head+=S.steady?0:.012*sin(env.sim*13)*clamp(vel*.08)
     targetRoll=clamp(-(S.state.yawRateDeg||0)*.00127,-.116,.116)
     tilt+=clamp(profile,-.73,.39)-.14
   }
   camera.position.copy(p).add(v3(ax*cs,head,-ax*sn))
   if(ride){
     let side=ride.l.cab?.13:.285,back=ride.l.cab?.224:.144
     camera.position.x+=cos(S.a)*side-sin(S.a)*back;camera.position.z-=sin(S.a)*side+cos(S.a)*back
   }
   if(isSki){camera.position.x+=sin(S.a)*.177;camera.position.z+=cos(S.a)*.177}
   tiltA=mix(tiltA,clamp(tilt,-1.379,1.299),S.instant?1:1-Math.exp(-dt*10))
   camera.lookAt(camera.position.clone().add(v3(sn,Math.tan(tiltA),cs)))
 }else{
   const r=([6.08,0,11.93,98][view]||4)*S.zoom*(ride?2.33:1)
   const h=([S.intro?1.74:2.019,0,4.77,126][view]+(ride?3.45:0))*S.zoom
   let vertical=p.y+h-r*clamp(tilt,-.98,.55)-(!ride&&view!==3?Math.tan(profile)*r*(S.intro?.43:.64):0)
   let x=p.x-sn*r,z=p.z-cs*r
   let minY=height(x,z)+(view===3?13:1.07)
   camY=(!S.instant&&Math.abs(camY-vertical)<9)?mix(camY,vertical,1-Math.exp(-dt*13)):vertical
   camera.position.set(x,max(minY,camY),z)
   const look=S.intro?1.274:view===0?1.202:1.57
   let target=p.clone().add(v3(sn*.43,ride?1.4:look,cs*.43))
   camera.lookAt(target)
   targetRoll=view===0?clamp(-(S.state.yawRateDeg||0)*.00064,-.066,.066):0
 }
 roll=mix(roll,S.steady?0:targetRoll,S.instant?1:1-Math.exp(-5*dt));camera.rotateZ(roll)
 const portrait=camera.aspect<1
 let fov=walking?(S.room?73:68):ride&&fps?(ride.l.cab?71:76):fps?76:([52,74,47,47][view]+(isSki?(S.steady?0:5*clamp(vel/22)):6))
 if(portrait)fov+=view===1?13:12
 fov*=fps?clamp(S.zoom,.62,1.45):1
 if(Math.abs(camera.fov-fov)>.015){camera.fov=mix(camera.fov,clamp(fov,28,105),S.instant?1:1-Math.exp(-dt*9));camera.updateProjectionMatrix()}
 camera.updateMatrixWorld()
 S.instant=false;S.camA=angleA;env.indoors=S.indoor||S.room
 return p
}
