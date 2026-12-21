import * as T from 'three'
import {$,C,v3,rng,rnd,grids,files,textures,clamp,mix,abs,min,max,sin,cos,PI,floor,round,smooth,height,meshes,rad,hypot} from './data'
export const canvas=$('view'),scene=Object.assign(new T.Scene(),{fog:new T.FogExp2(0xc6dff4,.00014)}),camera=new T.PerspectiveCamera(57,1,.079,31500)
export let renderer:T.WebGLRenderer
export const env={hour:590/60,weather:0,clock:0,snow:0,cloud:0,daylight:1,twilight:0,night:0,haze:0,sun:v3(),indoors:false,quality:1,perf:1,sim:0}
const uni=(value:any)=>({value}),rndNoise=rng(33)
const noise=new T.DataTexture(Uint8Array.from({length:256*256*4},()=>rndNoise()*256),256,256)
noise.magFilter=T.LinearFilter;noise.minFilter=T.LinearMipmapLinearFilter;noise.generateMipmaps=true;noise.wrapS=noise.wrapT=T.RepeatWrapping;noise.needsUpdate=true
export const U={
 uPiste:uni(null),uShadowFar:uni(null),uWorldToDepth:uni(new T.Matrix4()),uTexel:uni(1/2048),uLocalPosition:uni(v3()),uLocalReach:uni(47),
 uDay:uni(null),uDusk:uni(null),uSnow:uni(null),uMarks:uni(.4),uPowder:uni(0),uNormal:uni(null),uNoise:uni(noise),uCover:uni(null),
 uSun:uni(env.sun),uTime:uni(0),uCloud:uni(0),uNight:uni(0),uDawn:uni(0),uWarm:uni(0),uLight:uni(1),uFog:uni(v3()),uMist:uni(0),
}
export const ambient=new T.HemisphereLight(0xc4d8ff,0xe2e0dd,1.75),sun=new T.DirectionalLight(0xfff2db,2.18)
export const shadowAnchor=new T.Vector3()
const cast=[sun,ambient,sun.target]
const skycode=`
uniform sampler2D uDay,uDusk,uNoise;
uniform vec3 uSun,uFog;uniform float uTime,uCloud,uNight,uDawn,uWarm,uLight,uMist;
varying vec3 vDir;
float hash(vec2 v){return fract(sin(dot(v,vec2(39.029,73.81)))*18247.312);}
void main(){
 vec3 n=normalize(vDir);
 float latitude=asin(clamp(n.y,-1.,1.)), az=atan(n.x,n.z);
 float solar=atan(uSun.x,uSun.z);
 float a=(az-solar)*.1591549431;
 float angle=clamp(dot(n,uSun),0.,1.);
 vec2 t=vec2(.601+a+uTime*.00012,.5-max(0.,latitude)*.31831);
 vec3 blue=texture2D(uDay,t).rgb;
 float cloud=clamp((blue.r-.18)*1.46-.1,0.,1.);
 vec3 day=mix(blue*vec3(.57,.81,1.10)+vec3(.003,.102,.018),blue*vec3(.99,1.015,1.049),cloud);
 vec3 sunset=texture2D(uDusk,vec2(.6+a,.5-max(0.,latitude)*.31831)).rgb;
 vec3 twilight=mix(vec3(.898,.53,.432),vec3(.13,.202,.43),smoothstep(-.06,.52,n.y));
 sunset=mix(twilight,sunset,.42+.37*pow(angle,3.));
 float w=.018*texture2D(uNoise,n.xz*3.1).x;
 vec3 night=mix(vec3(.16,.217,.349),vec3(.008,.025,.082),smoothstep(-.046,.47,n.y))+w;
 vec2 star=vec2(az,latitude)*315.;
 vec2 f=fract(star);float d=hash(floor(star));
 float speck=(1.-smoothstep(.0,.48,length(f-.5)))*smoothstep(.995,1.,d)*smoothstep(.04,.35,n.y);
 night+=speck;
 vec3 moon=normalize(vec3(.59,.47,-.65));
 float dotMoon=max(0.,dot(moon,n));
 night+=vec3(.75,.83,.95)*(.1*pow(dotMoon,270.)+smoothstep(.99991,.99995,dotMoon));
 vec3 sky=mix(mix(day,sunset,uDawn),night,uNight);
 float veil=texture2D(uNoise,n.xz*.81/max(.1,n.y+.18)+uTime*.0003).g;
 sky=mix(sky,mix(uFog,vec3(.72,.769,.826)*(1.-.78*uNight),smoothstep(-.1,.45,n.y))*mix(.91,1.05,veil),uCloud*.95);
 sky=mix(uFog,sky,smoothstep(-.07,.155+.145*uMist,n.y));
 sky=mix(sky,uFog,uMist*(1.-smoothstep(.18,.7,n.y))*.87);
 vec3 corona=mix(vec3(1.,.917,.742),vec3(1.,.64,.36),uDawn);
 sky+=corona*(.15*pow(angle,12.)+.17*pow(angle,92.)+.47*pow(angle,860.)+.8*smoothstep(.99990,.999935,angle))*(1.-uCloud)*(1.-uNight);
 gl_FragColor=vec4(sky,1.);
}`
let sky,flakes,windPos,glints
const skyFog=new T.Color()
const colors={
 sky:C(0xc4ddf5),sunset:C(0xf3bc93),night:C(0x243757),white:C(0xe1e6ea),gray:C(0xbdcbd8),amber:C(0xffb872),sun:C(0xfff0d9),ambient:C(0xc0d8ff),shade:C(0x9cafd9),ground:C(0xe0e7f1),dim:C(0x4972ac)
}
const sunRay=v3(),lastTarget=v3(1e4,1e4,1e4)
let lastH=-1,range=0
export function resize(){
 const w=innerWidth,h=innerHeight
 const ratio=min(devicePixelRatio||1,env.quality===2?2:env.quality===1?1.6:1.05,Math.sqrt((env.quality===2?5100000:env.quality===1?2950000:1300000)/(w*h)))*env.perf
 renderer.setPixelRatio(ratio);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()
}
export function setup(){
 renderer=new T.WebGLRenderer({canvas,powerPreference:'high-performance',antialias:true,alpha:false,stencil:false,preserveDrawingBuffer:false})
 // Keep each atlas below the actual GPU limit, retaining the six column layout.
 const limit=renderer.capabilities.maxTextureSize
 for(const tex of Object.values(textures)){
  const image=tex.image,largest=max(image.width,image.height)
  if(largest<=limit)continue
  const proxy=document.createElement('canvas'),s=limit/largest
  proxy.width=Math.floor(image.width*s);proxy.height=Math.floor(image.height*s)
  proxy.getContext('2d').drawImage(image,0,0,proxy.width,proxy.height)
  tex.image=proxy;tex.needsUpdate=true
 }
 renderer.outputColorSpace=T.SRGBColorSpace
 renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap
 renderer.setClearColor(0xc0dffa);renderer.info.autoReset=true
 resize();addEventListener('resize',resize)
 for(let id of ['Day','Dusk','Snow','Normal','Cover'])U['u'+id].value=textures[id.toLowerCase()]

 sun.castShadow=true;const map=sun.shadow;map.mapSize.setScalar(innerWidth>650?2048:1024);map.bias=-.00018;map.normalBias=.04;map.radius=2.1;map.intensity=.94
 Object.assign(map.camera,{near:.5,far:489})
 scene.add(...cast)
 sky=new T.Mesh(new T.SphereGeometry(26500,48,22),new T.ShaderMaterial({uniforms:U,depthWrite:false,side:T.BackSide,vertexShader:'varying vec3 vDir;void main(){vDir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',fragmentShader:skycode}))
 sky.renderOrder=30;scene.add(sky)
 const flakeCount=7300
 const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(Array.from({length:flakeCount*3},()=>rnd()*37-18.5),3))
 flakes=new T.Points(g,new T.ShaderMaterial({
  uniforms:{...U,uSpeed:uni(1),uAlpha:uni(1),uPx:uni(1),uCabin:uni(0)},transparent:true,depthWrite:false,
  vertexShader:`uniform float uTime,uSpeed,uPx,uCabin;varying float life;
  void main(){
   vec3 p=position;float id=fract(p.x*3.7182);
   p.y-=uTime*(1.1+1.85*id);
   p.x+=uTime*(.5+uSpeed*2.5)+sin(p.y*1.2+id*8.)*.4;
   p.z+=uTime*uSpeed*1.6+cos(p.x*.5)*.49;
   vec3 rel=mod(p-cameraPosition+18.5,37.)-18.5;
   vec4 v=viewMatrix*vec4(cameraPosition+rel,1.);float d=length(rel);
   life=(1.-smoothstep(10.,18.,d))*smoothstep(.5,1.5,d)*(.42+id*.57);
   vec3 real=cameraPosition+rel;
   vec2 hotelP=real.xz-vec2(394.,-230.);
   float across=dot(hotelP,vec2(-.17047,-.98536));
   float depth=dot(hotelP,vec2(.98536,-.17047));
   if(across>-158.6&&across<106.2&&depth> -1.75&&depth<32.&&real.y<980.)life=0.;
   if(uCabin>.5&&d<1.65)life=0.;
   gl_Position=projectionMatrix*v;gl_PointSize=uPx*clamp((14.+id*21.)/max(1.,-v.z),1.,13.);
  }`,
  fragmentShader:`uniform float uAlpha;varying float life;void main(){
    float t=length(gl_PointCoord-.5);gl_FragColor=vec4(.95,.98,1.,(1.-smoothstep(.09,.48,t))*life*uAlpha);
  }`
 }));flakes.frustumCulled=false;flakes.renderOrder=35;scene.add(flakes)
}
export function lighting(dt,focus,mode){
 const h=env.hour,t=(h-11.97)*PI/12,lat=36.79*rad,dec=-16.6*rad
 env.sun.set(-cos(dec)*sin(t),sin(lat)*sin(dec)+cos(lat)*cos(dec)*cos(t),sin(lat)*cos(dec)*cos(t)-cos(lat)*sin(dec))
 const y=env.sun.y,night=1-smooth(-.205,.02,y),dawn=1-smooth(.02,.328,y),warm=1-smooth(.02,.387,y),change=1-Math.exp(-dt*2.7)
 env.snow=mix(env.snow,[0,.23,.96,0][env.weather],change)
 env.cloud=mix(env.cloud,[0,.41,.96,.82][env.weather],change)
 env.haze=mix(env.haze,[0,.17,.74,1][env.weather],change)
 const {cloud,haze}=env
 env.night=night;env.daylight=1-night;env.twilight=dawn
 U.uNight.value=night;U.uDawn.value=dawn;U.uLight.value=1-night;U.uCloud.value=cloud;U.uWarm.value=warm
 U.uMarks.value=clamp(.23+(h-7)*.116,.16,1);U.uPowder.value=env.snow;U.uTime.value=env.sim;U.uMist.value=haze
 skyFog.copy(colors.sky).lerp(colors.sunset,dawn*.87).lerp(colors.white,cloud*.9).lerp(colors.night,night)
 scene.fog.color.copy(skyFog);scene.fog.density=.000171+dawn*.000058+.000044*night+haze*haze*.006
 U.uFog.value.set(...skyFog.clone().convertLinearToSRGB().toArray())
 ambient.color.copy(colors.ambient).lerp(colors.shade,dawn).lerp(colors.white,cloud*.82).lerp(colors.dim,night)
 ambient.groundColor.copy(colors.ground).lerp(colors.shade,dawn*.45).lerp(colors.dim,night*.76)
 ambient.intensity=mix(1.51+cloud*.81,1.12,night)
 sun.color.copy(colors.sun).lerp(colors.amber,warm).lerp(colors.shade,night)
 sun.intensity=(1-cloud*.86)*mix(2.90*smooth(-.046,.094,y),.46,night)
 sunRay.copy(env.sun);sunRay.y=max(.13,y);sunRay.normalize()
 const r=mode==='bird'?205:mode==='hotel'?45:mode==='cabin'?79:57
 U.uLocalPosition.value.copy(focus);U.uLocalReach.value=r
 if(lastTarget.distanceToSquared(focus)>.27||abs(lastH-h)>.001||r!==range){
  range=r;lastTarget.copy(focus);lastH=h
  sun.target.position.copy(focus);sun.position.copy(focus).addScaledVector(sunRay,220)
  Object.assign(sun.shadow.camera,{left:-r,right:r,bottom:-r,top:r})
  sun.shadow.camera.updateProjectionMatrix()
 }
 sky.position.copy(camera.position)
 flakes.visible=env.snow>.005
 if(flakes.visible){
  const u=flakes.material.uniforms
  u.uCabin.value=mode==='cabin'?1:0
  u.uAlpha.value=smooth(0,.10,env.snow)*(.54+.3*env.snow);u.uSpeed.value=env.snow;u.uPx.value=renderer.getPixelRatio()*.77
  flakes.geometry.setDrawRange(0,round(7300*env.snow))
 }
}
export const dummy=new T.Object3D()
export function matrix(p,ry=0,x=1,y=1,z=1,rx=0,rz=0){
 dummy.position.copy(p);dummy.rotation.set(rx,ry,rz,'YXZ');dummy.scale.set(x,y,z);dummy.updateMatrix();return dummy.matrix
}
export const shaderHead=`
varying vec3 worldP;
uniform vec3 uSun,uFog;
uniform float uTime,uNight,uDawn,uWarm,uCloud,uLight,uMist,uMarks,uPowder;
uniform vec3 uLocalPosition;
uniform float uLocalReach,uTexel;
uniform mat4 uWorldToDepth;
uniform sampler2D uShadowFar;
float mountainShadow(vec3 p){
 vec3 q=(uWorldToDepth*vec4(p+vec3(0.,.44,0.),1.)).xyz*.5+.5;
 float r=length(max(vec2(0.),abs(q.xy-.5)-.461));
 if(r>.036||uNight>.92)return 0.;
 float occ=0.;
 for(int i=0;i<7;i++){
    float k=float(i),a=k*2.39;
    vec2 f=vec2(cos(a),sin(a))*(.43*sqrt(k))*uTexel;
    float z=texture2D(uShadowFar,q.xy+f).r;
    occ+=smoothstep(.00021,.00061,q.z-z);
 }
 return occ*(.90/7.)*(1.-smoothstep(.0,.036,r));
}
uniform sampler2D uSnow,uNormal,uCover,uNoise,uPiste;
float hash12(vec2 a){
 vec3 p=fract(vec3(a.xyx)*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
}
float noise2(vec2 p){return texture2D(uNoise,p/256.).r;}
float fbm(vec2 p){
 float l=.52*noise2(p);p=mat2(1.62,-1.42,1.42,1.62)*p;
 l+=.27*noise2(p);p=mat2(1.62,-1.42,1.42,1.62)*p;return l+.21*noise2(p);
}
`
function patched(m,id,fs='',norm='',end='',extra='',vary='',vertex=''){
 m.customProgramCacheKey=()=>id
 m.onBeforeCompile=s=>{
  Object.assign(s.uniforms,U)
  s.vertexShader='varying vec3 worldP;\n'+vary+'\n'+s.vertexShader.replace('#include <project_vertex>',`
   vec4 p0=vec4(transformed,1.);
   #ifdef USE_INSTANCING
      p0=instanceMatrix*p0;
   #endif
   worldP=(modelMatrix*p0).xyz;
   ${vertex}
   #include <project_vertex>`)
  s.fragmentShader=shaderHead+extra+'\n'+s.fragmentShader
   .replace('#include <color_fragment>','#include <color_fragment>\nfloat dEye=distance(worldP,cameraPosition);vec2 wp=worldP.xz;\n'+fs)
   .replace('#include <lights_fragment_begin>',T.ShaderChunk.lights_fragment_begin.replace('directionalShadow.shadowIntensity,','directionalShadow.shadowIntensity * (1.0 - smoothstep(.55,.913,distance(worldP,uLocalPosition)/uLocalReach)),').replace(/(getShadow\( directionalShadowMap[^;]+;)/,'$1\n directLight.color *= 1.0 - mountainShadow(worldP) * smoothstep(.54,.91,distance(worldP,uLocalPosition)/uLocalReach);'))
   .replace('#include <normal_fragment_maps>','#include <normal_fragment_maps>\n'+norm)
   .replace('#include <opaque_fragment>',end+'\n#include <opaque_fragment>')
 }
 return m
}
export const surface=patched(new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide}),'blender-v3',`
 float kind=floor(vKind+.1);vec3 tint=diffuseColor.rgb;
 vec3 wd=normalize(worldP-cameraPosition);
 if(kind==6.||kind==7.){
   vec2 q=wp;if(kind==6.)q=vec2((worldP.z+worldP.x)*2.4,worldP.y*.39);
   float grain=texture2D(uNoise,vec2(q.x*1.61,q.y*.093)).g;
   if(kind==7.){
     vec2 p=vec2(q.x*.985-q.y*.17,q.x*.17+q.y*.985);
     float row=floor(p.x*5.7);vec2 pl=vec2(p.x*5.7,p.y*.62+hash12(vec2(row,8.)));
     float edge=min(fract(pl.x),fract(pl.y)*8.);
     grain=texture2D(uNoise,vec2(p.x*.62,p.y*.014)).b;
     diffuseColor.rgb*=(.88+.15*hash12(floor(pl)))*mix(.84,1.,smoothstep(.005,.036,edge));
   }
   diffuseColor.rgb*=.90+.18*grain;
 }
 if(kind==11.){
   float m=fbm(vec2((worldP.x+worldP.z)*1.46,worldP.y*3.1));
   diffuseColor.rgb=mix(vec3(.086,.161,.148),vec3(.881,.813,.661),smoothstep(.36,.66,m));
 }
`,'',`
 if(kind==1.||kind==3.||kind==2.){
    vec3 wdN=normalize(inverseTransformDirection(normal,viewMatrix));
    vec3 R=reflect(wd,wdN);
    float facing=pow(1.-abs(dot(wd,wdN)),3.);
    float spec=pow(max(0.,dot(R,uSun)),80.)*(1.-uCloud)*(1.-uNight);
    if(kind==2.)outgoingLight+=vec3(.32,.32,.28)*spec+tint*.18*facing;
    else{
       float reflectedSky=smoothstep(-.18,.34,R.y-.105*noise2(R.xz*36.));
       float trees=fbm(vec2(R.x*4.7+5.*R.z+wp.x*.007,R.y*10.+wp.y*.002));
       float reflection=reflect(wd,wdN).y;
       float snowband=1.-smoothstep(-.038,.082,reflection+.084*(trees-.5));
       outgoingLight=outgoingLight*(.47+.68*reflectedSky)+(.012+.11*facing+reflectedSky*.056+snowband*(.087+.084*trees))*vec3(.69,.86,1.)*(1.-uNight);
       outgoingLight+=vec3(.88,.66,.4)*spec;
       float warm=clamp(uNight+uDawn*.29,0.,1.);
       if(kind==3.)outgoingLight=mix(outgoingLight,vec3(1.,.55,.18)*(.26+tint.b*2.55),warm);
    }
 }
 if(kind==0.||kind==5.){
    float dust=noise2(wp*.84);
    float occluded=smoothstep(26.,107.,dEye)*(1.-smoothstep(1300.,2170.,dEye));
    outgoingLight*=1.+.058*(dust-.5);
    outgoingLight+=vec3(.016,.026,.046)*occluded*(1.-uNight);
 }
 if(kind==4.)outgoingLight+=tint*(.28+uNight*2.1);
 if(kind==5.)outgoingLight+=vec3(.016,.026,.041)*(1.-uNight);
 if(kind==6.||kind==7.||kind==8.||kind==10.||kind==11.){
   float lamp=.68+.24*sin(worldP.x*1.43)*sin(worldP.z*1.27);
   vec3 inLight=mix(vec3(.79,.701,.57),vec3(.853,.588,.346),uNight);
   vec3 panel=diffuseColor.rgb*inLight*(.72+lamp*.49);
   outgoingLight=mix(outgoingLight,panel,kind==8.?1.:.75+.15*uNight);
   if(kind==8.)outgoingLight+=tint*.69;
 }
`,'varying float vKind;','attribute float surface;varying float vKind;','vKind=surface;')
export function object(name,pos=v3(),yaw=0,parent=scene,mat=surface,cast=true){
 const mesh=new T.Mesh(meshes[name],mat);mesh.name=name;mesh.position.copy(pos);mesh.rotation.y=yaw;mesh.castShadow=cast;mesh.receiveShadow=true;parent.add(mesh);return mesh
}
export function batch(name,n,cast=false,mat=surface){
 const o=new T.InstancedMesh(meshes[name],mat,n);o.receiveShadow=true;o.castShadow=cast;o.name=name;o.count=0;o.frustumCulled=false;scene.add(o);return o
}
export function finishBatch(o){
 o.visible=o.count>0
 if(o.visible){o.instanceMatrix.needsUpdate=true;if(o.instanceMatrix.clearUpdateRanges){o.instanceMatrix.clearUpdateRanges();o.instanceMatrix.addUpdateRange(0,o.count*16)}}
}
export {patched}
