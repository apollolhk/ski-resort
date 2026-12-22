// 高畫質地形：1 m 光達法線、沿雪道方向的壓雪紋與轉彎刻痕、林間雪地、岩壁與遠山林相。
import * as T from 'three'
import {ids,paths,runs,sin,cos,round,max,min,floor,hypot} from './data'
import {patched,U} from './render'
// 每個像素記錄它在最近雪道上的（沿線距離、離中線距離、方向），壓雪紋與刻痕才會跟著雪道彎。
export function laneMap(){
 const w=1800,h=1320,data=new Float32Array(w*h*4),best=new Float32Array(w*h).fill(1e9)
 for(const k of ids){
  const q=paths[k],half=runs[k].width*.5,reach=half*1.3+4,n=Math.ceil(reach/2)
  for(let t=0;t<=q.len;t+=1.5){
   const [x,z]=q.at(t),a=q.heading(t,6),dx=sin(a),dz=cos(a),ci=round((x+2400)/2-.5),cj=round((z+1680)/2-.5)
   for(let j=max(0,cj-n);j<=min(h-1,cj+n);j++)for(let i=max(0,ci-n);i<=min(w-1,ci+n);i++){
    const u=(i+.5)*2-2400-x,v=(j+.5)*2-1680-z,d=hypot(u,v);if(d>reach)continue
    const id=j*w+i,score=d/half;if(score>=best[id])continue
    best[id]=score;const o=id*4;data[o]=t+u*dx+v*dz;data[o+1]=u*dz-v*dx;data[o+2]=dx;data[o+3]=dz
   }
  }
 }
 const tex=new T.DataTexture(data,w,h,T.RGBAFormat,T.FloatType);tex.needsUpdate=true;tex.name='lane';return tex
}
const common=`
uniform sampler2D uGround,uMid,uWide,uRock,uGroom,uWild;uniform highp sampler2D uLane;uniform int uTracks;
vec3 unpackN(vec2 c){vec2 q=c*2.-1.;return vec3(q.x,sqrt(max(.02,1.-dot(q,q))),q.y);}
vec3 shoulder(vec3 c){vec3 k=max(c-.72,0.);return min(c,vec3(.72))+.285*(1.-exp(-k*2.6));}
float grit(vec2 p){return texture2D(uNoise,p).r;}
`
const laneFn=`
// s、d：沿線與橫向公尺；dir：下坡方向；回傳是否在雪道內
float lane(vec2 p,out vec2 sd,out vec2 dir){
 vec2 q=(p+vec2(2400.,1680.))*.5-.5;ivec2 b=ivec2(floor(q));vec2 f=q-vec2(b);
 vec4 r=texelFetch(uLane,b+ivec2(f+.5),0);sd=vec2(0.);dir=r.zw;
 if(dot(r.zw,r.zw)<.5)return 0.;
 vec2 rc=(vec2(b+ivec2(f+.5))+.5)*2.-vec2(2400.,1680.),e=p-rc,ref=vec2(r.x+dot(e,r.zw),r.y+dot(e,vec2(r.w,-r.z)));
 float sum=0.;vec2 heading=vec2(0.);
 for(int i=0;i<4;i++){
  ivec2 o=ivec2(i&1,i>>1);vec4 t=texelFetch(uLane,b+o,0);if(dot(t.zw,t.zw)<.5)continue;
  vec2 c=(vec2(b+o)+.5)*2.-vec2(2400.,1680.),g=p-c,v=vec2(t.x+dot(g,t.zw),t.y+dot(g,vec2(t.w,-t.z)));
  if(abs(v.y-ref.y)>.8||abs(v.x-ref.x)>3.)continue;
  float w=(o.x==1?f.x:1.-f.x)*(o.y==1?f.y:1.-f.y)+1e-4;sum+=w;sd+=v*w;heading+=t.zw*w;
 }
 if(sum<=0.){sd=ref;return 1.;}
 sd/=sum;dir=normalize(heading);return 1.;
}
`
const nearFS=`
 vec3 meshN=normalize(inverseTransformDirection(normalize(vNormal),viewMatrix));
 vec2 uvG=(wp+vec2(2400.,1680.))/vec2(3600.,2640.);
 vec3 cMap=texture2D(uCover,uvG).rgb,state=texture2D(uPiste,uvG).rgb,gm=texture2D(uGround,uvG).rgb;
 vec2 rim=min(uvG,1.-uvG);float inside=smoothstep(0.,.03,min(rim.x,rim.y));
 float rough=max(state.r,state.g),openSnow=smoothstep(.66,.973,cMap.r);
 vec3 gN=normalize(mix(meshN,unpackN(gm.rg),inside*(1.-smoothstep(.1,.6,state.g))));
 float ao=mix(1.,gm.b,.92*(1.-state.g));
 float steep=1.-gN.y,drift=fbm(wp*.097+vec2(.22,1.28)),patchwork=fbm((wp+vec2(13.,11.)*noise2(wp*.009))*.018);
 float closeK=1.-smoothstep(26.,150.,dEye),midK=1.-smoothstep(160.,620.,dEye);
 // 自然雪面：兩個尺度、不同轉角，避免看出重複
 vec3 w1=texture2D(uWild,wp*.317).rgb,w2=texture2D(uWild,mat2(.829,.559,-.559,.829)*wp*.071).rgb;
 vec2 n1=w1.rg*2.-1.,n2=(w2.rg*2.-1.)*mat2(.829,.559,-.559,.829);
 vec2 bump=n1*(.62+.4*rough)*closeK+n2*(.55+.75*rough)*midK;
 float cavity=(w1.b-.66)*.55*closeK+(w2.b-.66)*.50*midK;
 // 沿雪道方向的座標
 vec2 sd,dir;float onLane=lane(wp,sd,dir);vec2 side=vec2(dir.y,-dir.x);
 float pisteMask=openSnow*state.b*(1.-rough)*onLane,cord=pisteMask*(1.-uPowder*.8);
 vec2 gx=dFdx(wp),gy=dFdy(wp);
 if(cord>.01){
  vec3 g=textureGrad(uGroom,sd/3.24,vec2(dot(gx,dir),dot(gx,side))/3.24,vec2(dot(gy,dir),dot(gy,side))/3.24).rgb;
  vec2 gn=g.rg*2.-1.;float far=1.-smoothstep(45.,260.,dEye),wear=.62+.55*smoothstep(.25,.7,drift);
  bump=mix(bump,(dir*gn.x+side*gn.y)*wear*1.05*far+n2*.20*midK,cord);
  cavity=mix(cavity,(g.b-.5)*.36*far*wear+(w2.b-.66)*.2*midK,cord);
  // 壓雪車每趟 5.4 m，兩趟之間留一道小雪脊；來回方向讓反光略有深淺
  float lane5=sd.y/5.4+.5,e=(fract(lane5)-.5)*5.4,edge=2.7-abs(e),ridge=exp(-edge*edge*60.)*far;
  bump+=side*sign(e)*ridge*.34*cord;cavity+=ridge*.05*cord+(mod(floor(lane5),2.)-.5)*.017*cord;
 }
 // 前人留下的轉彎刻痕
 float carve=0.;vec2 cut=vec2(0.);
 if(dEye<240.&&openSnow>.02){
  vec2 q=onLane>.5?sd:vec2(wp.x*.92-wp.y*.39,wp.x*.39+wp.y*.92);vec2 sN=onLane>.5?side:vec2(.39,.92);vec2 sT=onLane>.5?dir:vec2(.92,-.39);
  for(int i=0;i<5;i++){
   if(i>=uTracks)break;
   float fl=float(i),W=5.8+1.9*fl,o=q.y+fl*2.13,col=floor(o/W);vec2 h=vec2(hash12(vec2(col,fl*7.+3.)),hash12(vec2(col+31.,fl*5.+9.)));
   float L=15.+17.*h.x,A=.5+(W*.5-1.1)*h.y,ph=6.2832*(q.x/L+h.x*3.7),c=o-(col+.5)*W-A*sin(ph)-.35*sin(q.x*.05+h.y*9.),slopeC=A*6.2832/L*cos(ph);
   float k=1./sqrt(1.+slopeC*slopeC),x=c*k,aa=max(.012,(abs(dot(gx,sN))+abs(dot(gy,sN)))*k*.7+(abs(dot(gx,sT))+abs(dot(gy,sT)))*abs(slopeC)*k*.7);
   float gap=.13+.05*h.x,w=abs(x)-gap,width=.034+.05*abs(cos(ph))*h.y,vis=smoothstep(.30,.62,noise2(vec2(q.x*.9+col*37.,fl*41.+col*3.)))*step(h.x*.7+h.y*.3,.22+uMarks*.55);
   float gs=max(width,aa),groove=exp(-w*w/(gs*gs)),berm=exp(-(w-gs*1.9)*(w-gs*1.9)/(gs*gs*.7))*step(0.,cos(ph)*x);
   float s=vis*width/gs*(1.-smoothstep(90.,235.,dEye));
   carve+=s*(berm*.5-groove*.62);cut+=(sN*k-sT*slopeC*k)*sign(x)*w/gs*groove*s*1.05;
  }
  float amount=openSnow*uMarks*(1.-uPowder*.88);carve*=amount;bump+=cut*amount*.85;
 }
 // 林間雪地：樹蔭、落枝與灌木；遠看時補上被省略的樹影
 float woods=1.-openSnow,shade=clamp(cMap.b*.95,0.,1.);
 float twigs=0.;
 if(woods>.02&&dEye<95.){float litter=texture2D(uNoise,wp*vec2(.128,.041)).g*.55+texture2D(uNoise,vec2(wp.x+wp.y,wp.y-wp.x)*vec2(.036,.105)).r*.45;
 twigs=smoothstep(.54,.80,fbm(wp*vec2(.62,.51)))*smoothstep(.60,.80,litter)*woods*(1.-smoothstep(22.,95.,dEye))*(1.-uPowder*.7);}
 float canopy=woods*smoothstep(260.,1500.,dEye)*(.30+.45*smoothstep(.25,.8,shade+.35*(noise2(wp*.33)-.5)));
 float tone=1.015+.10*(drift-.5)+.05*(patchwork-.5)+cavity+carve*.30;
 tone*=1.-.045*smoothstep(.437,.73,fbm(wp*.005+vec2(.006,-.0013)*uTime));
 tone=mix(tone,1.03+cavity*.5,uPowder*.4);
 vec3 snow=vec3(.928,.957,1.)*tone;
 snow*=mix(vec3(.60,.71,.90),vec3(1.),ao);
 snow*=mix(vec3(1.),vec3(.52,.62,.80),shade*(.62*woods+.42*openSnow));
 snow=mix(snow,vec3(.33,.30,.28),twigs*.58);
 snow=mix(snow,vec3(.315,.345,.40)*(.7+.6*noise2(wp*.21)),canopy);
 // 陡坡露岩
 vec2 cliff=vec2((wp.x*.8+wp.y*.6)*.11,worldP.y*.11);vec3 rk=texture2D(uRock,cliff).rgb;
 float stone=smoothstep(.405,.455,steep+.34*(rk.b-.5)+.10*(patchwork-.5)+.05*(texture2D(uNoise,wp*.11).r-.5))*(1.-openSnow*.9)*inside*(1.-uPowder*.35);
 vec3 rockCol=mix(vec3(.17,.175,.185),vec3(.42,.41,.40),rk.b*1.3)*(.55+.45*ao);
 diffuseColor.rgb=mix(snow,rockCol,stone);
 bump=mix(bump,(rk.rg*2.-1.)*.55*midK,stone);
 float variation=tone,nearDetail=closeK,forestAO=shade;
 vec3 Nw=normalize(gN+vec3(bump.x,0.,bump.y));
`
const farFS=`
 vec3 meshN=normalize(inverseTransformDirection(normalize(vNormal),viewMatrix));
 vec2 uvM=(wp+vec2(6240.,8160.))/vec2(12480.,13440.),uvW=(wp+19200.)/38400.,rm=min(uvM,1.-uvM);
 float inM=smoothstep(0.,.03,min(rm.x,rm.y));
 vec3 a=texture2D(uMid,clamp(uvM,.001,.999)).rgb,b=texture2D(uWide,uvW).rgb,mp=mix(b,a,inM);
 vec3 gN=unpackN(mp.rg);float steep=1.-gN.y,veg=mp.b;
 float patchwork=fbm((wp+vec2(13.,11.)*noise2(wp*.009))*.018),n8=noise2(wp*.37),n3=noise2(wp*1.13+7.),n30=fbm(wp*.061);
 // 雪線以上全白，往下依林相加上落葉林灰與針葉林暗綠
 float treeline=1.-smoothstep(1560.,1880.,worldP.y+260.*(patchwork-.5));
 float detail=1.-smoothstep(2600.,9000.,dEye);
 float stand=clamp(veg*1.18-.08+.34*(n30-.5),0.,1.)*treeline*(1.-smoothstep(.34,.52,steep)*.55);
 float crowns=mix(.5,.32+.72*smoothstep(.25,.75,n8*.62+n3*.38),detail);
 float evergreen=smoothstep(.60,.86,veg+.22*(n30-.5))*treeline;
 vec3 snow=vec3(.86,.91,.985)*(.93+.14*patchwork);
 vec3 bare=mix(vec3(.30,.315,.355),vec3(.62,.665,.735),crowns);
 vec3 fir=mix(vec3(.070,.105,.115),vec3(.44,.50,.565),smoothstep(.42,.98,crowns));
 vec3 hills=mix(snow,mix(bare,fir,evergreen),stand*.93);
 vec3 rk=texture2D(uRock,vec2((wp.x*.8+wp.y*.6)*.021,worldP.y*.021)).rgb;
 float stone=smoothstep(.40,.60,steep+.16*(rk.b-.4)+.12*(n8-.5));
 hills=mix(hills,mix(vec3(.12,.13,.15),vec3(.36,.37,.39),rk.b*1.2),stone*.82);
 hills=mix(hills,snow,smoothstep(.62,.9,gN.y)*(1.-stand)*.35);
 if(wp.y< -5700.){float t=length(wp-vec2(-2812.,-5861.));hills=mix(hills,vec3(.862,.929,1.),1.-smoothstep(42.,79.,t));}
 diffuseColor.rgb=hills;
 vec2 jag=(vec2(n8,n3)-.5)*stand*.55*detail;
 vec3 Nw=normalize(vec3(gN.x*1.08+jag.x,gN.y,gN.z*1.08+jag.y));
`
const normHD=`normal=normalize((viewMatrix*vec4(Nw,0.)).xyz);`
const nearEnd=`
 float spill=uNight*cMap.g*(.88+.163*patchwork),baseNight=uNight*openSnow;
 outgoingLight+=mix(vec3(.47,.54,.63),vec3(.93,.705,.466),clamp((worldP.x-310.)*.011,0.,1.))*(spill*.54+baseNight*.029)*variation*(.75+.25*dot(Nw,normalize(vec3(.3,.8,.3))));
 // 冰晶：隨視角閃爍的細點
 vec3 eyeW=normalize(worldP-cameraPosition);
 if(dEye<70.&&uNight<.9){
  float sc=dEye<9.?1.:dEye<24.?.42:.17;vec2 cell=floor(wp*92.*sc),fp=fract(wp*92.*sc)-.5;float id=hash12(cell),tw=fract(id*57.+dot(eyeW,vec3(31.7,17.3,23.9))*(1.+id));
  float glint=step(.955,id)*smoothstep(.72,1.,tw)*(1.-smoothstep(.16,.46,length(fp)))*(1.-smoothstep(36.,70.,dEye));
  float sunny=clamp(dot(Nw,uSun)*1.6,0.,1.)*(1.-uCloud*.8)*(1.-uNight);outgoingLight+=vec3(.75,.88,1.)*glint*sunny*(1.-stone)*.9*(1.-directShade);
 }
 float lobe=pow(max(0.,dot(reflect(eyeW,Nw),uSun)),22.);
 outgoingLight+=vec3(1.,.93,.82)*lobe*.16*(1.-uCloud)*(1.-uNight)*(1.-stone)*(1.-directShade);
 outgoingLight+=diffuseColor.rgb*vec3(.050,.058,.072)*(.35+.65*openSnow)*(1.-uNight)*(1.-stone)*(.7+.3*drift);
 outgoingLight=shoulder(outgoingLight);
`
const farEnd=`
 outgoingLight+=vec3(.016,.030,.056)*(1.-uNight)*smoothstep(500.,1400.,dEye)*(.42+patchwork);
 outgoingLight=shoulder(outgoingLight);
`
let made:null|{near:T.Material,far:T.Material}=null
export function groundHD(){
 if(made)return made
 U.uLane={value:laneMap()}
 const flat=()=>new T.MeshLambertMaterial()
 const near=patched(flat(),'hd-near-2',nearFS,normHD+'float directShade=mountainShadow(worldP);',nearEnd,common+laneFn)
 const far=patched(flat(),'hd-far-1',farFS,normHD,farEnd,common)
 // 山影只查一次，光照與冰晶共用
 const base=near.onBeforeCompile;near.onBeforeCompile=(s,g)=>{base.call(near,s,g);s.fragmentShader=s.fragmentShader.replace('1.0 - mountainShadow(worldP)','1.0 - directShade')}
 return made={near,far}
}
