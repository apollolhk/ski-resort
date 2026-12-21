/**
 * 人體：每幀依骨架重建（loft）的雪衣外形＋安全帽護目鏡＋手套雪杖＋X 光骨架。
 *
 * 為什麼不用蒙皮：線性蒙皮在屈膝 50–90° 時會塌陷，也做不出隨屈曲變化的布料皺褶。
 * 這裡把每段肢體當成沿路徑掃掠的斷面：關節處用圓弧倒角，彎內側的環扇形收攏到彎曲中心，
 * 皺褶是預先算好的權重場（靜態垂墜＋隨屈膝、屈髖放大）。頂點總數約 2 萬；整個 setFrame 實測每幀約 5 ms（CPU）。
 */
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type {BodyPose,V3} from '../core/types';
import {gridGeo,keyCurve,roundedBox,xrayBoneMaterial,xrayShellMaterial} from './ski-model';

export interface Figure{object:THREE.Group;apply(pose:BodyPose):void;setXray(on:boolean):void;setHeadVisible(on:boolean):void}

const V=THREE.Vector3;
type Vec=THREE.Vector3;
const toT=(p:V3,o=new V())=>o.set(-p[0],p[1],p[2]);   // BodyPose（x＝本人右）→ three（右手系，x＝本人左）
const Y=new V(0,1,0);
const _m=new THREE.Matrix4();
const TAU=Math.PI*2;
const sstep=(a:number,b:number,x:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};
const canvasOf=(w:number,h:number)=>{const c=document.createElement('canvas');c.width=w;c.height=h;return c;};
function rnd(seed:number){let s=seed>>>0;return()=>{s=(s*1664525+1013904223)>>>0;return s/4294967296;};}

/** y 軸＝沿肢體，z 軸盡量朝 fwd。 */
function qFromYF(y:Vec,fwd:Vec,out:THREE.Quaternion){
 const yn=y.clone().normalize();let z=fwd.clone().addScaledVector(yn,-fwd.dot(yn));
 if(z.lengthSq()<1e-8)z=new V(0,0,1).addScaledVector(yn,-yn.z);
 if(z.lengthSq()<1e-8)z=new V(1,0,0);
 z.normalize();const x=yn.clone().cross(z);_m.makeBasis(x,yn,z);return out.setFromRotationMatrix(_m);
}
/** x 軸＝橫向（左），y 軸＝沿軀幹。 */
function qFromXY(x:Vec,y:Vec,out:THREE.Quaternion){
 const yn=y.clone().normalize(),xn=x.clone().addScaledVector(yn,-x.dot(yn));if(xn.lengthSq()<1e-8)xn.set(1,0,0);xn.normalize();
 const z=xn.clone().cross(yn);_m.makeBasis(xn,yn,z);return out.setFromRotationMatrix(_m);
}

/* ───────── 掃掠網格 ───────── */
/** rings 個環、K 欄（k=K 與 k=0 同位置，UV 用）。sign：(X,F,T) 右手為 +1。 */
class Loft{
 readonly K1:number;readonly pos:Float32Array;readonly nor:Float32Array;readonly geo=new THREE.BufferGeometry();
 readonly mesh:THREE.Mesh;
 constructor(readonly R:number,readonly K:number,uv:(i:number,k:number)=>[number,number],mat:THREE.Material,readonly sign:number,parent:THREE.Object3D){
  const K1=this.K1=K+1,n=R*K1;this.pos=new Float32Array(n*3);this.nor=new Float32Array(n*3);
  const uvs=new Float32Array(n*2),idx:number[]=[];
  for(let i=0;i<R;i++)for(let k=0;k<=K;k++){const a=i*K1+k,t=uv(i,k);uvs[a*2]=t[0];uvs[a*2+1]=t[1];}
  for(let i=0;i<R-1;i++)for(let k=0;k<K;k++){const a=i*K1+k,b=a+1,c=a+K1,d=c+1;if(sign>0)idx.push(a,b,c,b,d,c);else idx.push(a,c,b,b,c,d);}
  this.geo.setAttribute('position',new THREE.BufferAttribute(this.pos,3).setUsage(THREE.DynamicDrawUsage));
  this.geo.setAttribute('normal',new THREE.BufferAttribute(this.nor,3).setUsage(THREE.DynamicDrawUsage));
  this.geo.setAttribute('uv',new THREE.BufferAttribute(uvs,2));this.geo.setIndex(idx);
  this.mesh=new THREE.Mesh(this.geo,mat);this.mesh.frustumCulled=false;this.mesh.castShadow=this.mesh.receiveShadow=true;parent.add(this.mesh);
 }
 /** 用相鄰環與相鄰欄的中央差分算法線，比 computeVertexNormals 快，接縫也連續。 */
 finish(){
  const {pos:P,nor:N,R,K,K1,sign}=this;
  for(let i=0;i<R;i++){
   const i0=Math.max(0,i-1)*K1,i1=Math.min(R-1,i+1)*K1,r=i*K1;
   for(let k=0;k<K;k++){
    const kp=(k+1)%K,km=(k+K-1)%K,a=(i1+k)*3,b=(i0+k)*3,c=(r+kp)*3,d=(r+km)*3;
    const ax=P[a]-P[b],ay=P[a+1]-P[b+1],az=P[a+2]-P[b+2],bx=P[c]-P[d],by=P[c+1]-P[d+1],bz=P[c+2]-P[d+2];
    let nx=by*az-bz*ay,ny=bz*ax-bx*az,nz=bx*ay-by*ax;const l=sign/(Math.hypot(nx,ny,nz)||1);nx*=l;ny*=l;nz*=l;
    const o=(r+k)*3;N[o]=nx;N[o+1]=ny;N[o+2]=nz;
    if(k===0){const e=(r+K)*3;N[e]=nx;N[e+1]=ny;N[e+2]=nz;P[e]=P[o];P[e+1]=P[o+1];P[e+2]=P[o+2];}
   }
  }
  (this.geo.attributes.position as THREE.BufferAttribute).needsUpdate=true;(this.geo.attributes.normal as THREE.BufferAttribute).needsUpdate=true;
 }
}

/** 多段折線，關節處倒圓角。at() 依「相對關節的弧長」取路徑點，回傳彎內側的可用半徑上限。 */
class Chain{
 readonly d:Vec[];readonly js:{theta:number;T:number;rho:number;L:number;tanH:number;center:Vec;v0:Vec;v1:Vec;B:Vec}[];
 constructor(readonly P:Vec[],readonly radii:number[]){
  this.d=P.slice(1).map(()=>new V());
  this.js=radii.map(()=>({theta:0,T:0,rho:0,L:0,tanH:1,center:new V(),v0:new V(),v1:new V(),B:new V()}));
 }
 update(){
  const {P,d,js,radii}=this,lens:number[]=[];
  for(let i=0;i<d.length;i++){d[i].subVectors(P[i+1],P[i]);lens[i]=d[i].length()||1e-6;d[i].divideScalar(lens[i]);}
  for(let j=0;j<js.length;j++){
   const J=js[j],a=d[j],b=d[j+1],Pj=P[j+1];
   J.theta=Math.acos(Math.max(-1,Math.min(1,a.dot(b))));J.tanH=Math.tan(J.theta/2);
   J.B.subVectors(b,a);
   if(J.theta<.02){J.T=0;J.rho=0;J.L=0;J.tanH=.01;continue;}
   J.T=Math.min(radii[j]*J.tanH,.8*lens[j],.8*lens[j+1]);J.rho=J.T/J.tanH;J.L=J.rho*J.theta;
   J.center.copy(J.B).normalize().multiplyScalar(J.rho/Math.cos(J.theta/2)).add(Pj);
   J.v0.copy(Pj).addScaledVector(a,-J.T).sub(J.center).divideScalar(J.rho);
   J.v1.copy(Pj).addScaledVector(b,J.T).sub(J.center).divideScalar(J.rho);
  }
 }
 at(j:number,u:number,C:Vec,T:Vec):number{
  const J=this.js[j],a=this.d[j],b=this.d[j+1],Pj=this.P[j+1],h=J.L/2;
  if(u<=-h){const t=J.T-u-h;C.copy(Pj).addScaledVector(a,-t);T.copy(a);return t/J.tanH;}
  if(u>=h){const t=J.T+u-h;C.copy(Pj).addScaledVector(b,t);T.copy(b);return t/J.tanH;}
  const w=(u+h)/J.L,s=Math.sin(J.theta),w0=Math.sin((1-w)*J.theta)/s,w1=Math.sin(w*J.theta)/s;
  T.copy(a).multiplyScalar(w0).addScaledVector(b,w1).normalize();
  C.copy(J.center).addScaledVector(J.v0,J.rho*w0).addScaledVector(J.v1,J.rho*w1);
  return J.rho;
 }
}

/* ───────── 布料皺褶權重場 ───────── */
/** 環座標上的皺褶：a＝環上的角度，s＝沿肢體距離。R＝換算角度到長度的等效半徑。 */
class FoldField{
 readonly W:Float32Array;
 constructor(readonly S:number[],readonly K:number,readonly Rr:number){this.W=new Float32Array(S.length*(K+1));}
 /** 從 (a0,s0) 到 (a1,s1) 的一道皺褶：中央隆起、兩側微凹，兩端淡出。 */
 ridge(a0:number,s0:number,a1:number,s1:number,w:number,amp:number){
  const {S,K,W,Rr}=this,dx=(a1-a0)*Rr,dy=s1-s0,L2=dx*dx+dy*dy||1e-9;
  for(let i=0;i<S.length;i++)for(let k=0;k<=K;k++){
   const a=k/K*TAU;let best=1e9,tt=0;
   for(const off of [-TAU,0,TAU]){
    const px=(a+off-a0)*Rr,py=S[i]-s0,t=Math.max(0,Math.min(1,(px*dx+py*dy)/L2)),ex=px-t*dx,ey=py-t*dy,e=ex*ex+ey*ey;
    if(e<best){best=e;tt=t;}
   }
   const q=best/(w*w);if(q>9)continue;
   W[i*(K+1)+k]+=amp*(1-.9*q)*Math.exp(-q)*Math.sin(Math.PI*Math.min(1,Math.max(0,tt*.92+.04)))**.7;
  }
 }
 /** 高斯隆起 */
 bump(a0:number,s0:number,wa:number,ws:number,amp:number){
  const {S,K,W}=this;
  for(let i=0;i<S.length;i++)for(let k=0;k<=K;k++){
   let da=Math.abs(k/K*TAU-a0);da=Math.min(da,TAU-da);const q=(da/wa)**2+((S[i]-s0)/ws)**2;
   if(q<9)W[i*(K+1)+k]+=amp*Math.exp(-q);
  }
 }
}

/* ───────── 貼圖 ───────── */
function weavePattern(g:CanvasRenderingContext2D,base:number,amp:number,seed:number){
 const c=canvasOf(96,96),x=c.getContext('2d')!,d=x.createImageData(96,96),r=rnd(seed);
 for(let j=0;j<96;j++)for(let i=0;i<96;i++){
  const w=Math.sin(i*Math.PI/1.5)*Math.sin(j*Math.PI/1.5)*.5,v=base+amp*(w+(r()-.5)),o=(j*96+i)*4;
  d.data[o]=d.data[o+1]=d.data[o+2]=Math.max(0,Math.min(255,v));d.data[o+3]=255;}
 x.putImageData(d,0,0);return g.createPattern(c,'repeat')!;
}
/** 同時畫顏色與高度兩張圖。高度中性＝128，接縫是凹線、線跡是細小凸點。 */
class Garment{
 readonly col:HTMLCanvasElement;readonly hgt:HTMLCanvasElement;readonly a:CanvasRenderingContext2D;readonly h:CanvasRenderingContext2D;
 constructor(readonly W:number,readonly H:number,base:string,seed:number){
  this.col=canvasOf(W,H);this.hgt=canvasOf(W,H);this.a=this.col.getContext('2d')!;this.h=this.hgt.getContext('2d')!;
  this.a.fillStyle=base;this.a.fillRect(0,0,W,H);
  this.h.fillStyle=weavePattern(this.h,128,26,seed);this.h.fillRect(0,0,W,H);
  // 布料色澤的細微不均
  const r=rnd(seed+9);for(let i=0;i<260;i++){const x=r()*W,y=r()*H,R=30+r()*90,gr=this.a.createRadialGradient(x,y,0,x,y,R),t=r()<.5?'255,255,255':'0,0,0';gr.addColorStop(0,`rgba(${t},.022)`);gr.addColorStop(1,`rgba(${t},0)`);this.a.fillStyle=gr;this.a.fillRect(x-R,y-R,R*2,R*2);}
 }
 poly(pts:number[][],color:string){const {a,W,H}=this;a.fillStyle=color;a.beginPath();pts.forEach((p,i)=>i?a.lineTo(p[0]*W,p[1]*H):a.moveTo(p[0]*W,p[1]*H));a.closePath();a.fill();}
 /** 車縫線：高度凹陷＋兩側微鼓，顏色略暗，旁邊一排線跡。 */
 seam(pts:number[][],opt:{stitch?:boolean;w?:number;color?:string}={}){
  const {a,h,W,H}=this,w=opt.w??2.2;
  const path=(g:CanvasRenderingContext2D)=>{g.beginPath();pts.forEach((p,i)=>i?g.lineTo(p[0]*W,p[1]*H):g.moveTo(p[0]*W,p[1]*H));};
  h.lineCap=a.lineCap='round';h.lineJoin=a.lineJoin='round';
  h.strokeStyle='rgba(205,205,205,.55)';h.lineWidth=w*5;path(h);h.stroke();
  h.strokeStyle='#2a2a2a';h.lineWidth=w;path(h);h.stroke();
  a.strokeStyle=opt.color??'rgba(0,0,0,.42)';a.lineWidth=w*.9;path(a);a.stroke();
  a.strokeStyle='rgba(255,255,255,.05)';a.lineWidth=w*2.6;path(a);a.stroke();
  if(opt.stitch!==false){
   a.save();a.setLineDash([4,3]);a.strokeStyle='rgba(235,235,230,.13)';a.lineWidth=1;a.translate(w*1.9,w*1.2);path(a);a.stroke();a.restore();
  }
 }
 /** 拉鍊：深色齒帶。 */
 zip(pts:number[][],w=4){
  const {a,h,W,H}=this,path=(g:CanvasRenderingContext2D)=>{g.beginPath();pts.forEach((p,i)=>i?g.lineTo(p[0]*W,p[1]*H):g.moveTo(p[0]*W,p[1]*H));};
  a.lineCap=h.lineCap='butt';a.strokeStyle='#14161a';a.lineWidth=w;path(a);a.stroke();
  a.save();a.setLineDash([1.5,2]);a.strokeStyle='rgba(140,150,160,.55)';a.lineWidth=w*.5;path(a);a.stroke();a.restore();
  h.strokeStyle='#505050';h.lineWidth=w;path(h);h.stroke();
  h.save();h.setLineDash([1.5,2]);h.strokeStyle='#909090';h.lineWidth=w*.5;path(h);h.stroke();h.restore();
 }
 /** 在高度圖加凸起區塊（口袋蓋、補強片）。 */
 raise(pts:number[][],v=165){const {h,W,H}=this;h.fillStyle=`rgba(${v},${v},${v},.55)`;h.beginPath();pts.forEach((p,i)=>i?h.lineTo(p[0]*W,p[1]*H):h.moveTo(p[0]*W,p[1]*H));h.closePath();h.fill();}
 textures(){
  const t=(c:HTMLCanvasElement,srgb:boolean)=>{const x=new THREE.CanvasTexture(c);x.flipY=false;x.wrapS=THREE.RepeatWrapping;x.anisotropy=8;if(srgb)x.colorSpace=THREE.SRGBColorSpace;return x;};
  return {map:t(this.col,true),bump:t(this.hgt,false)};
 }
}
const rect=(u0:number,v0:number,u1:number,v1:number)=>[[u0,v0],[u1,v0],[u1,v1],[u0,v1]];

/* 色彩：低飽和的真實裝備配色 */
const C={pants:'#464a4f',pantsDark:'#3f4348',pantsPatch:'#2d3034',jacket:'#3e4f62',jacketLight:'#4a5d72',yoke:'#2b3644',trim:'#171b21',accent:'#8c6a44'};

/* 褲子：s（沿腿距離）→ v。髖在 s=0、膝 .44，下緣 HEM_S。 */
const LEG_TOP=-.06,HEM_S=.712;
const legV=(s:number)=>(s-LEG_TOP)/(HEM_S+.03-LEG_TOP);
function pantsGarment(){
 const G=new Garment(1024,1536,C.pants,11),K=legV(.44);
 // 膝部立體裁片
 G.poly([[.08,K-.085],[.42,K-.085],[.45,K+.075],[.05,K+.075]],C.pantsDark);
 G.seam([[.06,K-.075],[.15,K-.095],[.25,K-.1],[.35,K-.095],[.44,K-.075]]);
 G.seam([[.05,K+.07],[.15,K+.082],[.25,K+.088],[.35,K+.082],[.45,K+.07]]);
 G.seam([[.08,K-.08],[.05,K+.07]],{stitch:false});G.seam([[.42,K-.08],[.45,K+.07]],{stitch:false});
 for(const d of [-.022,-.004,.014])G.seam([[.12,K+d],[.25,K+d-.012],[.38,K+d]],{stitch:false,w:1.4});
 // 兩側車縫與內縫
 G.seam([[.0,0],[.0,1]]);G.seam([[1,0],[1,1]],{stitch:false});G.seam([[.5,legV(.05)],[.5,1]]);
 // 大腿外側貨袋：袋身、袋蓋、拉鍊
 const P0=legV(.11),P1=legV(.31);
 G.poly(rect(.035,P0,.205,P1),C.pantsDark);G.raise(rect(.035,P0,.205,P1),150);
 G.seam([[.035,P0],[.205,P0],[.205,P1],[.035,P1],[.035,P0]]);
 G.poly(rect(.03,P0-.008,.21,P0+.04),'#2a2c2f');G.raise(rect(.03,P0-.008,.21,P0+.04),185);
 G.seam([[.03,P0+.04],[.21,P0+.04]]);G.seam([[.03,P0-.008],[.21,P0-.008]],{stitch:false,w:1.6});
 G.zip([[.06,P0+.016],[.18,P0+.016]],3);
 // 前斜袋與臀袋
 G.zip([[.3,legV(-.02)],[.2,legV(.09)]],4);G.seam([[.32,legV(-.02)],[.22,legV(.09)]]);
 G.seam([[.68,legV(.0)],[.84,legV(.0)]]);G.zip([[.70,legV(.02)],[.82,legV(.02)]],3);
 // 內側通風拉鍊
 G.zip([[.46,legV(.06)],[.46,legV(.3)]],3);
 // 下擺：內側防割補強片、下緣滾邊
 const H0=legV(.59);
 G.poly(rect(.38,H0,.64,1),C.pantsPatch);G.raise(rect(.38,H0,.64,1),172);G.seam([[.38,1],[.38,H0],[.64,H0],[.64,1]]);
 G.poly(rect(0,legV(HEM_S-.012),1,1),'#1e2023');G.seam([[0,legV(HEM_S-.012)],[1,legV(HEM_S-.012)]],{w:1.8});
 // 雪沾在褲管下緣
 const a=G.a,g=a.createLinearGradient(0,legV(.56)*G.H,0,G.H);g.addColorStop(0,'rgba(220,228,236,0)');g.addColorStop(1,'rgba(220,228,236,.10)');a.fillStyle=g;a.fillRect(0,legV(.56)*G.H,G.W,G.H);
 return G;
}

/* 外套：s（沿脊椎，骨盆 0、頸 .5）→ v。u：0＝本人左側縫、.25＝前中、.5＝右側縫、.75＝後中 */
const TOR_BOT=-.15,TOR_TOP=.57;
const torV=(s:number)=>(TOR_TOP-s)/(TOR_TOP-TOR_BOT);
function jacketGarment(C:typeof palette){
 const G=new Garment(1536,1024,C.jacket,23);
 // 分割片：上身深色肩片、中段略亮的側片
 G.poly([[0,0],[1,0],[1,torV(.33)],[.84,torV(.30)],[.75,torV(.27)],[.66,torV(.30)],[.5,torV(.33)],[.34,torV(.26)],[.25,torV(.22)],[.16,torV(.26)],[0,torV(.33)]],C.yoke);
 G.seam([[0,torV(.33)],[.16,torV(.26)],[.25,torV(.22)],[.34,torV(.26)],[.5,torV(.33)],[.66,torV(.30)],[.75,torV(.27)],[.84,torV(.30)],[1,torV(.33)]]);
 G.poly([[.0,torV(.33)],[.08,torV(.29)],[.1,1],[.0,1]],C.jacketLight);G.poly([[.92,torV(.32)],[1,torV(.33)],[1,1],[.9,1]],C.jacketLight);
 G.poly([[.5,torV(.33)],[.42,torV(.29)],[.4,1],[.6,1],[.58,torV(.3)]],C.jacketLight);
 G.seam([[.08,torV(.29)],[.1,1]]);G.seam([[.92,torV(.3)],[.9,1]]);G.seam([[.42,torV(.29)],[.4,1]]);G.seam([[.58,torV(.3)],[.6,1]]);
 // 前襟：防風蓋片與拉鍊
 G.poly(rect(.238,0,.262,1),'#2a3542');G.raise(rect(.228,0,.272,1),170);G.seam([[.228,0],[.228,1]]);G.seam([[.272,0],[.272,1]]);G.zip([[.25,0],[.25,1]],5);
 // 胸袋、手暖袋
 G.zip([[.165,torV(.38)],[.2,torV(.27)]],4);G.seam([[.155,torV(.38)],[.19,torV(.27)]]);
 G.zip([[.135,torV(.14)],[.185,torV(.0)]],5);G.seam([[.125,torV(.14)],[.175,torV(.0)]]);
 G.zip([[.365,torV(.14)],[.315,torV(.0)]],5);G.seam([[.375,torV(.14)],[.325,torV(.0)]]);
 // 胸口小標（反光銀）與下擺抽繩
 G.poly(rect(.30,torV(.36),.335,torV(.33)),'#9aa3ac');
 G.seam([[0,torV(-.115)],[1,torV(-.115)]],{w:1.8});G.poly(rect(0,torV(-.138),1,1),C.trim);
 G.seam([[0,torV(-.138)],[1,torV(-.138)]],{stitch:false});
 // 背部：中線、後肩橫向分割
 G.seam([[.75,torV(.27)],[.75,1]]);G.seam([[.6,torV(.45)],[.75,torV(.48)],[.9,torV(.45)]]);
 if(C.yoke==='#192d46'){
  // Heat-bonded side panels, seam tape and a small embroidered ridge.
  for(const side of [-1,1]){
   const patch=(s:number,h:number)=>[.75+side*s,torV(h)]
   G.poly([patch(.12,.30),patch(.15,.33),patch(.143,-.135),patch(.098,-.135),patch(.108,.038)],'#ce431b')
   G.seam([patch(.12,.30),patch(.108,.038),patch(.098,-.135)],{color:'rgba(62,32,16,.58)',w:4.2})
   G.poly([patch(.046,.28),patch(.128,.31),patch(.126,.299),patch(.046,.269)],'#bac5ce')
  }
  G.poly([[.712,torV(.127)],[.736,torV(.158)],[.747,torV(.146)],[.766,torV(.169)],[.793,torV(.127)],[.765,torV(.152)],[.746,torV(.131)],[.736,torV(.143)]],'#ecddd8')
  G.poly(rect(.674,torV(-.084),.709,torV(-.105)),C.yoke)
 }
 return G;
}

/* 袖子：s（沿手臂，肩 0、肘 .29）→ v。u：0＝外側、.25＝肘尖、.5＝內側、.75＝肘窩 */
const ARM_TOP=-.11,CUFF_S=.487;
const armV=(s:number)=>(s-ARM_TOP)/(CUFF_S+.02-ARM_TOP);
function sleeveGarment(C:typeof palette){
 const G=new Garment(768,1024,C.jacket,31);
 G.poly([[0,0],[1,0],[1,armV(.10)],[.75,armV(.13)],[.5,armV(.10)],[.25,armV(.16)],[0,armV(.10)]],C.yoke);
 G.seam([[0,armV(.10)],[.25,armV(.16)],[.5,armV(.10)],[.75,armV(.13)],[1,armV(.10)]]);
 G.seam([[.5,armV(.1)],[.5,1]]);
 // 肘部立體片
 const E=armV(.29);
 G.poly([[.08,E-.1],[.42,E-.1],[.42,E+.1],[.08,E+.1]],C.jacketLight);
 G.seam([[.08,E-.1],[.42,E-.1]]);G.seam([[.08,E+.1],[.42,E+.1]]);
 for(const d of [-.03,.0,.03])G.seam([[.1,E+d],[.4,E+d]],{stitch:false,w:1.3});
 // 前臂雪票口袋（只取一處）與袖口魔鬼氈
 G.zip([[.03,armV(.34)],[.11,armV(.34)]],3);
 const F=armV(CUFF_S-.05);
 G.poly(rect(0,F,1,1),C.trim);G.seam([[0,F],[1,F]]);
 G.poly(rect(.12,F+.012,.3,.985),'#30383f');G.raise(rect(.12,F+.012,.3,.985),180);G.seam([[.12,F+.012],[.3,F+.012],[.3,.985],[.12,.985],[.12,F+.012]],{w:1.4});
 return G;
}

/* ───────── 斷面 ───────── */
// [s, 左右半徑, 前半徑, 後半徑, 中心前移]
const LEG=keyCurve([[LEG_TOP,.078,.082,.09,0],[-.02,.098,.1,.112,.0],[.03,.106,.106,.124,.0],[.12,.104,.106,.116,0],[.25,.097,.100,.098,0],[.36,.088,.094,.086,0],[.44,.083,.094,.080,.004],[.50,.080,.082,.080,.002],[.58,.078,.076,.084,.002],[.64,.078,.080,.084,.005],[HEM_S,.079,.082,.083,.007],[HEM_S+.03,.079,.082,.083,.007]]);
const ARM=keyCurve([[ARM_TOP,.062,.062,.062,0],[-.03,.076,.078,.076,0],[.05,.080,.082,.078,0],[.15,.072,.074,.070,0],[.25,.066,.066,.064,0],[.29,.064,.066,.062,0],[.36,.062,.062,.060,0],[.44,.056,.056,.055,0],[CUFF_S-.05,.053,.053,.052,0],[CUFF_S,.055,.055,.054,0]]);
const TORSO=keyCurve([[TOR_BOT,.212,.146,.192,.0],[-.09,.210,.144,.194,.0],[-.02,.208,.138,.196,0],[.04,.206,.134,.188,0],[.10,.202,.130,.166,0],[.17,.196,.130,.140,0],[.24,.196,.134,.124,0],[.36,.212,.132,.124,0],[.43,.212,.122,.114,0],[.48,.170,.102,.102,0],[.52,.112,.088,.088,0],[TOR_TOP,.074,.074,.074,0]]);

/** 環的 s 值：關節附近較密。 */
function ringStops(a:number,b:number,dense:[number,number][],fine:number,coarse:number){
 const out:number[]=[];let s=a;while(s<b){out.push(s);let step=coarse;for(const [c,w] of dense)if(Math.abs(s-c)<w)step=fine;s+=step;}out.push(b);return out;
}

interface LimbState{chain:Chain;S:number[];joint:Int16Array;U:Float32Array;sec:Float32Array;loft:Loft;X:Vec[];anchor:number;Wst:FoldField;Wa:FoldField;Wb:FoldField;C:Vec[];T:Vec[];lim:Float32Array;mir:number;jointAxis:Vec;axial:Float32Array}
const COS:Record<number,Float32Array>={},SIN:Record<number,Float32Array>={};
function trig(K:number){if(!COS[K]){COS[K]=new Float32Array(K+1);SIN[K]=new Float32Array(K+1);for(let k=0;k<=K;k++){COS[K][k]=Math.cos(k/K*TAU);SIN[K][k]=Math.sin(k/K*TAU);}}return [COS[K],SIN[K]];}

const _I=new V(),_o=new V(),_t=new V(),_c=new V();
/** 重建一段肢體。fa、fb＝第一、二組皺褶場的強度。 */
function buildLimb(L:LimbState,fa:number,fb:number,axialGain:number){
 const {chain,S,joint,U,sec,loft,X,anchor,Wst,Wa,Wb,C,T,lim,mir,axial}=L,K=loft.K,K1=loft.K1,[co,si]=trig(K),R=S.length;
 chain.update();
 for(let i=0;i<R;i++)lim[i]=chain.at(joint[i],U[i],C[i],T[i]);
 // 平行傳遞：從錨定環（關節的彎曲軸）往兩邊走，環不會扭轉
 X[anchor].copy(L.jointAxis).addScaledVector(T[anchor],-L.jointAxis.dot(T[anchor])).normalize();
 for(let i=anchor+1;i<R;i++)X[i].copy(X[i-1]).addScaledVector(T[i],-X[i-1].dot(T[i])).normalize();
 for(let i=anchor-1;i>=0;i--)X[i].copy(X[i+1]).addScaledVector(T[i],-X[i+1].dot(T[i])).normalize();
 const P=loft.pos;
 for(let i=0;i<R;i++){
  const c=C[i],t=T[i],x=X[i],J=chain.js[joint[i]];
  _t.crossVectors(t,x); // F＝T×X
  const f=_t,ox=mir*1;
  _I.copy(J.B).addScaledVector(t,-J.B.dot(t));const il=_I.length();if(il>1e-5)_I.divideScalar(il);
  const rx=sec[i*4],rf=sec[i*4+1],rb=sec[i*4+2],cz=sec[i*4+3],l=Math.max(.004,lim[i]);
  const base=i*(K+1);
  for(let k=0;k<K;k++){
   const w=Wst.W[base+k]+fa*Wa.W[base+k]+fb*Wb.W[base+k],ca=co[k],sa=si[k];
   const a=(rx+w)*ca,b=cz+((sa>0?rf:rb)+w)*sa;
   _o.set(0,0,0).addScaledVector(x,a*ox).addScaledVector(f,b);
   if(il>1e-5){const m=_o.dot(_I);if(m>0){const q=l*Math.tanh(m/l);_o.addScaledVector(_I,q-m);}}
   const o=(base+k)*3,ax=axial[base+k]*axialGain;
   P[o]=c.x+_o.x+t.x*ax;P[o+1]=c.y+_o.y+t.y*ax;P[o+2]=c.z+_o.z+t.z*ax;
  }
 }
 loft.finish();
}
function makeLimb(parent:THREE.Object3D,mat:THREE.Material,chain:Chain,stops:number[],split:number,jointS:number[],section:(s:number)=>number[],K:number,mir:number,vOf:(s:number)=>number,Rr:number,anchorS:number):LimbState{
 const R=stops.length,joint=new Int16Array(R),U=new Float32Array(R),sec=new Float32Array(R*4);
 stops.forEach((s,i)=>{const j=s<split?0:1;joint[i]=j;U[i]=s-jointS[j];const q=section(s);sec.set(q,i*4);});
 let anchor=0,best=1e9;stops.forEach((s,i)=>{const d=Math.abs(s-anchorS);if(d<best){best=d;anchor=i;}});
 // k 欄 → u：右手與左手共用貼圖，mir 只影響頂點位置
 const loft=new Loft(R,K,(i,k)=>[k/K,vOf(stops[i])],mat,mir,parent);
 return {chain,S:stops,joint,U,sec,loft,X:stops.map(()=>new V(1,0,0)),anchor,Wst:new FoldField(stops,K,Rr),Wa:new FoldField(stops,K,Rr),Wb:new FoldField(stops,K,Rr),
  C:stops.map(()=>new V()),T:stops.map(()=>new V(0,-1,0)),lim:new Float32Array(R),mir,jointAxis:new V(1,0,0),axial:new Float32Array(R*(K+1))};
}

/* ───────── X 光骨骼幾何 ───────── */
const strip=(g:THREE.BufferGeometry)=>{const n=g.index?g.toNonIndexed():g;for(const k of Object.keys(n.attributes))if(k!=='position'&&k!=='normal')n.deleteAttribute(k);return n;};
const merge=(l:THREE.BufferGeometry[])=>mergeGeometries(l.map(strip))!;
const ell=(r:number[],p:number[],rot:number[]=[0,0,0])=>{const g=new THREE.SphereGeometry(1,14,10);g.scale(r[0],r[1],r[2]);g.rotateX(rot[0]);g.rotateY(rot[1]);g.rotateZ(rot[2]);g.translate(p[0],p[1],p[2]);return g;};
/** 長骨：a 到 b，兩端膨大。 */
function longBone(a:number[],b:number[],ra:number,rb:number,flare=1.5){
 const A=new V(a[0],a[1],a[2]),d=new V(b[0],b[1],b[2]).sub(A),L=d.length();
 const g=new THREE.LatheGeometry([[0,0],[ra*flare*.8,L*.005],[ra*flare,L*.05],[ra*1.05,L*.16],[ra*.86,L*.32],[rb*.86,L*.68],[rb*1.05,L*.84],[rb*flare,L*.95],[rb*flare*.8,L*.995],[0,L]].map(p=>new THREE.Vector2(p[0],p[1])),12);
 g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(Y,d.divideScalar(L)));g.translate(A.x,A.y,A.z);return g;
}
const tubeG=(pts:number[][],r:number,seg=16,rad=6)=>new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p=>new V(p[0],p[1],p[2]))),seg,r,rad,false);
/** 股骨：原點＝膝、+y＝髖；lat＝外側。 */
const femurGeo=(lat:number)=>merge([
 longBone([lat*.004,.02,-.002],[lat*.045,.392,-.006],.0135,.0155,1.15),
 ell([.0215,.026,.03],[lat*.021,.002,-.004]),ell([.0215,.026,.03],[-lat*.021,.002,-.004]),
 longBone([lat*.046,.388,-.004],[lat*.006,.436,.0],.0125,.0125,1.1),
 ell([.0245,.0245,.0245],[0,.44,0]),ell([.0155,.027,.021],[lat*.058,.408,-.008]),ell([.011,.014,.013],[lat*.008,.362,-.012]),
]);
/** 脛骨＋腓骨：原點＝踝、+y＝膝。 */
const tibiaGeo=(lat:number)=>merge([
 longBone([.0,.012,.002],[.0,.398,-.002],.0125,.0165,1.25),
 ell([.036,.0135,.027],[0,.404,-.002]),ell([.012,.018,.012],[0,.37,.022]),ell([.0095,.018,.0145],[-lat*.0175,.002,.002]),
 longBone([lat*.031,.382,-.016],[lat*.0255,.012,-.008],.0058,.0062,1.6),ell([.0085,.021,.0125],[lat*.0265,-.004,-.009]),
]);
const humerusGeo=(lat:number)=>merge([longBone([0,.012,0],[0,.27,0],.0125,.0115,1.45),ell([.023,.023,.023],[-lat*.004,.278,-.002]),ell([.021,.012,.012],[0,.012,0])]);
const forearmGeo=(lat:number)=>merge([longBone([lat*.012,.012,0],[lat*.012,.25,0],.0085,.0068,1.5),longBone([-lat*.012,.0,0],[-lat*.009,.25,0],.0063,.0085,1.55)]);
function handGeo(lat:number){
 const parts:THREE.BufferGeometry[]=[ell([.024,.012,.009],[0,.008,0])];
 for(let i=0;i<5;i++){
  const x=(i-1.7)*.0115,ang=(i-1.7)*.07;if(i===0){parts.push(longBone([lat*-.022,.0,.006],[lat*-.046,.04,.02],.004,.0036,1.3),longBone([lat*-.046,.04,.02],[lat*-.05,.066,.03],.0034,.003,1.3));continue;}
  const a=[lat*x,.016,0],b=[lat*(x+ang*.06),.07,0],c=[lat*(x+ang*.08),.095,.018],d=[lat*(x+ang*.08),.09,.042];
  parts.push(longBone(a,b,.0038,.0036,1.3),longBone(b,c,.0034,.003,1.3),longBone(c,d,.003,.0026,1.3));
 }
 return merge(parts);
}
function pelvisGeo(){
 const parts:THREE.BufferGeometry[]=[ell([.042,.062,.019],[0,.07,-.058],[.45,0,0])];
 for(const s of [-1,1]){
  parts.push(ell([.016,.074,.058],[s*.098,.088,-.008],[.05,s*-.5,s*-.3]));                    // 髂骨翼
  parts.push(tubeG([[s*.09,.0,-.002],[s*.058,-.04,.042],[s*.012,-.046,.058]],.0105,10));       // 恥骨支
  parts.push(tubeG([[s*.09,.0,-.002],[s*.078,-.062,-.024],[s*.04,-.072,.0],[s*.012,-.046,.058]],.0115,14)); // 坐骨
  parts.push(new THREE.TorusGeometry(.026,.0065,6,16).rotateY(Math.PI/2).translate(s*.082,0,0)); // 髖臼
 }
 return merge(parts);
}
function ribsGeo(){
 const parts:THREE.BufferGeometry[]=[];
 for(let i=0;i<11;i++){
  const y=.145-.0255*i,rx=.078+.056*Math.sin(Math.PI*Math.min(1,(i+1.5)/11.5))**.7,rz=.062+.03*Math.sin(Math.PI*Math.min(1,(i+1)/12)),drop=.022+.0035*i,last=i>=9;
  for(const s of [-1,1]){
   const pts:number[][]=[];const end=last?.62:1;
   for(let j=0;j<=10;j++){const t=j/10*end,a=-Math.PI/2+t*Math.PI;pts.push([s*Math.cos(a)*rx,y-drop*t*2+.008*Math.sin(t*Math.PI),Math.sin(a)*rz]);}
   parts.push(tubeG(pts,i<2?.0042:.0036,16,5));
  }
 }
 parts.push(ell([.016,.066,.0065],[0,.06,.09],[.12,0,0]));
 for(const s of [-1,1])parts.push(ell([.05,.058,.0055],[s*.085,.09,-.082],[.2,s*.5,s*.15])); // 肩胛骨
 return merge(parts);
}
function skullGeo(){
 return merge([ell([.073,.078,.092],[0,.022,-.004]),ell([.062,.05,.07],[0,-.02,.02]),
  tubeG([[-.056,-.03,-.012],[-.05,-.075,.036],[0,-.094,.074],[.05,-.075,.036],[.056,-.03,-.012]],.0095,18),
  ell([.018,.012,.012],[-.03,-.002,.082]),ell([.018,.012,.012],[.03,-.002,.082])]);
}

/* ───────── 安全帽 ───────── */
function helmetTextures(){
 const W=1024,H=512,c=canvasOf(W,H),b=canvasOf(W,H),g=c.getContext('2d')!,h=b.getContext('2d')!;
 g.fillStyle='#737a83';g.fillRect(0,0,W,H);h.fillStyle='#808080';h.fillRect(0,0,W,H);
 const r=rnd(5);for(let i=0;i<6000;i++){g.fillStyle=`rgba(255,255,255,${r()*.016})`;g.fillRect(r()*W,r()*H,2,2);} // 霧面塗裝
 // 下半圈的硬殼：深色分界
 g.fillStyle='#4a4f56';g.fillRect(0,H*.78,W,H*.22);h.fillStyle='#6a6a6a';h.fillRect(0,H*.775,W,3);
 // 通風口：頂部一圈縱向長孔（u＝方位角；0＝前方），座標 v 由頂往下
 const slot=(u:number,v:number,len:number,w:number,tilt:number)=>{
  for(const [x,col,hc] of [[u*W,'#0b0c0e','#101010'],[u*W+W,'#0b0c0e','#101010'],[u*W-W,'#0b0c0e','#101010']] as [number,string,string][]){
   g.save();g.translate(x,v*H);g.rotate(tilt);g.fillStyle='rgba(120,130,140,.28)';g.beginPath();g.roundRect(-w/2-2,-len/2-2,w+4,len+4,w/2+2);g.fill();g.fillStyle=col;g.beginPath();g.roundRect(-w/2,-len/2,w,len,w/2);g.fill();g.restore();
   h.save();h.translate(x,v*H);h.rotate(tilt);h.fillStyle=hc;h.beginPath();h.roundRect(-w/2,-len/2,w,len,w/2);h.fill();h.restore();
  }
 };
 for(const u of [.0,.07,.93,.14,.86])slot(u,.46,90,17,(u>.5?u-1:u)*.8);
 for(const u of [.36,.43,.5,.57,.64])slot(u,.42,110,17,(.5-u)*.9);
 for(const u of [.2,.8])slot(u,.3,70,15,u<.5?1.3:-1.3);
 // 中央隆起線
 h.strokeStyle='rgba(180,180,180,.6)';h.lineWidth=12;for(const u of [.25,.75]){h.beginPath();h.moveTo(u*W,0);h.lineTo(u*W,H*.72);h.stroke();}
 // 小標
 g.fillStyle='rgba(40,44,50,.75)';g.font='600 22px "Segoe UI",Arial,sans-serif';g.save();g.translate(W*.25,H*.66);g.textAlign='center';g.fillText('SKI LAB',0,0);g.restore();
 const t=(x:HTMLCanvasElement,s:boolean)=>{const q=new THREE.CanvasTexture(x);q.wrapS=THREE.RepeatWrapping;q.anisotropy=8;if(s)q.colorSpace=THREE.SRGBColorSpace;return q;};
 return {map:t(c,true),bump:t(b,false)};
}
function lensTexture(){
 const c=canvasOf(256,128),g=c.getContext('2d')!,l=g.createLinearGradient(0,0,0,128);
 l.addColorStop(0,'#55708f');l.addColorStop(.4,'#9a8f7e');l.addColorStop(.7,'#c58f55');l.addColorStop(1,'#8d5f38');g.fillStyle=l;g.fillRect(0,0,256,128);
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}
function strapTexture(){
 const c=canvasOf(512,64),g=c.getContext('2d')!;g.fillStyle='#1f2226';g.fillRect(0,0,512,64);g.fillStyle='#3a4552';g.fillRect(0,24,512,16);
 g.strokeStyle='rgba(255,255,255,.08)';for(let i=0;i<64;i++){g.beginPath();g.moveTo(i*8,0);g.lineTo(i*8+6,64);g.stroke();}
 g.fillStyle='rgba(200,206,212,.6)';g.font='600 13px "Segoe UI",Arial,sans-serif';for(let i=0;i<4;i++)g.fillText('SKI LAB',30+i*128,37);
 const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=THREE.RepeatWrapping;return t;
}
const HA=.113,HB=.120,HC=.137; // 帽殼半軸（左右、上下、前後）
/** 帽殼下緣（離頂角，弧度）：前方在眉上、兩側蓋耳、後方到後腦下方。az：0＝前。 */
const brim=(az:number)=>{const c=Math.cos(az);return 1.32+.56*sstep(.75,-.1,c)+.16*sstep(-.1,-.95,c);};
function shellAt(az:number,pol:number,off=0){
 const s=Math.sin(pol),c=Math.cos(pol),sq=Math.pow(Math.abs(s),.86)*Math.sign(s);
 const back=Math.cos(az)<0?1+.05*Math.sin(pol)*(-Math.cos(az)):1;
 return [Math.sin(az)*sq*(HA+off),c*(HB+off)+.022,Math.cos(az)*sq*(HC+off)*back-.012];
}

/* ───────── 手套 ───────── */
function gloveGeo(lat:number){
 const parts:THREE.BufferGeometry[]=[];
 const add=(g:THREE.BufferGeometry)=>{parts.push(g);return g;};
 const back=roundedBox(.026,.098,.082,.011);back.rotateY(Math.PI/2);back.translate(0,0,0);// 掌背厚實的保暖層
 back.rotateY(-Math.PI/2);back.translate(lat*.036,-.002,-.02);add(back);
 add(ell([.018,.046,.03],[lat*.022,-.002,-.04]));
 for(let i=0;i<4;i++){
  const y=.033-i*.0215,r=.0122-(i===3?.0012:0),R=.0255;
  const pts:number[][]=[];for(let j=0;j<=7;j++){const a=-.25+j/7*(Math.PI*1.32);pts.push([lat*Math.cos(a)*R*(1.28-.05*j*.5),y,Math.sin(a)*R*1.18+.002]);}
  add(tubeG(pts,r,16,8));
 }
 add(tubeG([[lat*.03,.042,-.05],[lat*.0,.052,-.042],[-lat*.03,.05,-.012],[-lat*.034,.046,.012]],.0135,12,8)); // 拇指
 return merge(parts);
}

const palette = C;
export function createFigure(naeba=false):Figure{
 const colors = naeba ? {...palette,jacket:'#ec5326',jacketLight:'#ff772b',yoke:'#192d46'} : palette;
 const root=new THREE.Group();root.name='figure';
 const cloth=(t:{map:THREE.Texture;bump:THREE.Texture},rough:number,bump:number,sheen=.35)=>new THREE.MeshPhysicalMaterial({map:t.map,bumpMap:t.bump,bumpScale:bump,roughness:rough,metalness:0,sheen,sheenRoughness:.6,sheenColor:new THREE.Color(0x8b9bb0),envMapIntensity:.85});
 const pantsMat=cloth(pantsGarment().textures(),.82,.85),jacketMat=cloth(jacketGarment(colors).textures(),.68,1.3,.25),sleeveMat=cloth(sleeveGarment(colors).textures(),.68,1.3,.25);
 const glass=xrayShellMaterial(),glassThin=xrayShellMaterial(0x0b1a2e,0xa8d8ff,.46,.92);
 const swaps:{m:THREE.Mesh;off:THREE.Material;on:THREE.Material|null}[]=[];
 const reg=<T extends THREE.Mesh>(m:T,on:THREE.Material|null=glassThin)=>{swaps.push({m,off:m.material as THREE.Material,on});return m;};

 /* ── 腿 ── */
 const legStops=ringStops(LEG_TOP,HEM_S,[[.44,.13],[.0,.13],[.64,.06]],.0065,.014);
 const legs=[1,-1].map(mir=>{
  const P=[new V(),new V(),new V(),new V()];
  const stops=[...legStops,HEM_S+.006,HEM_S+.03];
  const L=makeLimb(root,pantsMat,new Chain(P,[.13,.066]),stops,.22,[0,.44],s=>{const q=LEG(Math.min(HEM_S,s));return s>HEM_S?[q[0]*(.98-(s-HEM_S)*6),q[1]*(.98-(s-HEM_S)*6),q[2]*(.98-(s-HEM_S)*6),q[3]]:q;},52,mir,legV,.095,.44);
  const r=rnd(mir>0?77:41),j=(a:number)=>a+(r()-.5)*.25;
  const {Wst,Wa,Wb}=L,PI=Math.PI;
  // 隨屈膝：膝窩橫向擠壓褶、膝前張力褶、髕骨隆起
  for(const [d,a] of [[-.078,.0065],[-.046,.0095],[-.016,.0125],[.018,.012],[.05,.0095],[.082,.006]] as [number,number][])Wa.ridge(j(PI*1.5-1.0),.44+d+.006,j(PI*1.5+1.0),.44+d-.006,.0105,a);
  Wa.bump(PI/2,.44,.5,.036,.0145);Wa.bump(PI/2,.378,.9,.016,-.004);Wa.bump(PI/2,.505,.9,.016,-.0045);
  Wa.ridge(j(.15),.322,j(1.05),.402,.013,.0095);Wa.ridge(j(3.0),.322,j(2.1),.402,.013,.0095);
  Wa.ridge(j(.35),.565,j(1.1),.482,.0125,.0085);Wa.ridge(j(2.8),.565,j(2.05),.482,.0125,.0085);
  Wa.ridge(j(5.3),.36,j(6.1),.40,.012,.006);Wa.ridge(j(4.1),.36,j(3.4),.40,.012,.006);
  // 隨屈髖：鼠蹊前方的橫褶
  for(const [s,a] of [[.03,.012],[.075,.0115],[.125,.0085],[.18,.006]] as [number,number][])Wb.ridge(j(.45),s+.01,j(2.7),s-.01,.0135,a);
  Wb.ridge(j(.2),.20,j(1.0),.08,.015,.008);
  // 靜態垂墜：小腿長褶、褲管堆疊
  Wst.ridge(j(1.0),.52,j(1.5),.67,.014,.0055);Wst.ridge(j(2.3),.54,j(1.95),.68,.014,.005);Wst.ridge(j(4.2),.50,j(4.75),.67,.016,.006);Wst.ridge(j(5.45),.52,j(6.0),.68,.015,.0055);
  Wst.ridge(j(.3),.60,j(2.9),.625,.011,.0058);Wst.ridge(j(3.2),.63,j(6.0),.60,.011,.0058);Wst.ridge(j(.9),.655,j(3.4),.665,.0095,.0045);Wst.ridge(j(4.0),.665,j(5.9),.648,.0095,.0045);
  Wst.ridge(j(.1),.2,j(.25),.34,.02,.0045);Wst.ridge(j(3.6),.1,j(3.9),.3,.022,.005);Wst.ridge(j(5.6),.1,j(5.2),.3,.024,.005);
  Wst.bump(.72,.205,.42,.085,.0085); // 貨袋鼓起
  // 下擺：前短後長，蓋住靴筒
  const K1=L.loft.K1,K=L.loft.K;for(let i=0;i<L.S.length;i++){const w=sstep(.56,HEM_S,L.S[i]);for(let k=0;k<=K;k++)L.axial[i*K1+k]=w*(.016*-Math.sin(k/K*TAU));}
  reg(L.loft.mesh);return L;
 });

 const seat=reg(new THREE.Mesh(new THREE.SphereGeometry(1,24,16),new THREE.MeshStandardMaterial({color:0x4a4e53,roughness:.85})),null);seat.scale.set(.125,.1,.1);seat.castShadow=true;root.add(seat);

 /* ── 手臂 ── */
 const armStops=ringStops(ARM_TOP,CUFF_S,[[.29,.1],[.0,.09]],.0065,.013);
 const arms=[-1,1].map(mir=>{
  const P=[new V(),new V(),new V(),new V()];
  const L=makeLimb(root,sleeveMat,new Chain(P,[.075,.05]),armStops,.145,[0,.29],s=>ARM(s),40,mir,armV,.07,.29);
  const r=rnd(mir>0?19:53),j=(a:number)=>a+(r()-.5)*.3,{Wst,Wa,Wb}=L,PI=Math.PI;
  // 隨屈肘：肘窩堆疊、肘尖放射褶
  for(const [d,a] of [[-.06,.0055],[-.03,.0085],[.0,.0105],[.03,.0085],[.062,.0055]] as [number,number][])Wa.ridge(j(PI*1.5-1.1),.29+d+.006,j(PI*1.5+1.1),.29+d-.006,.0095,a);
  Wa.ridge(j(.2),.21,j(1.3),.28,.012,.0065);Wa.ridge(j(2.9),.21,j(1.8),.28,.012,.0065);Wa.ridge(j(.3),.37,j(1.3),.30,.012,.0055);
  // 隨手臂抬起：腋下與肩前的褶
  Wb.ridge(j(3.6),.03,j(5.0),.07,.014,.009);Wb.ridge(j(3.4),.09,j(5.2),.12,.014,.007);Wb.ridge(j(.3),.0,j(1.2),.11,.018,.006);
  // 靜態：袖子寬鬆的長褶、袖口收束
  Wst.ridge(j(.9),.1,j(1.5),.25,.016,.004);Wst.ridge(j(4.2),.12,j(4.6),.26,.016,.0045);Wst.ridge(j(2.6),.34,j(3.0),.43,.014,.0035);Wst.ridge(j(5.6),.33,j(5.2),.43,.014,.004);
  Wst.ridge(j(.2),.442,j(3.0),.447,.008,.0034);Wst.ridge(j(3.4),.45,j(6.0),.444,.008,.0034);
  reg(L.loft.mesh);return L;
 });

 /* ── 外套軀幹 ── */
 const torStops=ringStops(TOR_BOT,TOR_TOP,[[-.1,.14],[.1,.14],[.46,.1]],.0085,.016);
 const TR=torStops.length,TK=64;
 const torso=new Loft(TR+2,TK,(i,k)=>[k/TK,torV(i<2?TOR_BOT:torStops[i-2])],jacketMat,-1,root);
 reg(torso.mesh);
 const tS=[TOR_BOT+.0,TOR_BOT+.0,...torStops],tW=new FoldField(tS,TK,.16),tB=new FoldField(tS,TK,.16),tTw=new FoldField(tS,TK,.16);
 {const r=rnd(101),j=(a:number)=>a+(r()-.5)*.22;
  // 靜態：下擺與袖籠的布料
  tW.ridge(j(.5),-.14,j(.8),.0,.02,.006);tW.ridge(j(2.4),-.14,j(2.1),.0,.02,.006);tW.ridge(j(4.0),-.145,j(4.3),.02,.024,.0065);tW.ridge(j(5.4),-.145,j(5.0),.02,.024,.0065);
  tW.ridge(j(.1),.37,j(.9),.28,.018,.0055);tW.ridge(j(3.0),.37,j(2.3),.28,.018,.0055);tW.ridge(j(3.4),.38,j(4.0),.29,.02,.0055);tW.ridge(j(6.1),.38,j(5.5),.29,.02,.0055);
  tW.bump(.82,-.02,.34,.065,.006);tW.bump(2.32,-.02,.34,.065,.006); // 手暖袋
  if(naeba){
    tW.ridge(3.8,-.04,5.23,.012,.017,.0067)
    tW.ridge(4.5,-.084,5.68,-.041,.02,.0095)
    tW.ridge(3.72,.253,4.37,.112,.017,.0068)
    tW.ridge(5.2,.118,5.8,.255,.014,.0084)
    tW.ridge(3.72,.051,4.53,.085,.023,-.005)
  }
  // 隨前傾：腹前橫褶、背後張力
  for(const [s,a] of [[-.06,.011],[-.015,.0135],[.035,.0125],[.09,.0095],[.145,.006]] as [number,number][])tB.ridge(j(.35),s+.008,j(2.8),s-.008,.0145,a);
  tB.ridge(j(3.6),.06,j(5.8),.09,.02,.004);
  // 隨上身扭轉：斜向褶
  for(const [a,s] of [[.2,.0],[1.0,-.03],[1.9,-.04],[3.3,.0],[4.2,-.04],[5.2,-.02]] as [number,number][])tTw.ridge(j(a),s,j(a+.9),s+.2,.018,.0065);
 }
 const tAx=new Float32Array((TR+2)*(TK+1)),tFwd=new Float32Array((TR+2)*(TK+1));
 for(let i=2;i<TR+2;i++)for(let k=0;k<=TK;k++){
  const s=tS[i],hem=sstep(.1,TOR_BOT,s),sa=Math.sin(k/TK*TAU);
  tAx[i*(TK+1)+k]=hem*Math.max(0,sa)**1.4; tFwd[i*(TK+1)+k]=hem*Math.max(0,sa)**2;
 }

 /* ── 領口、面罩、頭部 ── */
 const head=new THREE.Group();root.add(head);
 const collarGroup=new THREE.Group();root.add(collarGroup);
 const CK=48,collarGeo=gridGeo(10,CK,(i,k)=>{
  const gap=.16; // 前方留開口
  const a=Math.PI/2+gap+(TAU-2*gap)*k/CK,t=i/10,y=-.035+.115*t,r=.083-.012*t+.004*Math.sin(t*Math.PI);
  const lean=.018*t;return [Math.cos(a)*(r),y+(Math.sin(a)>0?-.012:.012)*t,Math.sin(a)*(r+.006)-lean];
 },{uv:(i,k)=>[k/CK*.5+.5,1-i/10*.1]});
 const fabricHead=new THREE.MeshPhysicalMaterial({color:0x2a3340,roughness:.7,sheen:.4,sheenRoughness:.6,sheenColor:new THREE.Color(0x8b9bb0),side:THREE.DoubleSide});
 const collar=reg(new THREE.Mesh(collarGeo,fabricHead));collar.castShadow=collar.receiveShadow=true;collarGroup.add(collar);
 // The loose hood is anchored at the back of the collar and rides with
 // the spine. Its rolled binding, gathered crown and lining are separate.
 if(naeba){
  const pt=(u:number,v:number)=>{
   const c=Math.sqrt(Math.max(.001,1-u*u)),t=v*Math.PI
   const wave=Math.sin(15*u+v*4.65)*.0033+Math.sin(21*u-v*10)*.0017
   const x=u*(.128+.022*v+.017*Math.sin(t))
   const y=.035-.256*v*c-.096*v*(1-c)-.021*u*u-.027*Math.sin(t)*c+wave
   const z=-(.034+.076*c+.041*v*c+.048*Math.sin(t)*c+.035*v-.007*u*u+wave*1.9)
   return [x,y,z]
  }
  const hoodMat=fabricHead.clone();hoodMat.color.set(0x1d3047)
  const shell=reg(new THREE.Mesh(gridGeo(24,56,(i,k)=>pt(k/28-1,i/24)),hoodMat))
  shell.castShadow=shell.receiveShadow=true;collarGroup.add(shell)
  const hemMat=new THREE.MeshStandardMaterial({color:0x344358,roughness:.78})
  const welt=(points:number[][],width:number)=>{
   const o=reg(new THREE.Mesh(tubeG(points,width,32,6),hemMat))
   o.castShadow=o.receiveShadow=true;collarGroup.add(o)
  }
  welt(Array.from({length:29},(_,k)=>pt(k/14-1,1)),.0053)
  welt(Array.from({length:29},(_,k)=>pt(k/14-1,.08)),.0047)
  for(let s of [-1,1])welt(Array.from({length:12},(_,k)=>pt(s*(.46-.139*k/11),k/11)),.0017)
 }
 const zipPull=new THREE.Mesh(new THREE.BoxGeometry(.008,.024,.002),new THREE.MeshStandardMaterial({color:0x8d939a,metalness:.9,roughness:.35}));zipPull.position.set(.0,-.02,.09);collarGroup.add(zipPull);
 const knit=(()=>{const c=canvasOf(128,128),g=c.getContext('2d')!;g.fillStyle='#808080';g.fillRect(0,0,128,128);g.strokeStyle='#a8a8a8';g.lineWidth=2;for(let i=0;i<32;i++){g.beginPath();g.moveTo(i*4,0);g.lineTo(i*4,128);g.stroke();}const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(5,3);return t;})();
 const gaiterMat=new THREE.MeshStandardMaterial({color:0x323a44,roughness:.92,bumpMap:knit,bumpScale:.9});
 const faceGeo=gridGeo(24,36,(i,k)=>{const t=i/24,a=k/36*TAU;
  // 由下顎到頭頂的臉型：鼻樑與下巴做出面罩輪廓
  const y=-.135+.24*t,w=.058+.03*Math.sin(Math.min(1,t*1.6)*Math.PI/2),c=Math.cos(a),s=Math.sin(a),front=Math.max(0,s);
  const nose=.018*Math.exp(-(((y+.02)/.022)**2))*Math.exp(-((c/.22)**2)),chin=.012*Math.exp(-(((y+.095)/.024)**2))*front;
  const depth=.074+.022*Math.sin(Math.min(1,t*1.4)*Math.PI/2);
  return [c*w,y,s*(depth+nose+chin)+.006];
 },{closed:true});
 const face=reg(new THREE.Mesh(faceGeo,gaiterMat));face.castShadow=true;head.add(face);
 const neck=reg(new THREE.Mesh(new THREE.CylinderGeometry(.062,.07,1,20,1,true),gaiterMat));neck.castShadow=true;root.add(neck);
 const ht=helmetTextures();
 const helmetMat=new THREE.MeshPhysicalMaterial({map:ht.map,bumpMap:ht.bump,bumpScale:2.2,roughness:.44,clearcoat:.25,clearcoatRoughness:.5,envMapIntensity:.9});
 const HN=26,HK=72,helmetGeo=gridGeo(HN+3,HK,(i,k)=>{
  const az=k/HK*TAU;
  if(i<=HN){const pol=brim(az)*Math.pow(i/HN,.9);return shellAt(az,pol);}
  // 下緣捲邊：厚度 12mm
  const pol=brim(az),e=i-HN,p=shellAt(az,pol+.03*Math.min(e,1),-.004*e);p[1]+=.0;return p;
 },{closed:true,uv:(i,k)=>[k/HK,Math.min(1,i/HN)]});
 const helmet=reg(new THREE.Mesh(helmetGeo,helmetMat));helmet.castShadow=helmet.receiveShadow=true;head.add(helmet);
 const padMat=new THREE.MeshStandardMaterial({color:0x17191c,roughness:.92,bumpMap:knit,bumpScale:.5});
 for(const s of [-1,1]){
  const pad=reg(new THREE.Mesh(new THREE.SphereGeometry(1,20,14),padMat));pad.scale.set(.016,.046,.042);pad.position.set(s*.098,-.05,-.01);head.add(pad);
  const strap=reg(new THREE.Mesh(tubeG([[s*.09,-.09,.0],[s*.082,-.125,.024],[s*.05,-.152,.05],[0,-.158,.062]],.0042,14,5),padMat));head.add(strap);
 }
 // 護目鏡：外形彎成柱面
 const bend=(g:THREE.BufferGeometry,R:number)=>{const p=g.getAttribute('position') as THREE.BufferAttribute;
  for(let i=0;i<p.count;i++){const x=p.getX(i),y=p.getY(i),z=p.getZ(i),a=x/R,ry=y*y*.9;p.setXYZ(i,Math.sin(a)*(R+z),y,Math.cos(a)*(R+z)-R-ry);}g.computeVertexNormals();return g;};
 const rr=(w:number,h:number,r:number)=>{const s=new THREE.Shape(),x=w/2,y=h/2;s.moveTo(-x+r,-y);s.quadraticCurveTo(0,-y*1.12,x-r,-y);s.quadraticCurveTo(x,-y,x,-y+r);s.lineTo(x,y-r);s.quadraticCurveTo(x,y,x-r,y);s.lineTo(-x+r,y);s.quadraticCurveTo(-x,y,-x,y-r);s.lineTo(-x,-y+r);s.quadraticCurveTo(-x,-y,-x+r,-y);return s;};
 const gogMat=new THREE.MeshPhysicalMaterial({color:0x17191d,roughness:.5,clearcoat:.2});
 const fs=rr(.192,.098,.03);fs.holes.push(new THREE.Path(rr(.17,.078,.024).getPoints(16)));
 const gogFrame=reg(new THREE.Mesh(bend(new THREE.ExtrudeGeometry(fs,{depth:.026,bevelEnabled:true,bevelSize:.0025,bevelThickness:.003,bevelSegments:2,curveSegments:10,steps:1}),.125),gogMat));gogFrame.castShadow=true;gogFrame.position.set(0,-.012,.108);head.add(gogFrame);
 const lensGeo=gridGeo(14,40,(i,k)=>{const x=(k/40-.5)*.176,y=(i/14-.5)*.084,yb=y-(Math.abs(x)<.03?(1-Math.abs(x)/.03)*.008*(y<-.02?1:0):0),a=x/.125,R=.125+.024;return [Math.sin(a)*R,yb,Math.cos(a)*R-R+.022-y*y*1.8];},{uv:(i,k)=>[k/40,i/14]});
 const lensMat=new THREE.MeshPhysicalMaterial({map:lensTexture(),metalness:.78,roughness:.08,clearcoat:1,clearcoatRoughness:.04,envMapIntensity:1.8});
 const lens=reg(new THREE.Mesh(lensGeo,lensMat),glass);lens.position.set(0,-.012,.108);head.add(lens);
 const foam=reg(new THREE.Mesh(bend(new THREE.ExtrudeGeometry((()=>{const s=rr(.184,.092,.03);s.holes.push(new THREE.Path(rr(.15,.06,.02).getPoints(12)));return s;})(),{depth:.012,bevelEnabled:false,curveSegments:8}),.125),padMat));foam.position.set(0,-.012,.094);head.add(foam);
 // 鏡帶：沿帽殼繞一圈
 const strapMat=new THREE.MeshStandardMaterial({map:strapTexture(),roughness:.8,side:THREE.DoubleSide});
 const SK=64,strapGeo=gridGeo(2,SK,(i,k)=>{const az=.72+(TAU-1.44)*k/SK,e=i/2-.5,pol=1.45+e*.27-.09*Math.cos(az);return shellAt(az,pol,.0035);},{uv:(i,k)=>[k/SK*1.6,i/2]});
 const strap=reg(new THREE.Mesh(strapGeo,strapMat));strap.castShadow=true;head.add(strap);

 /* ── 手套、雪杖 ── */
 const gloveMat=new THREE.MeshStandardMaterial({color:0x1f2125,roughness:.68,bumpMap:knit,bumpScale:.3});
 const palmMat=new THREE.MeshStandardMaterial({color:0x34363a,roughness:.75});
 const carbon=new THREE.MeshPhysicalMaterial({color:0x4a5058,roughness:.32,metalness:.75,clearcoat:.5});
 const gripMat=new THREE.MeshStandardMaterial({color:0x1b1c1f,roughness:.82});
 const steelP=new THREE.MeshStandardMaterial({color:0xb8bfc6,metalness:1,roughness:.3});
 const gloves=[1,-1].map(lat=>{
  const g=new THREE.Group();root.add(g);
  const m=reg(new THREE.Mesh(gloveGeo(lat),gloveMat));m.castShadow=true;g.add(m);
  const patch=new THREE.Mesh(roundedBox(.004,.05,.05,.0015),palmMat);patch.position.set(lat*.052,.0,-.02);g.add(patch);
  const cuffGeo=gridGeo(10,28,(i,k)=>{const a=k/28*TAU,t=i/10,r=.044+.024*t*t+.002*Math.sin(t*9);return [Math.cos(a)*r*1.02,t*.125,Math.sin(a)*r*.92];},{closed:true});
  const cuff=reg(new THREE.Mesh(cuffGeo,gloveMat));cuff.castShadow=true;root.add(cuff);
  return {g,cuff,patch};
 });
 const poleGeo=(()=>{
  const shaft=new THREE.CylinderGeometry(.0085,.0058,1.14,12,1,true);shaft.translate(0,.61,0);
  const grip=new THREE.LatheGeometry([[0,1.11],[.013,1.115],[.0165,1.14],[.0155,1.17],[.0175,1.195],[.0155,1.22],[.0175,1.245],[.0165,1.262],[.021,1.272],[.022,1.285],[.012,1.296],[0,1.298]].map(p=>new THREE.Vector2(p[0],p[1])),14);
  const ferr=new THREE.CylinderGeometry(.0052,.0034,.07,10);ferr.translate(0,.035,0);
  return {shaft,grip:grip as THREE.BufferGeometry,ferr};
 })();
 const basketGeo=(()=>{
  const ring=new THREE.TorusGeometry(.042,.0032,6,28);ring.rotateX(Math.PI/2);ring.translate(0,.095,0);
  const hub=new THREE.CylinderGeometry(.011,.015,.022,12);hub.translate(0,.098,0);
  const parts=[ring,hub] as THREE.BufferGeometry[];
  for(let i=0;i<4;i++){const b=new THREE.BoxGeometry(.075,.0028,.0065);b.rotateY(i*Math.PI/4);b.translate(0,.095,0);parts.push(b);}
  return merge(parts);
 })();
 const poles=[0,1].map(()=>{
  const g=new THREE.Group();root.add(g);
  const add=(geo:THREE.BufferGeometry,m:THREE.Material)=>{const o=new THREE.Mesh(geo,m);o.castShadow=true;g.add(o);return o;};
  add(poleGeo.shaft,carbon);add(poleGeo.grip,gripMat);add(poleGeo.ferr,steelP);add(basketGeo,gripMat);
  return g;});

 /* ── X 光骨架 ── */
 const xr=new THREE.Group();xr.visible=false;root.add(xr);
 const boneMat=xrayBoneMaterial();
 const bone=(g:THREE.BufferGeometry)=>{const m=new THREE.Mesh(g,boneMat);m.renderOrder=11;xr.add(m);return m;};
 const femurs=[bone(femurGeo(1)),bone(femurGeo(-1))],tibias=[bone(tibiaGeo(1)),bone(tibiaGeo(-1))];
 const hums=[bone(humerusGeo(1)),bone(humerusGeo(-1))],fores=[bone(forearmGeo(1)),bone(forearmGeo(-1))],hands=[bone(handGeo(1)),bone(handGeo(-1))];
 const patellas=[0,1].map(()=>bone(ell([.021,.024,.0095],[0,0,0])));
 const clavicles=[0,1].map(()=>bone(longBone([0,0,0],[0,1,0],.0065,.0065,1.3)));
 const pelvisB=bone(pelvisGeo()),ribs=bone(ribsGeo()),skull=bone(skullGeo());
 const socketMat=new THREE.MeshBasicMaterial({color:0x10151c,transparent:true,depthTest:false});
 const sockets=new THREE.Mesh(merge([ell([.0165,.0145,.008],[-.03,.002,.09]),ell([.0165,.0145,.008],[.03,.002,.09]),ell([.008,.012,.006],[0,-.026,.094])]),socketMat);sockets.renderOrder=12;skull.add(sockets);
 const NV=24,vert=new THREE.InstancedMesh(merge([new THREE.CylinderGeometry(.0185,.0185,.0165,12),(()=>{const b=new THREE.BoxGeometry(.008,.012,.03);b.translate(0,0,-.03);return b;})(),(()=>{const b=new THREE.BoxGeometry(.05,.006,.01);b.translate(0,0,-.015);return b;})()]),boneMat,NV);
 vert.frustumCulled=false;vert.renderOrder=11;xr.add(vert);
 const jointMat=new THREE.MeshBasicMaterial({color:0xffa31a,depthTest:false,transparent:true,toneMapped:false});
 const ringMat=new THREE.MeshBasicMaterial({color:0x10151c,depthTest:false,transparent:true,opacity:.75,toneMapped:false});
 const mkJoint=()=>{const g=new THREE.Group();const a=new THREE.Mesh(new THREE.SphereGeometry(.0115,14,10),jointMat);a.renderOrder=21;const b=new THREE.Mesh(new THREE.SphereGeometry(.0155,14,10),ringMat);b.renderOrder=20;g.add(b,a);xr.add(g);return g;};
 const joints=Array.from({length:15},mkJoint);
 const label=(txt:string,right:boolean)=>{const c=canvasOf(128,64),g=c.getContext('2d')!;g.font='600 40px "Segoe UI","Microsoft JhengHei",sans-serif';g.textAlign='center';g.textBaseline='middle';const w=g.measureText(txt).width+22;g.fillStyle='rgba(12,18,26,.72)';g.beginPath();g.roundRect(64-w/2,6,w,52,6);g.fill();g.fillStyle='#ffc14d';g.fillText(txt,64,33);
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;const s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,depthTest:false,transparent:true,sizeAttenuation:false,toneMapped:false}));s.scale.set(.05,.025,1);s.center.set(right?1.12:-.12,.5);s.renderOrder=22;xr.add(s);return s;};
 const labels={hip:[label('左髖',false),label('右髖',true)],knee:[label('左膝',false),label('右膝',true)],ankle:[label('左踝',false),label('右踝',true)]};

 /* ───── 每幀 ───── */
 const q1=new THREE.Quaternion(),q2=new THREE.Quaternion(),qm=new THREE.Quaternion();
 const WAIST_S=.07,torChain=new Chain([new V(),new V(),new V()],[.2]),tU=new V(),tX=new V(),tF=new V(),tI=new V(),tO=new V();
 const pel=new V(),chest=new V(),neckP=new V(),headP=new V(),hipL=new V(),hipR=new V(),shL=new V(),shR=new V();
 const Tsp=new V(),Xp=new V(),Xs=new V(),Fp=new V(),tmp=new V(),tmp2=new V(),tmp3=new V();
 const place=(o:THREE.Object3D,a:Vec,b:Vec,fwd:Vec)=>{o.position.copy(a);qFromYF(tmp3.subVectors(b,a),fwd,o.quaternion);};
 let J=0;const jp=(p:Vec)=>{const j=joints[J++];j.position.copy(p);j.visible=true;};
 const spineCurve=(s:number,o:Vec,F:Vec)=>{ // s：骨盆 0、頸 .5。下方沿脊椎延伸，上背微圓
  o.copy(pel).addScaledVector(Tsp,s);
  const round=sstep(.1,.32,s)*(1-sstep(.36,.56,s));
  o.addScaledVector(F,-.02*round);
  return o;
 };

 function apply(pose:BodyPose){
  J=0;joints.forEach(j=>j.visible=false);
  toT(pose.pelvis,pel);toT(pose.chest,chest);toT(pose.neck,neckP);toT(pose.head,headP);toT(pose.left.hip,hipL);toT(pose.right.hip,hipR);toT(pose.shoulderL,shL);toT(pose.shoulderR,shR);
  Tsp.subVectors(neckP,pel).normalize();
  Xp.subVectors(hipL,hipR).normalize();Xs.subVectors(shL,shR).normalize();
  Fp.crossVectors(Xp,Tsp).normalize();
  const legsP=[pose.left,pose.right],hipFlexAvg=(pose.left.hipFlexion+pose.right.hipFlexion)/2;

  qFromXY(Xp,Tsp,seat.quaternion);seat.position.copy(pel).addScaledVector(Tsp,-.07).addScaledVector(Fp,.03);
  // 腿
  legsP.forEach((Lg,i)=>{
   const L=legs[i],hip=i?hipR:hipL,P=L.chain.P;
   toT(Lg.knee,P[2]);toT(Lg.ankle,P[3]);P[1].copy(hip);
   P[0].copy(hip).addScaledVector(Tsp,.085).addScaledVector(Xp,i?.06:-.06); // 上端往中線收，不戳出外套
   tmp.subVectors(P[2],P[1]);tmp2.subVectors(P[3],P[2]);tmp3.crossVectors(tmp,tmp2);
   if(tmp3.lengthSq()>1e-5)L.jointAxis.copy(tmp3).normalize();
   buildLimb(L,Math.min(1.25,Lg.kneeFlexion/62),Math.min(1.3,Math.max(0,Lg.hipFlexion/62)),1);
  });

  // 手臂
  [pose.shoulderL,pose.shoulderR].forEach((_,i)=>{
   const L=arms[i],sh=i?shR:shL,el=toT(i?pose.elbowR:pose.elbowL),hd=toT(i?pose.handR:pose.handL),P=L.chain.P;
   P[1].copy(sh);P[2].copy(el);P[3].copy(hd);
   // 袖子從鎖骨附近開始，和肩線連成一體，不是一根香腸接在肩上
   P[0].copy(sh).addScaledVector(Xs,i?.13:-.13).addScaledVector(Tsp,.035);
   tmp.subVectors(P[2],P[1]);tmp2.subVectors(P[3],P[2]);tmp3.crossVectors(tmp,tmp2);
   if(tmp3.lengthSq()>1e-5)L.jointAxis.copy(tmp3).normalize();
   const elbowFlex=tmp.angleTo(tmp2)/1.6;
   buildLimb(L,Math.min(1.2,elbowFlex),.9,0);
  });

  // 軀幹：環的橫軸由骨盆線漸變到肩線；腰部以下沿臀部彎向大腿，下擺才會蓋住臀部而不是往後翹
  {
   const K=TK,[co,si]=trig(K),P=torso.pos,bend=Math.min(1.3,pose.spineLean/36),tw=Math.min(1,Math.abs(pose.torsoYaw)/40),hipF=Math.min(1.3,hipFlexAvg/62);
   tI.subVectors(legs[0].chain.P[2],hipL).add(tO.subVectors(legs[1].chain.P[2],hipR)).normalize();
   const tp=torChain.P;tp[1].copy(pel).addScaledVector(Tsp,WAIST_S);tp[0].copy(pel).addScaledVector(Tsp,.64);
   tO.copy(Tsp).multiplyScalar(-.5).addScaledVector(tI,.5).normalize();tp[2].copy(tp[1]).addScaledVector(tO,.42);
   torChain.update();
   const J=torChain.js[0];
   for(let i=0;i<TR+2;i++){
    const inner=i<2,s=inner?TOR_BOT+.012*(i===0?1:.4):tS[i],q=TORSO(s),w=sstep(.0,.4,s);
    const lim=Math.max(.01,torChain.at(0,WAIST_S-s,_c,tU));tU.negate();
    _c.addScaledVector(Fp,-.02*sstep(.1,.32,s)*(1-sstep(.36,.56,s))); // 上背微圓
    tX.copy(Xp).lerp(Xs,w);tX.addScaledVector(tU,-tX.dot(tU)).normalize();
    tF.crossVectors(tX,tU).normalize();
    tI.copy(J.B).addScaledVector(tU,-J.B.dot(tU));const il=tI.length();if(il>1e-5)tI.divideScalar(il);
    const base=i*(K+1),rs=inner?(i===0?.93:.98):1;
    for(let k=0;k<K;k++){
     const wv=tW.W[base+k]+bend*tB.W[base+k]+tw*tTw.W[base+k],ca=co[k],sa=si[k];
     const a=(q[0]+wv)*ca*rs,b=q[3]+((sa>0?q[1]:q[2])+wv+tFwd[base+k]*.02*hipF)*sa*rs;
     tO.set(0,0,0).addScaledVector(tX,a).addScaledVector(tF,b);
     if(il>1e-5){const m=tO.dot(tI);if(m>0){const l=lim*1.5;tO.addScaledVector(tI,l*Math.tanh(m/l)-m);}}
     const up=tAx[base+k]*.03*hipF,o=(base+k)*3;
     P[o]=_c.x+tO.x+tU.x*up;P[o+1]=_c.y+tO.y+tU.y*up;P[o+2]=_c.z+tO.z+tU.z*up;
    }
   }
   torso.finish();
  }

  // 頭頸領口：頭保持接近水平看前方
  const upLook=tmp.subVectors(headP,neckP).normalize().lerp(Y,.62).normalize();
  qFromXY(tmp2.copy(Xs),upLook,head.quaternion);head.position.copy(headP);
  skull.position.copy(headP);skull.quaternion.copy(head.quaternion);
  const nb=tmp2.copy(neckP).addScaledVector(Tsp,-.05);
  const nd=tmp3.subVectors(headP,nb),nl=nd.length();neck.position.copy(nb).addScaledVector(nd,.5);neck.quaternion.setFromUnitVectors(Y,nd.clone().divideScalar(nl));neck.scale.set(1,nl,1);
  collarGroup.position.copy(neckP).addScaledVector(Tsp,-.012);
  qFromXY(Xs,tmp.subVectors(headP,neckP).normalize().lerp(Tsp,.55).normalize(),collarGroup.quaternion);

  // 手與雪杖
  [0,1].forEach(i=>{
   const sh=i?shR:shL,el=toT(i?pose.elbowR:pose.elbowL),hd=toT(i?pose.handR:pose.handL),tip=toT(i?pose.poleTipR:pose.poleTipL),G=gloves[i];
   const axis=tmp.subVectors(hd,tip).normalize(); // 杖軸，手掌包住
   const fore=tmp2.subVectors(hd,el).normalize();
   qFromYF(axis,fore,q1);G.g.position.copy(hd);G.g.quaternion.copy(q1);
   poles[i].position.copy(tip);poles[i].quaternion.setFromUnitVectors(Y,axis);
   const back=tmp3.copy(fore).multiplyScalar(-1);
   G.cuff.position.copy(hd).addScaledVector(back,.03);qFromYF(back,axis,G.cuff.quaternion);
   // 骨
   place(hums[i],el,sh,Fp);hums[i].position.copy(el);
   place(fores[i],el,hd,axis);
   hands[i].position.copy(hd).addScaledVector(fore,-.01);qFromYF(fore,axis,hands[i].quaternion);
   jp(sh);jp(el);jp(hd);
  });

  // 腿骨與關節
  legsP.forEach((Lg,i)=>{
   const hip=i?hipR:hipL,knee=legs[i].chain.P[2],ankle=legs[i].chain.P[3],toe=toT(Lg.toe),heel=toT(Lg.heel);
   const fwd=tmp.subVectors(toe,heel);fwd.y*=.3;if(fwd.lengthSq()<1e-6)fwd.set(0,0,1);
   qFromYF(tmp2.subVectors(hip,knee),fwd,q1);qFromYF(tmp2.subVectors(knee,ankle),fwd,q2);qm.copy(q1).slerp(q2,.5);
   femurs[i].position.copy(knee);femurs[i].quaternion.copy(q1);tibias[i].position.copy(ankle);tibias[i].quaternion.copy(q2);
   tmp2.set(0,0,1).applyQuaternion(qm);patellas[i].position.copy(knee).addScaledVector(tmp2,.042);patellas[i].quaternion.copy(qm);
   jp(hip);jp(knee);jp(ankle);
   labels.hip[i].position.copy(hip);labels.knee[i].position.copy(knee);labels.ankle[i].position.copy(ankle);
  });

  // 骨盆、肋骨、脊椎、鎖骨
  qFromXY(Xp,Tsp,q1);pelvisB.position.copy(pel);pelvisB.quaternion.copy(q1);
  qFromXY(Xs,Tsp,q2);
  const Fs=tmp2.crossVectors(Xs,Tsp).normalize();
  const ribC=spineCurve(.3,tmp,Fp);ribs.position.copy(ribC);ribs.quaternion.copy(q2);
  const sternum=tmp3.copy(ribC).addScaledVector(Tsp,.135).addScaledVector(Fs,.07);
  [0,1].forEach(i=>{const sh=i?shR:shL,c=clavicles[i],d=sh.clone().sub(sternum),L=d.length();c.position.copy(sternum);c.quaternion.setFromUnitVectors(Y,d.divideScalar(L));c.scale.set(1,L,1);});
  for(let n=0;n<NV;n++){
   const t=n/(NV-1),s=.05+t*.53;
   const lord=-.05-.012*Math.sin(t*Math.PI*2.2)+.03*sstep(.8,1,t);
   tmp3.copy(pel).addScaledVector(Tsp,s).addScaledVector(Fs,lord);
   const sc=n>16?.72:1-.1*t;_m.compose(tmp3,q2,new V(sc,sc,sc));vert.setMatrixAt(n,_m);
  }
  vert.instanceMatrix.needsUpdate=true;
  jp(pel);jp(neckP);
 }

 function setXray(on:boolean){
  xr.visible=on;
  for(const s of swaps){if(s.on){s.m.material=on?s.on:s.off;s.m.renderOrder=on?5:0;}else s.m.visible=!on;}
  zipPull.visible=!on;for(const g of gloves)g.patch.visible=!on;
 }
 function setHeadVisible(on:boolean){
  head.visible=on;
  collarGroup.visible=on;
  neck.visible=on;
  skull.visible=on;
 }
 return {object:root,apply,setXray,setHeadVisible};
}
