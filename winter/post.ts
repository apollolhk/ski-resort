// 環境遮蔽、細節銳化與去色帶。只在「均衡」與「高畫質」使用。
import * as T from 'three'
import {renderer,scene,camera,env} from './render'
import {touch} from './data'
let main:T.WebGLRenderTarget|undefined,ao:T.WebGLRenderTarget|undefined,soft:T.WebGLRenderTarget|undefined,w=0,h=0
const quad=new T.Mesh(new T.PlaneGeometry(2,2)),stage=new T.Scene(),eye=new T.Camera();quad.frustumCulled=false;stage.add(quad)
const vs='varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}'
const u={tColor:{value:null},tDepth:{value:null},tAO:{value:null},inv:{value:new T.Matrix4()},px:{value:new T.Vector2()},half2:{value:new T.Vector2()},scale:{value:1},near:{value:.079},far:{value:31500},night:{value:0},sharp:{value:.2},depth:{value:.86},axis:{value:new T.Vector2()}}
const depthFn=`uniform sampler2D tDepth;uniform mat4 inv;uniform float near,far;
float dist(vec2 p){float z=texture2D(tDepth,p).r*2.-1.;return 2.*near*far/(far+near-z*(far-near));}
vec3 at(vec2 p){float d=dist(p);vec4 q=inv*vec4(p*2.-1.,1.,1.);return q.xyz/q.w*(d/(-q.z/q.w));}`
const make=(fragmentShader:string)=>new T.ShaderMaterial({uniforms:u,vertexShader:vs,fragmentShader,depthTest:false,depthWrite:false,toneMapped:false})
const aoMat=make(`varying vec2 v;uniform vec2 half2;uniform float scale;${depthFn}
void main(){
 vec3 p=at(v);float d=-p.z;if(d>900.){gl_FragColor=vec4(1.);return;}
 vec3 l=p-at(v-vec2(half2.x,0.)),r=at(v+vec2(half2.x,0.))-p,b=p-at(v-vec2(0.,half2.y)),t=at(v+vec2(0.,half2.y))-p;
 vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t));
 float R=clamp(.55+d*.022,.55,7.),pix=min(R*scale/d,.09);
 float a=6.2832*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))),occ=0.;
 for(int i=0;i<10;i++){
  float f=(float(i)+.5)/10.,g=a+float(i)*2.39996;vec2 o=vec2(cos(g),sin(g))*sqrt(f)*pix;o.x*=half2.x/half2.y;
  vec2 q=v+o;if(q.x<0.||q.y<0.||q.x>1.||q.y>1.)continue;vec3 s=at(q)-p;float m=length(s);occ+=max(0.,dot(s/m,n)-.11-.0009*d)*(1.-smoothstep(R*.45,R*1.25,m));
 }
 gl_FragColor=vec4(mix(clamp(1.-occ/10.*2.35,0.,1.),1.,smoothstep(450.,900.,d)));
}`)
const blurMat=make(`varying vec2 v;uniform sampler2D tAO;uniform vec2 axis;${depthFn}
void main(){float d=dist(v),s=0.,w=0.;for(int i=-3;i<=3;i++){vec2 q=v+axis*float(i);float k=exp(-float(i*i)*.16)*max(0.,1.-abs(dist(q)-d)/(.05*d+.12));s+=texture2D(tAO,q).r*k;w+=k;}gl_FragColor=vec4(s/max(w,1e-4));}`)
const outMat=make(`varying vec2 v;uniform sampler2D tColor,tAO;uniform vec2 px;uniform float night,sharp,depth;
vec3 lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 enc(vec3 c){return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));}
void main(){
 vec3 c=texture2D(tColor,v).rgb,n=texture2D(tColor,v+vec2(0.,px.y)).rgb,s=texture2D(tColor,v-vec2(0.,px.y)).rgb,e=texture2D(tColor,v+vec2(px.x,0.)).rgb,w=texture2D(tColor,v-vec2(px.x,0.)).rgb;
 vec3 lo=min(c,min(min(n,s),min(e,w))),hi=max(c,max(max(n,s),max(e,w)));vec3 dc=hi-lo;float edge=max(dc.r,max(dc.g,dc.b));c=clamp(c+(c*4.-n-s-e-w)*sharp*(1.-smoothstep(.10,.34,edge)),lo,hi);
 float a=texture2D(tAO,v).r;vec3 q=lin(c);q*=mix(vec3(1.),mix(vec3(a*.92,a*.97,min(1.,a*1.05)),vec3(a),night),depth);
 c=enc(q);c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;gl_FragColor=vec4(c,1.);
}`)
const buffer=new T.Vector2()
function size(){
 const s=renderer.getDrawingBufferSize(buffer);if(s.x===w&&s.y===h)return
 dropPost();w=s.x;h=s.y
 main=new T.WebGLRenderTarget(w,h,{samples:4,type:T.UnsignedByteType,colorSpace:T.SRGBColorSpace,generateMipmaps:false,depthTexture:new T.DepthTexture(w,h,T.FloatType)})
 // 讓場景材質照直接上螢幕的方式輸出 sRGB，既有材質外觀才不會變
 main.texture.internalFormat='RGBA8';(main as any).isXRRenderTarget=true
 const o={type:T.UnsignedByteType,format:T.RedFormat,depthBuffer:false} as const,a=Math.ceil(w/2),b=Math.ceil(h/2)
 ao=new T.WebGLRenderTarget(a,b,o);soft=new T.WebGLRenderTarget(a,b,o);u.px.value.set(1/w,1/h);u.half2.value.set(1/a,1/b)
}
function pass(m:T.Material,t:T.WebGLRenderTarget|null){quad.material=m;renderer.setRenderTarget(t);renderer.render(stage,eye)}
export function present(){
 if(env.quality===0||touch){if(w)dropPost();renderer.setRenderTarget(null);renderer.render(scene,camera);return}
 size();renderer.setRenderTarget(main);renderer.render(scene,camera)
 const calls=renderer.info.render.calls,tris=renderer.info.render.triangles
 u.inv.value.copy(camera.projectionMatrixInverse);u.near.value=camera.near;u.far.value=camera.far;u.scale.value=.5/Math.tan(camera.fov*Math.PI/360);u.night.value=env.night;u.depth.value=env.indoors?.38:.86
 u.tDepth.value=main.depthTexture;u.tColor.value=main.texture;u.sharp.value=env.quality===2?.13:.18
 pass(aoMat,ao);u.tAO.value=ao.texture;u.axis.value.set(u.half2.value.x,0);pass(blurMat,soft);u.tAO.value=soft.texture;u.axis.value.set(0,u.half2.value.y);pass(blurMat,ao);u.tAO.value=ao.texture
 pass(outMat,null);renderer.info.render.calls=calls;renderer.info.render.triangles=tris
}
/** 顯示卡重置後舊緩衝已經不存在，直接重建。 */
export function forgetPost(){main=ao=soft=undefined;w=h=0}
/** 釋放後製用的畫面緩衝。 */
function dropPost(){for(const t of [main,ao,soft])t?.dispose();w=h=0}
