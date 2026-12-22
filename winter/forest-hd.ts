// 高畫質樹林：8 方位法線圖集（隨日照重新打光）＋近景實體枝葉。
import * as T from 'three'
import {files} from './data'
import {U,patched,shaderHead,scene} from './render'
export const ROWS=7
export const rowOf=(kind:number,h:number)=>kind<2?kind:kind===2?(h>11.6?3:2):kind+1
const place=`
attribute vec4 perch;attribute vec3 phase;
varying vec2 uvA,uvB;varying float swap;
vec3 stand(vec2 toward,out vec3 right,out vec3 front){
 vec2 f=normalize(toward+vec2(1e-4,0.));front=vec3(f.x,0.,f.y);right=vec3(f.y,0.,-f.x);
 float row=phase.x<1.5?phase.x:phase.x<2.5?(perch.w>11.6*1.076?3.:2.):phase.x+1.;
 float v=mod((atan(f.x,f.y)-phase.z)/6.2831853*8.+16.,8.),i=floor(v);swap=smoothstep(.34,.66,v-i);
 float x=uv.x*.992+.004,y=(row+1.-(uv.y*.994+.003))/${ROWS}.;uvA=vec2((i+x)/8.,y);uvB=vec2((mod(i+1.,8.)+x)/8.,y);
 return perch.xyz+right*(position.x*perch.w*.75)+vec3(0.,(position.y+.5)*perch.w,0.);
}`
const pick=`varying vec2 uvA,uvB;varying float swap;uniform sampler2D uTreeColor,uTreeNormal;
vec4 both(sampler2D t){return swap<.004?texture2D(t,uvA):swap>.996?texture2D(t,uvB):mix(texture2D(t,uvA),texture2D(t,uvB),swap);}`
export const nearRange={value:22}
export function forestMaterial(){
 return new T.ShaderMaterial({
  uniforms:{...U,fogTint:{value:scene.fog.color},fogRate:{value:.00016},uNear:nearRange},side:T.DoubleSide,alphaToCoverage:true,
  vertexShader:shaderHead+place+`uniform float uNear;
  varying float range,shade,lit,spill,gone;varying vec3 R,F;
  void main(){
   vec3 p=stand(cameraPosition.xz-perch.xz,R,F);worldP=p;range=length(p-cameraPosition);shade=phase.y;
   gone=smoothstep(uNear-3.5,uNear,distance(cameraPosition.xz,perch.xz));
   // 往太陽方向退一步再查山影，才不會被自己的樹影蓋住
   vec3 q=perch.xyz+vec3(0.,perch.w*(.22+.62*uv.y),0.)+normalize(uSun+vec3(0.,.05,0.))*perch.w*.55;
   lit=1.-mountainShadow(q);
   spill=texture2D(uCover,(perch.xz+vec2(2400.,1680.))/vec2(3600.,2640.)).g*step(abs(perch.x+600.),1800.)*step(abs(perch.z+360.),1320.);
   gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`,
  fragmentShader:pick+`
  uniform float uNight,uDawn,uCloud,fogRate;uniform vec3 fogTint,uSun,uSunLight,uAmbTop,uAmbLow;
  varying float range,shade,lit,spill,gone;varying vec3 R,F;
  float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
  void main(){
   vec4 tex=both(uTreeColor);
   float a=smoothstep(mix(.40,.13,smoothstep(40.,520.,range)),.70,tex.a);
   if(a<.04||(gone<1.&&ign(gl_FragCoord.xy)>gone))discard;
   vec3 m=both(uTreeNormal).rgb;vec2 n=m.rg*2.-1.;vec3 N=normalize(R*n.x+vec3(0.,n.y,0.)+F*sqrt(max(.03,1.-dot(n,n))));
   float ao=m.b,snowy=smoothstep(.3,.7,tex.g),d=dot(N,uSun);
   float direct=mix(clamp(d*.86+.14,0.,1.),clamp(d*.70+.30,0.,1.),.35)*lit*mix(1.,smoothstep(.12,.74,ao),.72);
   vec3 col=tex.rgb*mix(.90,1.08,shade);
   vec3 light=uSunLight*direct+mix(uAmbLow*.72,uAmbTop,N.y*.5+.5)*(.20+.80*ao*ao);
   light+=vec3(.93,.76,.54)*spill*uNight*(.30+.42*ao);
   col*=light;col+=vec3(.012,.022,.044)*snowy*(1.-uNight)*(1.-direct);
   vec3 k=max(col-.72,0.);col=min(col,vec3(.72))+.285*(1.-exp(-k*2.6));
   float fog=1.-exp(-fogRate*fogRate*range*range-.00006*range);
   gl_FragColor=vec4(mix(col,fogTint,fog),a);
   #include <colorspace_fragment>
  }`
 })
}
export function forestShadow(){
 return new T.ShaderMaterial({uniforms:U,side:T.DoubleSide,
  vertexShader:place+`uniform vec3 uSun;void main(){vec3 r,f;vec3 p=stand(uSun.xz,r,f);gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}`,
  fragmentShader:pick+`void main(){if(both(uTreeColor).a<.42)discard;gl_FragColor=vec4(1.);}`})
}
// 近景網格
export function nearTrees(){
 const raw=files['tree-near.bin'],size=new DataView(raw.buffer,raw.byteOffset).getUint32(0,true),meta=JSON.parse(new TextDecoder().decode(raw.subarray(4,4+size)))
 const names=['fir_a','fir_b','fir_c','fir_tall','beech_a','beech_b','beech_c'],off=raw.byteOffset+4+size,buf=off%4?raw.slice().buffer:raw.buffer,o0=off%4?4+size:off
 const mat=patched(new T.MeshLambertMaterial({side:T.DoubleSide}),'hd-near-tree-1',`
  float k=floor(vKind+.5);if(vGone>0.&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))<vGone)discard;
  float speck=noise2(vec2(worldP.x+worldP.z,worldP.y)*31.);
  if(k==1.){vec4 t=texture2D(uTwig,vUvT);float a=clamp((t.a-.42)/max(fwidth(t.a),.06)+.5,0.,1.);if(a<.05)discard;
   float dust=smoothstep(.42,.75,noise2(worldP.xz*9.+worldP.y*5.))*.34;diffuseColor=vec4(mix(t.rgb*vec3(.62,1.,.80),vec3(.80,.85,.92),dust)*vTint.a,a);}
  else if(k==2.)diffuseColor.rgb=vec3(.88,.92,.98)*(.93+.12*speck)*vTint.a;
  else{float ring=noise2(vec2((worldP.x+worldP.z)*46.,worldP.y*5.));diffuseColor.rgb=vTint.rgb*(.62+.72*ring)*vTint.a;}
 `,'if(floor(vKind+.5)==1.)normal=normalize(vNormal);','if(floor(vKind+.5)==2.)outgoingLight+=vec3(.012,.022,.044)*(1.-uNight);outgoingLight+=diffuseColor.rgb*vec3(.93,.76,.54)*uNight*.22;vec3 hk=max(outgoingLight-.72,0.);outgoingLight=min(outgoingLight,vec3(.72))+.285*(1.-exp(-hk*2.6));',
 'uniform sampler2D uTwig;varying vec2 vUvT;varying vec4 vTint;varying float vKind,vGone;',
 'attribute vec2 bake;attribute vec4 tint;attribute float surface;uniform float uNear;varying vec2 vUvT;varying vec4 vTint;varying float vKind,vGone;',
 'vUvT=bake;vTint=vec4(pow(tint.rgb,vec3(2.2)),tint.a);vKind=surface;vGone=smoothstep(uNear-3.5,uNear,distance(cameraPosition.xz,instanceMatrix[3].xz));')
 mat.alphaToCoverage=true;U.uNear=nearRange
 return names.map((name,i)=>{
  const [start,n,count]=meta[name],inter=new T.InterleavedBuffer(new Float32Array(buf,o0+start,n*6),6),g=new T.BufferGeometry()
  const bytes=new Uint8Array(buf,o0+start,n*24),normal=new Int8Array(n*4),kind=new Uint8Array(n),uv=new Uint16Array(n*2),tint=new Uint8Array(n*4),half=new Uint16Array(buf,o0+start,n*12)
  for(let j=0;j<n;j++){const b=j*24;for(let c=0;c<3;c++)normal[j*4+c]=bytes[b+12+c];kind[j]=bytes[b+15];uv[j*2]=half[j*12+8];uv[j*2+1]=65535-half[j*12+9];for(let c=0;c<4;c++)tint[j*4+c]=bytes[b+20+c]}
  g.setAttribute('position',new T.InterleavedBufferAttribute(inter,3,0));g.setAttribute('normal',new T.BufferAttribute(normal,4,true));g.setAttribute('surface',new T.BufferAttribute(kind,1));g.setAttribute('bake',new T.BufferAttribute(uv,2,true));g.setAttribute('tint',new T.BufferAttribute(tint,4,true))
  g.setIndex(new T.BufferAttribute(new Uint32Array(buf,o0+start+n*24,count),1))
  const o=new T.InstancedMesh(g,mat,i===3?24:48);o.name='near-'+name;o.count=0;o.frustumCulled=false;o.receiveShadow=true;o.castShadow=false;o.visible=false;scene.add(o);return o
 })
}
