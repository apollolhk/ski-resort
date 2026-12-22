import * as T from 'three'
import {unzipSync} from 'fflate'
export const {sin,cos,atan2,abs,min,max,sqrt,pow,PI,hypot,round,floor,ceil}=Math
export const rad=PI/180, clamp=(v:number,a=0,b=1)=>Math.min(b,Math.max(a,v)), mix=(a:number,b:number,t:number)=>a+(b-a)*t
export const smooth=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)}, wrap=x=>atan2(sin(x),cos(x))
export const v3=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), C=(s)=>new T.Color(s)
export const dist=(a,b)=>hypot(b[0]-a[0],b[1]-a[1]),bearing=(a,b)=>atan2(b[0]-a[0],b[1]-a[1])
export const $=(id:string)=>document.getElementById(id) as any
export function rng(s=11733){return ()=>((s=Math.imul(1664525,s)+1013904223>>>0)/4294967296)}
export const rnd=rng()
/** 手機與平板：不下載高畫質包，也不跑額外的後製。 */
export const touch=matchMedia('(pointer: coarse)').matches
import packUrl from './resort.zip?url'
const response = await fetch(packUrl)
if (!response.ok) throw new Error('雪場資源載入失敗 ' + response.status)
export const files = unzipSync(new Uint8Array(await response.arrayBuffer()))
const dec=new TextDecoder()
const read=name=>JSON.parse(dec.decode(files[name+'.json']))
export const catalog=read('world'),runs=catalog.runs,lifts=catalog.lifts,hotel=read('hotel'),lampList=read('lamps'),valley=read('valley')
export const ids='H1 H2 E1 D1 G1 G2 L1 DG1 J1 J2 A1 B1 F1 G3 K1 DG2 K2 I1 A2 B2 B3 B4 F2 F3'.split(' '),codes=Object.keys(lifts)
export const grades=['初級','中級','上級'],color=['#08845e','#1571c8','#162231'],lightColor=['#54edb3','#65bbff','#f4f7ff']
export const fmt=(x:number)=>Math.round(x).toLocaleString('en-US')
export const imgUrl=name=>URL.createObjectURL(new Blob([files[name]],{type:'image/'+(name.endsWith('jpg')?'jpeg':'png')}))
export const textures:Record<string,T.Texture<HTMLImageElement | HTMLCanvasElement>>={}
export async function loadTextures(){
 const defs={cover:'cover.jpg',snow:'snow_diff.jpg',normal:'normal.jpg',day:'kloofendal_48d_partly_cloudy_puresky.jpg',dusk:'qwantani_sunset_puresky.jpg',trees:'trees.png',twin:'light-twin.jpg',concourse:'light-concourse.jpg',relief:'relief.jpg',hills:'valley-relief.jpg'}
 await Promise.all(Object.entries(defs).map(async ([key,file])=>{
  let url=imgUrl(file),img=new Image();img.src=url;await img.decode()
  let tex=new T.Texture(img);tex.needsUpdate=true;tex.flipY=false;tex.name=key
  if(['snow','normal'].includes(key)){tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=6}
  if(key==='day'||key==='dusk')tex.wrapS=T.RepeatWrapping
  if(key==='concourse'||key==='twin'){tex.magFilter=T.LinearFilter;tex.minFilter=T.LinearFilter;tex.generateMipmaps=false}
  if(key==='trees'){tex.flipY=true;tex.colorSpace=T.SRGBColorSpace}
  textures[key]=tex;URL.revokeObjectURL(url)
 }))
}
export const grids=catalog.grids.map(([x,z,d,n,m],i)=>{
 const a=new Int16Array(files[['high','mid','far'][i]+'.bin'].buffer),h=new Float32Array(a.length)
 for(let j=0;j<=m;j++){let v=0;for(let u=0;u<=n;u++){let t=j*(n+1)+u;v+=u===0?(a[t]&65535):a[t];h[t]=v*.05}}
 return {x,z,d,n,m,h,x1:x+d*n,z1:z+d*m}
})
// The mogul pitch on F3 is shorter than the source DEM's pixel spacing. A fine virtual
// snow layer sits on the DEM and is shared between the skis, the skier solver and the mesher.
export const ungroomed=new Set(['A2','B2','B3','B4','F2','K2'])
export const snowType=k=>k==='F3'?'雪上技巧':ungroomed.has(k)?'未壓雪':'壓雪'
export function moguls(x,z){
 if(x<=-266||x>=-47||z<=-237||z>=-160)return 0
 const path=runs.F3.p
 let i=0,j=path.length-1
 while(j-i>1){let m=(i+j)>>1;if(path[m][0]>x)j=m;else i=m}
 const [a,b]=path[i],[c,d]=path[j],u=z-mix(b,d,(x-a)/(c-a))
 if(abs(u)>=10.74)return 0
 const t=x+266,f=smooth(0,14,t)*smooth(218,203,t)*smooth(10.74,7.74,abs(u))
 const v=t+.23*sin(u*2.3+t*.16),w=u+.12*sin(t*.46+u)
 const body=.5+.5*cos(v*1.167)*cos(w*1.863)
 return f*(.486*pow(body,2.36)+.052*sin(.87*v)*sin(2.7*w)-.086)
}
export function height(x,z){
 let g=grids[0];if(x<g.x||z<g.z||x>g.x1||z>g.z1)g=grids[1]
 if(x<g.x||z<g.z||x>g.x1||z>g.z1)g=grids[2]
 const {d,n,h}=g,u=clamp((x-g.x)/d,0,n-.00001),v=clamp((z-g.z)/d,0,g.m-.00001)
 const a=u|0,b=v|0,f=u-a,t=v-b,i=b*(n+1)+a,j=i+n+1
 return moguls(x,z)+(f+t<=1?h[i]+(h[i+1]-h[i])*f+(h[j]-h[i])*t:h[j+1]+(h[i+1]-h[j+1])*(1-t)+(h[j]-h[j+1])*(1-f))
}
export const ground=([x,z]:number[],dy=0)=>v3(x,height(x,z)+dy,z)
export const slope=(x,z,s=2)=>v3(height(x-s,z)-height(x+s,z),2*s,height(x,z-s)-height(x,z+s)).normalize()
export const {origin:[ox,oy,oz],yaw:ha,doors,room}=hotel
export const toWorld=(u,v)=>[ox+cos(ha)*u+sin(ha)*v,oz-sin(ha)*u+cos(ha)*v]
export const local=([x,z])=>[(x-ox)*cos(ha)-(z-oz)*sin(ha),(z-oz)*cos(ha)+(x-ox)*sin(ha)]
export const hotelXYZ=(u,h,v)=>{const [x,z]=toWorld(u,v);return v3(x,h+oy,z)}
export const nearestDoor=(p)=>{let [u,v]=local(p),d=doors.reduce((a,b)=>abs(b[0]-u)<abs(a[0]-u)?b:a);return {u:d[0],no:d[1],dist:hypot(d[0]-u,v),delta:u-d[0],v}}
export const path2=(pts,level=true)=>{
 const p=pts.filter((v,i)=>!i||dist(v,pts[i-1])>.02),s=[0]
 if(p.length===1)p.push([p[0][0]+.01,p[0][1]])
 for(let i=1;i<p.length;i++)s.push(s[i-1]+hypot(dist(p[i],p[i-1]),level?height(p[i][0],p[i][1])-height(p[i-1][0],p[i-1][1]):0))
 const len=s.at(-1)
 function at(t){
  t=clamp(t,0,len)
  let i=0,h=p.length-1;while(h-i>1){let j=(i+h)>>1;if(s[j]<t)i=j;else h=j}
  let f=(t-s[i])/(s[h]-s[i]||1);return [mix(p[i][0],p[h][0],f),mix(p[i][1],p[h][1],f)]
 }
 function heading(t,gap=4){return bearing(at(t-gap),at(t+gap))}
 function near(pos){
  let d=Infinity,m=0
  for(let i=1;i<p.length;i++){
   const [x,z]=p[i-1],dx=p[i][0]-x,dz=p[i][1]-z,f=clamp(((pos[0]-x)*dx+(pos[1]-z)*dz)/(dx*dx+dz*dz||1))
   let a=(x+dx*f-pos[0])**2+(z+dz*f-pos[1])**2
   if(a<d){d=a;m=mix(s[i-1],s[i],f)}
  }
  return {d:sqrt(d),m}
 }
 return {at,len,near,heading,s,p}
}
export const paths=Object.fromEntries(ids.map(k=>[k,path2(runs[k].p)]))
export const closest=(p,k0=null)=>{let d=Infinity,m=0,key=k0;for(const k of(k0?[k0]:ids)){const c=paths[k].near(p);if(c.d<d){d=c.d;m=c.m;key=k}}return {d,m,k:key}}
export const stations=[]
export const cables=Object.fromEntries(codes.map(k=>{
 const l=lifts[k],p=l.line.map(a=>v3(...a)),s=[0],len=l.length
 for(let i=1;i<p.length;i++)s.push(s[i-1]+p[i].distanceTo(p[i-1]))
 const dx=p.at(-1).x-p[0].x,dz=p.at(-1).z-p[0].z,angle=atan2(dx,dz),cab=l.seats>4,spacing=cab?2.58:1.96
 const offset=v3(cos(angle),0,-sin(angle)).multiplyScalar(spacing)
 function at(t,side=1,v=new T.Vector3()){
  t=clamp(t,0,len)
  let i=0,h=p.length-1;while(h-i>1){let j=(i+h)>>1;if(s[j]<t)i=j;else h=j}
  return v.copy(p[i]).lerp(p[h],clamp((t-s[i])/(s[h]-s[i]))).addScaledVector(offset,side)
 }
 for(let top of [false,true]){let a=top?p.at(-1):p[0];stations.push({k,top,p:[a.x,a.z]})}
 return [k,{...l,at,len,p,s,angle,offset,cab,kind:cab?k:l.seats===2?'pair':k==='F'?'hood':'quad'}]
}))
export const nearest=(p)=>{let d=Infinity,found;for(let st of stations){let v=dist(p,st.p);if(v<d){d=v;found=st}}return {...found,d}}
export const meshes:Record<string,T.BufferGeometry>={}
export function readBlender(){Object.assign(meshes,readPack(files['blender.bin']))}
export function readPack(raw:Uint8Array){const out:Record<string,T.BufferGeometry>={};for(const [k,g] of eachMesh(raw))out[k]=g;return out}
/** 同上，但每做一小段就讓畫面先更新。 */
export async function readPackSlowly(raw:Uint8Array,breathe:()=>Promise<void>){
 const out:Record<string,T.BufferGeometry>={};let t=performance.now()
 for(const [k,g] of eachMesh(raw)){out[k]=g;if(performance.now()-t>5){await breathe();t=performance.now()}}
 return out
}
function* eachMesh(raw:Uint8Array):Generator<[string,T.BufferGeometry]>{
 if(raw.byteOffset%4)raw=raw.slice()
 const b=raw.buffer,off=raw.byteOffset
 const size=new DataView(b,off).getUint32(0,true),meta=JSON.parse(dec.decode(raw.subarray(4,4+size)))
 const linear=Array.from({length:256},(_,n)=>new T.Color((n<<16)|(n<<8)|n).r)
 for(const [name,[start,n,count,stride=20]] of Object.entries<number[]>(meta)){
  const geo=new T.BufferGeometry(),i0=off+4+size+start,f=new Float32Array(b,i0,n*stride/4),s=new Int8Array(b,i0,n*stride),u=new Uint16Array(b,i0,n*stride/2)
  const xyz=new Float32Array(n*3),normal=new Int8Array(n*3),col=new Float32Array(n*3),type=new Uint8Array(n),uv=stride===24?new Uint16Array(n*2):null
  for(let i=0;i<n;i++){
   for(let j=0;j<3;j++){xyz[i*3+j]=f[stride/4*i+j];normal[i*3+j]=s[stride*i+12+j];col[i*3+j]=linear[s[stride*i+16+j]&255]}
   type[i]=s[stride*i+19]
   if(uv){uv[i*2]=u[12*i+10];uv[i*2+1]=u[12*i+11]}
  }
  for(const [key,a] of Object.entries({position:xyz,normal,color:col,surface:type}))geo.setAttribute(key,new T.BufferAttribute(a,key==='surface'?1:3,key==='normal'))
  if(uv)geo.setAttribute('bake',new T.BufferAttribute(uv,2,true))
  geo.setIndex(new T.BufferAttribute(new Uint32Array(b,i0+n*stride,count),1))
  geo.computeBoundingSphere();geo.name=name;yield [name,geo]
 }
}
