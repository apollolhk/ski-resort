/** 雪板、固定器、雪靴幾何。三維座標為 three 空間：x＝本人左（與 BodyPose 的 x 相反）、y 上、z 板尖方向。 */
import * as THREE from 'three';
import {mergeGeometries} from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export type Side='left'|'right';
/** 雪板群組原點＝BodyPose 的 skiCenter＝靴底接觸面中心，所以靴底在 y=0，板底在 BASE_Y。 */
export const SOLE_Y=0;
/** 板底距靴底（與 biomech 的 BINDING_STACK 一致）。 */
export const BASE_Y=-0.04;
/** 腳踝點距靴底（沿板面法線）。 */
export const ANKLE_H=0.10;
export const SKI_LENGTH=1.65;

/** 規則網格：N+1 個站、K+1 個欄。i 增加方向與 k 增加方向由 fn 自行決定。 */
export function gridGeo(N:number,K:number,fn:(i:number,k:number)=>number[],opt:{uv?:(i:number,k:number)=>[number,number];color?:(i:number,k:number)=>number[];closed?:boolean}={}):THREE.BufferGeometry{
 const cnt=(N+1)*(K+1),pos=new Float32Array(cnt*3),uv=new Float32Array(cnt*2),col=opt.color?new Float32Array(cnt*3):null;
 for(let i=0;i<=N;i++)for(let k=0;k<=K;k++){
  const a=i*(K+1)+k,p=fn(i,k);pos[a*3]=p[0];pos[a*3+1]=p[1];pos[a*3+2]=p[2];
  const t=opt.uv?opt.uv(i,k):[k/K,i/N];uv[a*2]=t[0];uv[a*2+1]=t[1];
  if(col){const c=opt.color!(i,k);col[a*3]=c[0];col[a*3+1]=c[1];col[a*3+2]=c[2];}
 }
 const idx:number[]=[];
 for(let i=0;i<N;i++)for(let k=0;k<K;k++){const a=i*(K+1)+k,b=a+1,c=a+K+1,d=c+1;idx.push(a,c,b,b,c,d);}
 const g=new THREE.BufferGeometry();
 g.setAttribute('position',new THREE.BufferAttribute(pos,3));g.setAttribute('uv',new THREE.BufferAttribute(uv,2));
 if(col)g.setAttribute('color',new THREE.BufferAttribute(col,3));
 g.setIndex(idx);g.computeVertexNormals();
 if(opt.closed){ // 接縫法線取平均，避免一條縫
  const n=g.getAttribute('normal') as THREE.BufferAttribute;
  for(let i=0;i<=N;i++){const a=i*(K+1),b=a+K;const x=n.getX(a)+n.getX(b),y=n.getY(a)+n.getY(b),z=n.getZ(a)+n.getZ(b),l=Math.hypot(x,y,z)||1;
   n.setXYZ(a,x/l,y/l,z/l);n.setXYZ(b,x/l,y/l,z/l);}
 }
 return g;
}

/** 關鍵點平滑插值（Hermite）。keys 每列＝[y, v1, v2, …]，y 遞增；回傳 y→[v1, v2, …]。 */
export function keyCurve(keys:number[][]):(y:number)=>number[]{
 keys=keys.slice().sort((a,b)=>a[0]-b[0]);
 const n=keys.length,m=keys[0].length-1;
 const tan=keys.map((_,i)=>{const a=keys[Math.max(0,i-1)],b=keys[Math.min(n-1,i+1)],dy=b[0]-a[0]||1;return Array.from({length:m},(_,j)=>(b[j+1]-a[j+1])/dy);});
 return y=>{
  if(y<=keys[0][0])return keys[0].slice(1);
  if(y>=keys[n-1][0])return keys[n-1].slice(1);
  let i=0;while(keys[i+1][0]<y)i++;
  const k0=keys[i],k1=keys[i+1],h=k1[0]-k0[0],t=(y-k0[0])/h,t2=t*t,t3=t2*t;
  return Array.from({length:m},(_,j)=>(2*t3-3*t2+1)*k0[j+1]+(t3-2*t2+t)*h*tan[i][j]+(-2*t3+3*t2)*k1[j+1]+(t3-t2)*h*tan[i+1][j]);
 };
}

/** 圓角方塊（以 bevel 擠出），中心在原點。 */
export function roundedBox(w:number,h:number,d:number,r:number):THREE.BufferGeometry{
 const rr=Math.min(r,w/2-1e-4,h/2-1e-4),s=new THREE.Shape(),x=w/2,y=h/2;
 s.moveTo(-x+rr,-y);s.lineTo(x-rr,-y);s.quadraticCurveTo(x,-y,x,-y+rr);s.lineTo(x,y-rr);s.quadraticCurveTo(x,y,x-rr,y);
 s.lineTo(-x+rr,y);s.quadraticCurveTo(-x,y,-x,y-rr);s.lineTo(-x,-y+rr);s.quadraticCurveTo(-x,-y,-x+rr,-y);
 const b=Math.min(rr*.6,d/3),g=new THREE.ExtrudeGeometry(s,{depth:Math.max(1e-4,d-2*b),bevelEnabled:true,bevelSize:b,bevelThickness:b,bevelSegments:2,curveSegments:5});
 g.translate(0,0,-(d-2*b)/2);g.computeVertexNormals();return g;
}

function canvas(w:number,h:number){const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
const sstep=(a:number,b:number,x:number)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t);};

/* ───────── X 光共用材質 ───────── */
/** 半透明外殼：中央是深色玻璃（讓骨頭在雪地上也看得清楚），邊緣亮藍勾出輪廓。 */
export function xrayShellMaterial(base=0x0a1626,rim=0x9fd2ff,a0=.34,a1=.8):THREE.ShaderMaterial{
 return new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.FrontSide,
  uniforms:{base:{value:new THREE.Color(base)},rim:{value:new THREE.Color(rim)},a0:{value:a0},a1:{value:a1}},
  vertexShader:`varying vec3 vN,vV;void main(){vec4 mv=modelViewMatrix*vec4(position,1.);vN=normalMatrix*normal;vV=-mv.xyz;gl_Position=projectionMatrix*mv;}`,
  fragmentShader:`uniform vec3 base,rim;uniform float a0,a1;varying vec3 vN,vV;
   void main(){float f=pow(1.-abs(dot(normalize(vN),normalize(vV))),2.4);gl_FragColor=vec4(mix(base,rim,f),mix(a0,a1,f));
   #include <tonemapping_fragment>
   #include <colorspace_fragment>
   }`});
}
let boneShared:THREE.MeshStandardMaterial|null=null;
/** 骨頭：畫在外殼之後（renderOrder 較高），略帶自發光，暗色外殼下也亮。 */
export function xrayBoneMaterial():THREE.MeshStandardMaterial{
 return boneShared??=new THREE.MeshStandardMaterial({color:0xf0e6cf,emissive:0x8d7f64,emissiveIntensity:.55,roughness:.5,transparent:true,opacity:1});
}

/* ───────── 外形工具 ───────── */
/** 側視外形（z、y 平面）擠出成寬 w 的實體，z→z、y→y、擠出方向→x，置中。 */
function sideProfile(pts:number[][],w:number,bevel=.002):THREE.BufferGeometry{
 const s=new THREE.Shape();
 pts.forEach((p,i)=>i?s.lineTo(p[0],p[1]):s.moveTo(p[0],p[1]));
 s.closePath();
 const g=new THREE.ExtrudeGeometry(s,{depth:Math.max(.001,w-2*bevel),bevelEnabled:bevel>0,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,steps:3,curveSegments:4});
 g.translate(0,0,-(w-2*bevel)/2);g.rotateY(-Math.PI/2);return g;
}
/** 依 (z,y) 縮放 x，做出上窄下寬的鑄件外形。 */
function taperX(g:THREE.BufferGeometry,fn:(z:number,y:number)=>number){const p=g.getAttribute('position') as THREE.BufferAttribute;for(let i=0;i<p.count;i++)p.setX(i,p.getX(i)*fn(p.getZ(i),p.getY(i)));g.computeVertexNormals();return g;}
/** 俯視外形（x、z 平面）擠出成厚 h 的實體，底部在 y=0。 */
function planProfile(pts:number[][],h:number,bevel=.0015):THREE.BufferGeometry{
 const c=new THREE.CatmullRomCurve3(pts.map(p=>new THREE.Vector3(p[0],p[1],0)),true,'centripetal'),s=new THREE.Shape();
 c.getPoints(pts.length*6).forEach((p,i)=>i?s.lineTo(p.x,p.y):s.moveTo(p.x,p.y));s.closePath();
 const g=new THREE.ExtrudeGeometry(s,{depth:Math.max(.001,h-2*bevel),bevelEnabled:bevel>0,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2,curveSegments:4});
 g.rotateX(Math.PI/2);g.translate(0,h-bevel,0);return g;
}
const tube=(pts:number[][],r:number,seg=24)=>new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p=>new THREE.Vector3(p[0],p[1],p[2]))),seg,r,7,false);
const strip=(g:THREE.BufferGeometry)=>{const n=g.index?g.toNonIndexed():g;for(const k of Object.keys(n.attributes))if(k!=='position'&&k!=='normal')n.deleteAttribute(k);return n;};
/** 把多個幾何併成一個，減少 draw call。 */
function merged(list:THREE.BufferGeometry[]){return mergeGeometries(list.map(strip))!;}

/* ───────── 雪板 ───────── */
const TAIL=-0.785,TIP=0.865,LEN=TIP-TAIL;
/** u：0＝板尾、1＝板尖。回傳全寬（m）。側切 板尖 120／腰 72／板尾 105 mm。 */
function skiWidth(u:number){
 let w=u<0.55?0.072+0.033*((0.55-u)/0.49)**2:0.072+0.048*((u-0.55)/0.38)**2;
 if(u<0.04)w*=Math.sqrt(Math.max(0.02,1-((0.04-u)/0.04)**2));
 if(u>0.93)w*=Math.sqrt(Math.max(0.05,1-((u-0.93)/0.07)**2*0.95));
 return w;
}
const skiRise=(u:number)=>(u>0.86?0.085*Math.pow((u-0.86)/0.14,2.2):0)+(u<0.05?0.016*((0.05-u)/0.05)**2:0);
const skiThick=(u:number)=>0.007+0.010*Math.pow(Math.sin(Math.PI*Math.min(1,Math.max(0,(u-0.02)/0.96))),0.8);

let topTex:THREE.CanvasTexture|null=null;
/** 頂面圖樣：石墨底、拉絲金屬帶、低飽和鋼藍幾何線，小面積赭色細線。 */
function topsheet(){
 if(topTex)return topTex;
 const W=2048,H=192,c=canvas(W,H),g=c.getContext('2d')!;
 g.fillStyle='#22262c';g.fillRect(0,0,W,H);
 for(let i=0;i<900;i++){g.strokeStyle=`rgba(${Math.random()<.5?'255,255,255':'0,0,0'},${.018+Math.random()*.03})`;const y=Math.random()*H,x=Math.random()*W;g.beginPath();g.moveTo(x,y);g.lineTo(x+60+Math.random()*260,y);g.stroke();}
 // 腳下的金屬帶
 const m=g.createLinearGradient(0,0,0,H);m.addColorStop(0,'#4a4f56');m.addColorStop(.5,'#6a7077');m.addColorStop(1,'#43484f');
 g.fillStyle=m;g.beginPath();g.moveTo(760,0);g.lineTo(1290,0);g.lineTo(1250,H);g.lineTo(720,H);g.closePath();g.fill();
 g.fillStyle='#2b3037';g.fillRect(720,70,570,52);
 // 板尖斜切面
 g.fillStyle='#3d4d5e';g.beginPath();g.moveTo(1620,0);g.lineTo(W,0);g.lineTo(W,H);g.lineTo(1560,H);g.closePath();g.fill();
 g.fillStyle='#55677a';g.beginPath();g.moveTo(1780,0);g.lineTo(W,0);g.lineTo(W,H);g.lineTo(1720,H);g.closePath();g.fill();
 g.strokeStyle='rgba(216,222,228,.55)';g.lineWidth=3;for(const x of [1500,1520,1540]){g.beginPath();g.moveTo(x+50,0);g.lineTo(x,H);g.stroke();}
 g.fillStyle='#a8834f';g.beginPath();g.moveTo(1590,0);g.lineTo(1604,0);g.lineTo(1544,H);g.lineTo(1530,H);g.closePath();g.fill();
 // 板尾
 g.fillStyle='#3d4d5e';g.beginPath();g.moveTo(0,0);g.lineTo(210,0);g.lineTo(160,H);g.lineTo(0,H);g.closePath();g.fill();
 g.fillStyle='#a8834f';g.beginPath();g.moveTo(224,0);g.lineTo(234,0);g.lineTo(184,H);g.lineTo(174,H);g.closePath();g.fill();
 // 字
 g.fillStyle='rgba(205,212,220,.82)';g.font='600 46px "Segoe UI",Arial,sans-serif';g.textBaseline='middle';g.fillText('SKI LAB',1320,H/2);
 g.fillStyle='rgba(170,180,190,.6)';g.font='500 20px "Segoe UI",Arial,sans-serif';g.fillText('165  120 / 72 / 105',360,H/2);
 topTex=new THREE.CanvasTexture(c);topTex.colorSpace=THREE.SRGBColorSpace;topTex.anisotropy=8;return topTex;
}

/** 前座、後座、底軌與煞車臂。靴底 y=0、鞋頭 z=.177、鞋跟 z=-.128。 */
function bindingParts(root:THREE.Object3D){
 const castM=new THREE.MeshPhysicalMaterial({color:0x24272c,roughness:.42,clearcoat:.35,clearcoatRoughness:.35});
 const plateM=new THREE.MeshStandardMaterial({color:0x34383f,roughness:.55,metalness:.25});
 const alu=new THREE.MeshStandardMaterial({color:0x8b9198,roughness:.34,metalness:.95});
 const steel=new THREE.MeshStandardMaterial({color:0xb4bac1,roughness:.26,metalness:1});
 const accent=new THREE.MeshStandardMaterial({color:0x8c5f35,roughness:.5,metalness:.3});
 const rubber=new THREE.MeshStandardMaterial({color:0x121316,roughness:.85});
 const add=(g:THREE.BufferGeometry,m:THREE.Material,x=0,y=0,z=0)=>{const o=new THREE.Mesh(g,m);o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;root.add(o);return o;};
 const TOP=BASE_Y+.017; // 板面
 // 底軌：前後兩段，有高低差
 add(sideProfile([[.095,TOP],[.33,TOP],[.325,TOP+.007],[.28,TOP+.012],[.10,TOP+.012]],.066,.0015),plateM);
 add(sideProfile([[-.285,TOP],[-.04,TOP],[-.045,TOP+.01],[-.27,TOP+.012]],.062,.0015),plateM);
 add(sideProfile([[-.04,TOP],[.095,TOP],[.095,TOP+.007],[-.04,TOP+.007]],.05,.001),rubber);
 // 前座：斜背的鑄件，後緣有容納鞋頭耳的凹口
 add(taperX(sideProfile([[.181,-.012],[.181,.0],[.185,.016],[.182,.024],[.186,.038],[.196,.046],[.212,.05],[.232,.047],[.25,.036],[.268,.018],[.286,.0],[.292,-.012]],.060,.0045),(z,y)=>1-.42*sstep(-.005,.05,y)-.26*sstep(.225,.29,z)),castM);
 add(sideProfile([[.2,.0465],[.224,.0465],[.248,.033],[.25,.036],[.226,.0515],[.2,.0515]],.024,.0012),alu);   // 頂蓋
 add(new THREE.CylinderGeometry(.0052,.0052,.004,16),steel,0,.0305,.256).rotation.x=.8;                 // 調整螺絲
  for(const s of [-1,1]) // 夾住鞋頭耳的兩片翼
  add(sideProfile([[.15,.002],[.178,.002],[.194,.01],[.196,.028],[.176,.029],[.156,.018]],.010,.0018),castM,s*.0335,0,0);
 add(sideProfile([[.098,-.012],[.172,-.012],[.172,-.002],[.098,-.002]],.056,.001),steel);               // 防摩擦板
 // 後座：滑軌上的主體、鉗住鞋跟的上顎、後方的釋放桿
 add(taperX(sideProfile([[-.131,-.012],[-.135,.0],[-.137,.03],[-.128,.037],[-.112,.039],[-.112,.049],[-.128,.058],[-.178,.066],[-.21,.058],[-.232,.028],[-.258,.008],[-.26,-.012]],.058,.0045),(z,y)=>1-.34*sstep(.0,.065,y)-.2*sstep(-.2,-.26,z)),castM);
 add(sideProfile([[-.205,.0625],[-.178,.0685],[-.135,.0605],[-.116,.051],[-.116,.047],[-.137,.054],[-.178,.061],[-.206,.056]],.024,.001),alu); // 上顎壓片
 add(sideProfile([[-.215,.056],[-.256,.086],[-.272,.088],[-.279,.08],[-.235,.042]],.024,.003),castM);     // 釋放桿
 add(sideProfile([[-.262,.0875],[-.274,.0875],[-.279,.08],[-.267,.078]],.02,.0008),rubber);
 add(sideProfile([[-.125,-.012],[-.058,-.012],[-.058,-.004],[-.125,-.004]],.052,.001),steel);           // 跟下踏板
 // 煞車臂：收起時貼在板側，往後延伸；末端包塑膠
 for(const s of [-1,1]){
  add(tube([[s*.018,TOP+.012,-.12],[s*.046,TOP+.013,-.145],[s*.056,TOP+.012,-.2],[s*.0585,TOP+.009,-.285],[s*.059,TOP+.008,-.335]],.0024),steel);
  add(tube([[s*.0585,TOP+.009,-.3],[s*.059,TOP+.008,-.335],[s*.06,TOP+.006,-.375]],.0042,8),rubber);
 }
}

export function createSki(side:Side):THREE.Group{
 const root=new THREE.Group();root.name='ski-'+side;
 const deck=new THREE.Group();deck.position.y=BASE_Y;root.add(deck);
 const N=110,sU=(i:number)=>(1-Math.cos(Math.PI*i/N))/2;
 const zOf=(u:number)=>TAIL+LEN*u;
 const topMat=new THREE.MeshPhysicalMaterial({map:topsheet(),roughness:.36,metalness:.1,clearcoat:.7,clearcoatRoughness:.18,side:THREE.DoubleSide});
 const baseMat=new THREE.MeshStandardMaterial({color:0x101216,roughness:.5,side:THREE.DoubleSide});
 const wallMat=new THREE.MeshStandardMaterial({color:0x1a1c20,roughness:.55,side:THREE.DoubleSide});
 const steelMat=new THREE.MeshStandardMaterial({color:0xc3c9d0,metalness:1,roughness:.28,side:THREE.DoubleSide});
 const top=gridGeo(N,8,(i,k)=>{const u=sU(i),w=skiWidth(u),t=skiThick(u),f=(k/8)*2-1,x=f*(w/2-0.0012);
  return [x,skiRise(u)+t-0.0035*f*f,zOf(u)];},{uv:(i,k)=>[sU(i),side==='right'?1-k/8:k/8]});
 const m=new THREE.Mesh(top,topMat);m.castShadow=m.receiveShadow=true;deck.add(m);
 const base=gridGeo(N,1,(i,k)=>{const u=sU(i),w=skiWidth(u);return [(k?1:-1)*(w/2-0.0022),skiRise(u),zOf(u)];});
 deck.add(new THREE.Mesh(base,baseMat));
 for(const s of [-1,1]){
  // 鋼邊：底面外緣細帶＋側面下緣
  const steel=gridGeo(N,2,(i,k)=>{const u=sU(i),w=skiWidth(u),r=skiRise(u);
   return k===0?[s*(w/2-0.0022),r-0.0003,zOf(u)]:k===1?[s*w/2,r-0.0003,zOf(u)]:[s*w/2,r+0.0036,zOf(u)];});
  const sm=new THREE.Mesh(steel,steelMat);sm.castShadow=true;deck.add(sm);
  const wall=gridGeo(N,1,(i,k)=>{const u=sU(i),w=skiWidth(u),r=skiRise(u),t=skiThick(u);
   return k?[s*(w/2-0.0012),r+t-0.0035,zOf(u)]:[s*w/2,r+0.0036,zOf(u)];});
  const wm=new THREE.Mesh(wall,wallMat);wm.castShadow=true;deck.add(wm);
 }
 bindingParts(root);
 return root;
}

/* ───────── 雪靴 ───────── */
export interface Boot{
 object:THREE.Group;          // 原點＝靴底下緣中心（腳踝正下方），y 上、z 腳尖
 cuff:THREE.Group;
 setShin(ankle:THREE.Vector3,knee:THREE.Vector3):void; // 輸入為「靴座標」
 setXray(on:boolean):void;
}
/** 靴殼 z 範圍；靴底另有前後耳，全長 305 mm（-.128～+.177）。 */
const BZ0=-0.122,BZ1=0.170,PIV_Y=ANKLE_H-SOLE_Y;
/** 靴殼半寬與上緣高度。p：0＝鞋跟、1＝鞋尖。 */
const wK=keyCurve([[0,.022],[.05,.036],[.16,.044],[.34,.046],[.55,.050],[.72,.052],[.86,.049],[.95,.039],[1,.022]]);
const tK=keyCurve([[0,.098],[.06,.128],[.2,.142],[.42,.140],[.56,.114],[.70,.084],[.82,.067],[.92,.056],[1,.036]]);
const capF=(p:number)=>Math.sqrt(Math.min(1,Math.max(0,Math.min(p*1.4,1-p)/0.055)));
function supe(c:number,s:number,n:number){return [Math.sign(c)*Math.pow(Math.abs(c),2/n),Math.sign(s)*Math.pow(Math.abs(s),2/n)];}
/** 靴殼斷面：底部接靴底、上部收窄成足背。 */
function shellPoint(p:number,f:number,extra=0):number[]{
 const cf=capF(p),[c,sn]=supe(Math.cos(f),Math.sin(f),2.7),yb=.016,top=tK(p)[0],hh=Math.max(.001,(top-yb)/2)*(.55+.45*cf),yc=yb+hh;
 const narrow=1-.46*Math.max(0,sn)**2,w=(wK(p)[0]+extra)*narrow*(.5+.5*cf);
 const welt=sn<-.45?.0028:0; // 靴殼下緣略外擴的鑲邊
 return [(w+welt)*c,yc+(hh+extra)*sn,BZ0+(BZ1-BZ0)*p];
}
const cuffK=keyCurve([[-.07,.050,.058,.066,-.002],[.0,.052,.060,.067,.0],[.08,.054,.062,.067,.003],[.16,.056,.064,.067,.006],[.205,.059,.067,.068,.008]]);
const cuffPoint=(y:number,f:number,extra=0)=>{const [rx,rf,rb,cz]=cuffK(y),c=Math.cos(f),s=Math.sin(f);return [(rx+extra)*c,y,cz+((s>0?rf:rb)+extra)*s];};
const CUFF_TOP=.205;

function soleTexture(){
 const c=canvas(128,128),g=c.getContext('2d')!;g.fillStyle='#777';g.fillRect(0,0,128,128);
 g.fillStyle='#bbb';for(let i=0;i<16;i++)g.fillRect(i*8,0,3,128);
 const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1,1);return t;
}

/** 足部骨架（在靴內）：跟骨、距骨、舟骨、骰骨、楔骨、蹠骨、趾骨。lat＝外側方向。 */
function footBones(lat:number):THREE.BufferGeometry{
 const parts:THREE.BufferGeometry[]=[];
 const ell=(r:number[],p:number[],rx=0,ry=0)=>{const g=new THREE.SphereGeometry(1,14,10);g.scale(r[0],r[1],r[2]);g.rotateX(rx);g.rotateY(ry);g.translate(p[0]*lat,p[1],p[2]);parts.push(g);};
 const bone=(a:number[],b:number[],ra:number,rb:number)=>{ // 兩端略粗的長骨
  const A=new THREE.Vector3(a[0]*lat,a[1],a[2]),B=new THREE.Vector3(b[0]*lat,b[1],b[2]),d=B.clone().sub(A),L=d.length();
  const g=new THREE.LatheGeometry([[0,0],[ra*.9,0],[ra*1.25,L*.1],[ra*.7,L*.32],[rb*.68,L*.68],[rb*1.2,L*.9],[rb*.85,L],[0,L]].map(p=>new THREE.Vector2(p[0],p[1])),10);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),d.divideScalar(L)));g.translate(A.x,A.y,A.z);parts.push(g);
 };
 ell([.020,.024,.040],[.002,.044,-.078],-.28);   // 跟骨
 ell([.008,.012,.012],[.006,.066,-.11],-.2);     // 跟骨結節
 ell([.022,.019,.030],[0,.078,-.014],.1);        // 距骨
 ell([.015,.010,.010],[-.006,.094,-.008]);       // 距骨滑車
 ell([.016,.011,.012],[-.012,.067,.028],.2);     // 舟骨
 ell([.013,.014,.018],[.018,.042,.018],.15);     // 骰骨
 for(const c of [[-.022,.058,.052],[-.008,.060,.054],[.006,.054,.052]])ell([.0078,.0105,.0115],c,.25); // 楔骨
 // 蹠骨＋趾骨：i=0 大拇趾（內側）到 4 小趾（外側）
 const base=[[-.022,.056,.064],[-.0085,.058,.066],[.005,.052,.064],[.016,.043,.054],[.027,.036,.044]];
 const head=[[-.029,.030,.128],[-.0125,.030,.132],[.003,.029,.128],[.017,.028,.120],[.030,.027,.108]];
 const len=[.052,.044,.040,.036,.030];
 base.forEach((b,i)=>{
  const h=head[i],r=i===0?.0058:.0040;bone(b,h,r*1.05,r);
  const ang=(i-1.2)*.075,dz=Math.cos(ang),dx=Math.sin(ang),seg=i===0?2:3;let p=h;
  for(let j=0;j<seg;j++){const l=len[i]/seg*(j?.85:1.25),q=[p[0]+dx*l,p[1]-.0015-(j===seg-1?.002:0),p[2]+dz*l];bone(p,q,(i===0?.0054:.0036)*(1-j*.12),(i===0?.0050:.0032)*(1-j*.12));p=[q[0],q[1],q[2]+.0012];}
 });
 return merged(parts);
}

export function createBoot(side:Side):Boot{
 const lat=side==='left'?1:-1;   // +x＝本人左，所以左靴外側在 +x
 const root=new THREE.Group();root.name='boot-'+side;
 const shellMat=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.56,clearcoat:.16,clearcoatRoughness:.5,envMapIntensity:.75,vertexColors:true});
 const cuffMat=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.5,clearcoat:.22,clearcoatRoughness:.45,envMapIntensity:.75,vertexColors:true,side:THREE.DoubleSide});
 const soleMat=new THREE.MeshStandardMaterial({color:0x17181b,roughness:.9,bumpMap:soleTexture(),bumpScale:1.0});
 const metalMat=new THREE.MeshStandardMaterial({color:0xb7bdc4,metalness:1,roughness:.3});
 const darkMetal=new THREE.MeshStandardMaterial({color:0x3a3f46,metalness:.85,roughness:.42});
 const strapMat=new THREE.MeshStandardMaterial({color:0x1c1e22,roughness:.7,side:THREE.DoubleSide});
 const linerMat=new THREE.MeshStandardMaterial({color:0x17181b,roughness:.95,side:THREE.DoubleSide});
 const accentMat=new THREE.MeshStandardMaterial({color:0x8c5f35,roughness:.5});
 const lin=(hex:number)=>new THREE.Color(hex).toArray();
 const C_SHELL=lin(0x4a4f57),C_LOW=lin(0x24262a),C_PANEL=lin(0x5f6f80),C_CUFF=lin(0x565c65),C_SPINE=lin(0x2e3136);
 const shadowed=<T extends THREE.Object3D>(o:T)=>{o.castShadow=o.receiveShadow=true;return o;};

 // 下殼
 const NS=56,KS=40;
 const shell=gridGeo(NS,KS,(i,k)=>shellPoint(i/NS,-k/KS*Math.PI*2),{closed:true,color:(i,k)=>{
  const p=i/NS,f=-k/KS*Math.PI*2,s=Math.sin(f),c=Math.cos(f);
  if(s<-.45)return C_LOW;                                        // 底部深色鑲邊
  if(c*lat>.35&&s>-.3&&s<.55&&p>.24&&p<.5)return C_PANEL;        // 外側鋼藍片
  return C_SHELL;}});
 const sh=shadowed(new THREE.Mesh(shell,shellMat));root.add(sh);

 // 靴底：DIN 鞋頭鞋跟耳（比靴殼窄、前後突出）
 const soleOutline=[[.0,-.128],[.030,-.126],[.034,-.112],[.041,-.094],[.045,-.05],[.046,.02],[.050,.09],[.047,.130],[.037,.150],[.035,.170],[.033,.177],[.0,.178],[-.033,.177],[-.035,.170],[-.037,.150],[-.047,.130],[-.050,.09],[-.046,.02],[-.045,-.05],[-.041,-.094],[-.034,-.112],[-.030,-.126]].map(p=>[p[0]*lat,p[1]]);
 const so=shadowed(new THREE.Mesh(planProfile(soleOutline,.019,.002),soleMat));root.add(so);

 // 靴筒：局部原點＝腳踝點，沿 +y 向上，繞腳踝鉸接
 const cuff=new THREE.Group();cuff.name='cuff';cuff.position.set(0,PIV_Y,0);root.add(cuff);
 const NC=30,KC=44;
 const lowerEdge=(f:number)=>-.062+.082*Math.max(0,Math.sin(f))**2; // 前緣較高，不戳進足背
 const cg=gridGeo(NC,KC,(i,k)=>{const f=k/KC*Math.PI*2,y0=lowerEdge(f),y=y0+(CUFF_TOP-y0)*i/NC;
   const flap=Math.abs(Math.sin(f)-.72)<.05&&Math.cos(f)*lat>0?.0018:0; // 靴舌疊片的邊
   return cuffPoint(y,f,flap);},{closed:true,color:(i,k)=>{
   const f=k/KC*Math.PI*2,s=Math.sin(f),c=Math.cos(f),y=lowerEdge(f)+(CUFF_TOP-lowerEdge(f))*i/NC;
   if(s>.76)return C_SHELL;                  // 前方靴舌
   if(s<-.86&&y>.03)return C_SPINE;          // 後方脊條
   if(c*lat>.5&&y>.02&&y<.1)return C_PANEL;
   return C_CUFF;}});
 const cm=shadowed(new THREE.Mesh(cg,cuffMat));cuff.add(cm);
 const extras:THREE.Object3D[]=[];
 // 內靴上緣
 const liner=gridGeo(4,KC,(i,k)=>{const f=k/KC*Math.PI*2,y=CUFF_TOP-.01+.032*i/4,q=cuffPoint(Math.min(CUFF_TOP,y),f,-.004+.002*i/4);return [q[0],y,q[2]];},{closed:true});
 const lm=shadowed(new THREE.Mesh(liner,linerMat));cuff.add(lm);extras.push(lm);
 // 鉸接鉚釘
 for(const s of [-1,1]){
  const r=new THREE.Mesh(new THREE.CylinderGeometry(.011,.012,.004,20),darkMetal);r.rotation.z=Math.PI/2;r.position.set(s*.056,-.002,-.004);cuff.add(r);extras.push(r);
  const r2=new THREE.Mesh(new THREE.CylinderGeometry(.005,.005,.005,12),metalMat);r2.rotation.z=Math.PI/2;r2.position.set(s*.0575,-.002,-.004);cuff.add(r2);extras.push(r2);
 }
 // 後方 ski／walk 卡榫
 const sw=new THREE.Mesh(roundedBox(.024,.032,.006,.002),darkMetal);sw.position.set(0,.05,-.069);sw.rotation.x=.05;cuff.add(sw);extras.push(sw);

 // 扣環：靴筒兩道、足背兩道。外側是鋁合金扳扣與扣座，另一側是鋸齒鋼條。
 const put=(g:THREE.BufferGeometry,m:THREE.Material,parent:THREE.Object3D,p:number[],ry=0,rz=0)=>{const o=new THREE.Mesh(g,m);o.position.set(p[0],p[1],p[2]);o.rotation.set(0,ry,rz,'ZYX');o.castShadow=true;parent.add(o);extras.push(o);return o;};
 const ladderGeo=(()=>{const parts=[roundedBox(.040,.010,.0016,.0006)];for(let i=0;i<6;i++){const t=new THREE.BoxGeometry(.0018,.009,.0022);t.translate(-.015+i*.006,0,.0014);parts.push(t);}return merged(parts);})();
 const leverGeo=sideProfile([[-.026,.0],[.026,.0],[.03,.0035],[.024,.0065],[-.02,.005],[-.028,.003]],.0135,.001);
 const baseGeo=roundedBox(.020,.018,.0045,.0015);
 const band=(pointAt:(a:number,edge:number)=>number[],a0:number,a1:number,parent:THREE.Object3D)=>{
  const g=gridGeo(22,1,(i,k)=>pointAt(a0+(a1-a0)*i/22,k?1:-1));const m=new THREE.Mesh(g,strapMat);m.castShadow=true;parent.add(m);extras.push(m);
 };
 for(const y of [.055,.135]){
  const fo=lat>0?.52:Math.PI-.52,fi=lat>0?Math.PI-.3:.3; // f：π/2＝前方。外側角 fo、內側角 fi
  band((f,e)=>cuffPoint(y+e*.0095,f,.0028),fo,fi,cuff);
  const ry=Math.atan2(Math.cos(fo),Math.sin(fo));
  put(baseGeo,darkMetal,cuff,cuffPoint(y,fo,.0045),ry);
  put(leverGeo,metalMat,cuff,cuffPoint(y,lat>0?fo-.14:fo+.14,.006),ry+Math.PI/2);
  put(ladderGeo,metalMat,cuff,cuffPoint(y,fi,.0034),Math.atan2(Math.cos(fi),Math.sin(fi)));
 }
 for(const p of [.56,.74]){
  const fo=lat>0?.62:Math.PI-.62,fi=lat>0?Math.PI-.34:.34,rz=-lat*.62;
  band((f,e)=>shellPoint(p+e*.03,f,.0022),fo,fi,root);
  put(roundedBox(.022,.0045,.024,.0015),darkMetal,root,shellPoint(p,fo,.0036),0,rz);
  put(sideProfile([[-.022,.0],[.022,.0],[.026,.0032],[.02,.006],[-.018,.0045],[-.024,.0025]],.012,.0009),metalMat,root,shellPoint(p,fo,.0052),0,rz);
  put(roundedBox(.03,.0016,.011,.0005),metalMat,root,shellPoint(p,fi,.0032),0,lat*.55);
 }
 // 靴筒上方的魔鬼氈強力帶（大多藏在褲管下）
 band((f,e)=>cuffPoint(.188+e*.012,f,.0022),-.2,Math.PI+.2,cuff);
 band((f,e)=>cuffPoint(.188+e*.012,f,.0022),Math.PI+.2,Math.PI*2-.2,cuff);
 put(roundedBox(.024,.008,.002,.0008),accentMat,root,shellPoint(.34,lat>0?.1:Math.PI-.1,.0014),lat*Math.PI/2);

 // 足部骨架（X 光才顯示）：固定在靴殼內
 const foot=new THREE.Mesh(footBones(lat),xrayBoneMaterial());foot.visible=false;foot.renderOrder=11;root.add(foot);
 const glass=xrayShellMaterial(0x0a1626,0xa6d6ff,.22,.7),glassDark=xrayShellMaterial(0x0a1626,0xa6d6ff,.12,.45);
 const swap:{m:THREE.Mesh;on:THREE.Material;off:THREE.Material}[]=[{m:sh,on:glass,off:shellMat as THREE.Material},{m:cm,on:glass,off:cuffMat as THREE.Material},{m:so,on:glassDark,off:soleMat as THREE.Material}];
 const q=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0),dir=new THREE.Vector3();
 return {
  object:root,cuff,
  setShin(ankle,knee){cuff.position.copy(ankle);dir.subVectors(knee,ankle);if(dir.lengthSq()<1e-8)return;dir.normalize();q.setFromUnitVectors(up,dir);cuff.quaternion.copy(q);},
  setXray(on){
   for(const s of swap){s.m.material=on?s.on:s.off;s.m.renderOrder=on?5:0;s.m.castShadow=!on;}
   for(const o of extras)o.visible=!on;
   foot.visible=on;
  },
 };
}
