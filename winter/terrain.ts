import * as T from 'three'
import {files,grids,height,ground,slope,clamp,rng,rnd,PI,round,floor,min,max,abs,sin,cos,hypot,smooth,dist,v3,textures,valley,meshes,paths,runs,ids,ungroomed,C} from './data'
import {groundHD} from './ground-hd'
import {forestMaterial,forestShadow,nearTrees,nearRange,rowOf} from './forest-hd'
import {renderer,env,scene,camera,sun,patched,surface,object,batch,finishBatch,matrix,U} from './render'
const rockFS=`
 vec3 realN=normalize(inverseTransformDirection(normalize(vNormal),viewMatrix));float steep=clamp(1.-realN.y,0.,1.);
 vec2 ridge=wp+vec2(13.,11.)*noise2(wp*.009);
 float patchwork=fbm(ridge*.018);float talus=fbm(wp*vec2(.14,.085)+patchwork*2.);
 float crisp=noise2(wp*.48);
 float crest=smoothstep(1420.,1980.,worldP.y+patchwork*344.-144.);
 float expo=smoothstep(.08,.43,steep+.19*(talus-.5));
 float sparse=smoothstep(.51,.76,patchwork+.4*(talus-.5))*.58;
 float bottom=smoothstep(.83,1.13,realN.y)*.37;
 float valleyWood=(1.-smoothstep(1420.,1750.,worldP.y))*.26;
 float cover=clamp(crest*.846+expo*.35+bottom+sparse+.17*crisp-valleyWood,0.,1.);
 vec3 woods=mix(vec3(.028,.044,.061),vec3(.194,.221,.266),clamp(talus*1.55-.27,0.,1.));
 float scattered=fbm(vec2(wp.x*.38+worldP.y*.014,wp.y*.29+worldP.y*.019));
 woods*=.35+crisp*.54+.48*scattered;
 vec3 stony=vec3(.72,.79,.86)*(.64+.43*talus+.22*crisp);
 vec3 hills=mix(woods,stony,cover);
 hills=mix(hills,vec3(.087,.105,.115),smoothstep(.27,.46,steep+talus*.17-.09)*.86);
 // Snow-laden tree crowns form irregular groups below the ridgeline.
 float canopy=smoothstep(370.,960.,dEye)*(1.-smoothstep(1390.,1840.,worldP.y+152.*(patchwork-.5)));
 vec2 twigUV=vec2(wp.x*.127+wp.y*.138,wp.y*.121-wp.x*.107+worldP.y*.045);
 float grove=fbm(wp*.012+vec2(17.91,3.10));
 float branches=texture2D(uNoise,twigUV/256.).g*.58+fbm(twigUV*1.68)*.42;
 float bare=smoothstep(.464,.705,grove+talus*.12-.052);
 float crowns=clamp(.018+.202*branches+.465*pow(branches,4.)+.076*crisp-.052*bare,0.,1.);
 vec3 forest=vec3(.63,.731,.835)*(crowns*(.727+grove*.82));
 hills=mix(hills,forest,canopy*(.75-.427*bare)*(1.-.45*expo));
 float farTint=smoothstep(980.,5300.,dEye);
 hills=mix(hills,hills*vec3(.62,.72,.96)+vec3(.047,.074,.12),farTint);
 float valleyMist=(1.-smoothstep(920.,1420.,worldP.y))*smoothstep(630.,3100.,dEye);
 hills=mix(hills,vec3(.64,.75,.92),valleyMist*.34);
 if(wp.y< -5700.){
    float terminal=length(wp-vec2(-2812.,-5861.));
    vec2 track=vec2(wp.x*.84-wp.y*.54,wp.y*.84+wp.x*.54);
    float grain=texture2D(uSnow,wp*.132).g;
    float groomer=sin(track.x*52.)*.026*(1.-smoothstep(3.,14.,dEye));
    hills=mix(hills,vec3(.862,.929,1.)*(.764+.214*talus+.232*grain+groomer),1.-smoothstep(42.,79.,terminal));
 }
 diffuseColor.rgb=hills;
`
const snowFS=`
 vec2 uvGround=(wp+vec2(2400.,1680.))/vec2(3600.,2640.);
 vec3 cMap=texture2D(uCover,uvGround).rgb;
 float openSnow=smoothstep(.66,.973,cMap.r);
 vec3 state=texture2D(uPiste,uvGround).rgb;
 float rough=max(state.r,state.g);
 float pisteMask=openSnow*state.b*(1.-rough);
 float edgeMask=smoothstep(0.,.048,min(min(uvGround.x,1.-uvGround.x),min(uvGround.y,1.-uvGround.y)));
 float gravel=smoothstep(.14,.47,steep);
 float drift=fbm(wp*.097+vec2(.22,1.28));
 float pristine=texture2D(uSnow,wp*.076).g;
 float granular=texture2D(uSnow,wp*.33+vec2(.5,.73)).g;
 float fine=1.-smoothstep(18.,100.,dEye);
 float groundLayer=clamp(openSnow+.54*(1.-smoothstep(105.,440.,dEye))+cMap.r*.25+uPowder*.24,0.,1.);
 float variation=1.024+.147*(drift-.5)+.106*(talus-.53)+(.436*(pristine-.765)+.295*(granular-.78))*fine;
 float cloudShadow=fbm(wp*.005+vec2(.006,-.0013)*uTime);
 variation*=1.-.049*smoothstep(.437,.73,cloudShadow);
 variation*=1.+rough*((pristine-.809)*.31+(drift-.5)*.27);
 variation=mix(variation,1.04,uPowder*.44);
 variation*=1.-state.g*.075;
 vec3 groom=vec3(.901,.952,1.)*variation;
 float forestAO=clamp(cMap.b*.89,0.,1.);
 groom*=1.-forestAO*.68;
 float layer=groundLayer*edgeMask*(1.-gravel*.35);
 diffuseColor.rgb=mix(hills,groom,layer);
`
const snowNorm=`
 float nearDetail=1.-smoothstep(7.,62.,dEye);
 vec2 ruv=vec2(wp.x*.921-wp.y*.39,wp.x*.39+wp.y*.921);
 vec2 n1=texture2D(uNormal,ruv*.115).rg*2.-1.;
 vec2 n2=texture2D(uNormal,wp*.274).rg*2.-1.;
 vec2 nearN=(n1*.261+n2*.192)*(1.+rough*1.2);
 float grooves=ruv.y+sin(wp.x*.037)*.72+cos(wp.x*.016+wp.y*.05);
 float spacing=grooves*116.35;
 float fade=1.-smoothstep(.45,2.9,fwidth(spacing));
 float cord=sin(spacing)*fade*pisteMask*(1.-uPowder*.77);
 float ripple=sin(ruv.y*2.26+.57*cos(ruv.x*.12));
 float plank=smoothstep(.94,.995,ripple)*pisteMask;
 vec2 pen=vec2(0.39,.92)*((.11*cord+.023*plank)*nearDetail);
 vec2 crack=nearDetail*nearN+pen;
 // Cut and pushed snow at either edge of several overlapping S-turns.
 float etch=0.;float rut=0.;
 if(dEye<112.){
   for(int i=0;i<3;i++){
     float fl=float(i);vec2 ax=ruv+vec2(fl*31.9,fl*14.);
     float width=5.6+2.976*fl;
     float t=ax.y+sin(ax.x*(.078+.011*fl)+2.2*fl+sin(ax.x*.013))*mix(3.614,5.7,fl*.47);
     t+=.577*sin(ax.x*.188+fl*3.)+ax.x*.189*(fl-1.);
     float w=abs(fract(t/width+.5)-.5)*width-.192;
     float aa=max(.032,fwidth(t)*.47);
     float vis=(1.-smoothstep(.023,.3,aa))*smoothstep(.24,.57,noise2(ax*.072+fl*8.));
     float a=clamp(w/max(.082,aa),-1.,1.);
     etch+=vis*(smoothstep(.0,.09,abs(w))-.57)*(1.-smoothstep(.09,.157+aa,abs(w)));
     rut+=vis*sin(3.14159*a);
   }
 }
 float track=openSnow*uMarks*(1.-uPowder*.83)*(1.-smoothstep(28.,102.,dEye));
 crack+=vec2(.42,.928)*rut*track*.26;
 diffuseColor.rgb*=1.+.255*etch*track;
 normal=normalize(normal+mat3(viewMatrix)*vec3(crack.x,0.,crack.y));
 diffuseColor.rgb*=1.-.053*cord*cord-.024*plank;
`
const snowEnd=`
 float nightSpill=uNight*cMap.g*(.88+.163*patchwork);
 float baseNight=uNight*openSnow;
 outgoingLight+=mix(vec3(.47,.54,.63),vec3(.93,.705,.466),clamp((worldP.x-310.)*.011,0.,1.))*(nightSpill*.54+baseNight*.029)*variation;
 float grain=texture2D(uNoise,wp*.665).a;
 vec3 N=normalize(inverseTransformDirection(normal,viewMatrix));
 float lobe=pow(max(0.,dot(reflect(normalize(worldP-cameraPosition),N),uSun)),17.);
 float crystal=smoothstep(.905,1.,grain)*(.371+lobe)*nearDetail*(1.-uCloud)*(1.-uNight);
 outgoingLight+=vec3(.64,.84,1.)*crystal;
 outgoingLight*=1.-.072*forestAO;
 outgoingLight+=vec3(.027,.042,.072)*openSnow*(1.-uNight)*(.7+.3*drift);
`
const terrainTiles=[]
let mogulPatch,plainNear,plainFar
function pisteMap(){
 const c=document.createElement('canvas'),g=c.getContext('2d')
 c.width=1800;c.height=1320
 g.fillStyle='#000';g.fillRect(0,0,c.width,c.height);g.lineCap=g.lineJoin='round'
 const list=ids.slice().sort((a,b)=>Number(ungroomed.has(a))-Number(ungroomed.has(b)))
 list.push('F3')
 for(let k of list){
    const points=runs[k].p
    g.strokeStyle=k==='F3'?'#00ff00':ungroomed.has(k)?'#ff0000':'#0000ff'
    g.lineWidth=runs[k].width*.557
    g.beginPath()
    points.forEach(([x,z],i)=>i?g.lineTo((x+2400)/2,(z+1680)/2):g.moveTo((x+2400)/2,(z+1680)/2))
    g.stroke()
 }
 const tex=new T.CanvasTexture(c);tex.flipY=false
 return tex
}
function bumpPatch(mat,parent){
 const step=.41,n=600,m=210,verts=[],norm=[],idx=[]
 for(let j=0;j<=m;j++)for(let i=0;i<=n;i++){
   let x=-276+i*.4,z=-240+j*.4,t=j*(n+1)+i
   verts.push(x,height(x,z),z)
   let p=slope(x,z,.37);norm.push(p.x,p.y,p.z)
   if(i<n&&j<m)idx.push(t,t+n+1,t+1,t+1,t+n+1,t+n+2)
 }
 const g=new T.BufferGeometry()
 g.setAttribute('position',new T.Float32BufferAttribute(verts,3));g.setAttribute('normal',new T.Float32BufferAttribute(norm,3));g.setIndex(idx);g.computeBoundingSphere()
 const mgl=new T.Mesh(g,mat);mgl.name='F3 · mogul snow layer';mgl.receiveShadow=true;parent.add(mgl);mogulPatch=mgl
}
export function land(){
 U.uPiste={value:pisteMap()}
 const nearMat=patched(new T.MeshLambertMaterial(),'piste-15',rockFS+snowFS,snowNorm,snowEnd)
 const farMat=patched(new T.MeshLambertMaterial(),'ridge-15',rockFS,'',`
   outgoingLight*=vec3(.97,.995,1.04);
   outgoingLight+=vec3(.021,.038,.066)*(1.-uNight)*smoothstep(500.,1400.,dEye)*(.42+patchwork);
 `)
 plainNear=nearMat;plainFar=farMat
 const terrain=new T.Group();terrain.name='GSI · 3 resolutions';scene.add(terrain)
 for(let layer=0;layer<3;layer++){
  const g=grids[layer],inner=grids[layer-1],{x,z,d,n,m,h}=g,tile=[100,80,80][layer]
  for(let i=0;i<n;i+=tile)for(let j=0;j<m;j+=tile){
   let w=min(n-i,tile),depth=min(m-j,tile)
   if(inner&&x+i*d>=inner.x&&x+(i+w)*d<=inner.x1&&z+j*d>=inner.z&&z+(j+depth)*d<=inner.z1)continue
   const geo=new T.BufferGeometry(),vert=[],norm=[],index=[]
   for(let b=0;b<=depth;b++)for(let a=0;a<=w;a++){
     const ix=i+a,iz=j+b,id=(n+1)*iz+ix
     let px=x+d*ix,pz=z+d*iz,y=h[id]
     vert.push(px,y,pz)
     const nx=(h[ix>0?id-1:id]-h[ix<n?id+1:id])*.5/d,nz=(h[iz>0?id-n-1:id]-h[iz<m?id+n+1:id])*.5/d,mag=1/hypot(1,nx,nz)
     norm.push(nx*mag,mag,nz*mag)
     if(a===w||b===depth)continue
     if(layer===0&&px>=-276&&px< -36&&pz>=-240&&pz< -156)continue
     if(inner&&px>=inner.x&&px<inner.x1&&pz>=inner.z&&pz<inner.z1)continue
     const k=b*(w+1)+a
     index.push(k,k+w+1,k+1,k+1,k+w+1,k+w+2)
   }
   if(!index.length)continue
   geo.setAttribute('position',new T.Float32BufferAttribute(vert,3));geo.setAttribute('normal',new T.Float32BufferAttribute(norm,3))
   geo.setIndex(index);geo.computeBoundingSphere()
   const mesh=new T.Mesh(geo,layer===0?nearMat:farMat);mesh.receiveShadow=layer===0
   mesh.name='Elevation '+d+'m';mesh.renderOrder=layer===0?1:4;terrain.add(mesh)
   terrainTiles.push({mesh,layer,center:geo.boundingSphere.center,r:geo.boundingSphere.radius})
  }
 }
 bumpPatch(nearMat,terrain);addWoods()
}
const trees=[],buckets=new Map(),close=[],treeBoxes=[],hull=new T.Frustum(),mat4=new T.Matrix4()
let forestMat,plainForest,hdForest,hdNear,hdShadow,groundReady=false
function addWoods(){
 const positions=new Int16Array(files['trees.bin'].buffer)
 const wild=rng(91)
 const array=[]
 function add(x,z,h,kind,far=false){
  const tree=[x,z,h,kind,wild()*PI*2,(far?.671:.794)+wild()*(far?.309:.248),far]
  const cellX=floor(x/143),cellZ=floor(z/143),key=cellX+cellZ*1000
  if(!buckets.has(key))buckets.set(key,{x:(cellX+.5)*143,z:(cellZ+.5)*143,p:[]})
  buckets.get(key).p.push(tree)
 }
 for(let i=0;i<positions.length;i+=4)add(positions[i]*.5,positions[i+1]*.5,positions[i+2]*.1,positions[i+3])
 // Small groups of conifers and winter beech along the open lower pistes.
 for(const [x,z,h,i] of [[179,-74,9.8,2],[174,-72,7.1,3],[180,-69,6.8,0],[241,-100,7.8,4],[247,-105,8.12,1],[248,-99,4.28,0],[323,-28,5.9,3],[325,-21,4.9,4],[190,-282,9,4],[187,-284,11,1],[186,-279,7.4,2],[-3,-194,12,1],[-8,-195,8,2]])add(x,z,h,i)
 for(let j=0;j<2800;j++){
   let x=625+wild()*445,z=13+wild()*600
   if(height(x,z)<924||x>731+z*.669)continue
   add(x,z,5.6+wild()*8.3,floor(wild()*6))
 }
 // The long Dragondola ride and the opposite valley are outside the main piste grid.
 for(let i=0;i<76000;i++){
  let x=-3650+wild()*6150,z=-6400+wild()*7800
  if(x>-2399&&x<1198&&z>-1679&&z<958)continue
  if(x< -200&&abs((x-58)*1.556-1391-z)<21)continue
  if(z< -5730&&hypot(x+2812,z+5861)<37)continue
  if(z< -1480&&abs(x-(58+(z+1391)*.644))>875)continue
  add(x,z,8+wild()*8,floor(wild()*6),true)
 }
 // The opposing face of the valley. Use the elevation field to avoid the
 // river, village and bare peaks. Aggregate into uneven stands of forest.
 for(let i=0;i<10960;i++){
   const cx=716+wild()*2060,cz=-2240+wild()*4090,base=height(cx,cz)
   if(base<949||base>1680-104*wild())continue
   const density=.53+.15*(sin(cx*.013+cz*.004)+cos(cz*.028+cx*.017))
   if(wild()>density+.13)continue
   const type=wild()<.75?0:3,start=wild()*3
   let h=5.1+wild()*7.1
   for(let j=0;j<15;j++){
     const theta=start+j*2.394,offset=Math.sqrt(j)*(.44+wild()*.74)*11.16
     const x=cx+cos(theta)*offset,z=cz+sin(theta)*offset,y=height(x,z)
     if(y<943||x<692)continue
     const kind=(wild()<.84?type:3-type)+floor(wild()*3)
     add(x,z,h*(.778+wild()*.56),kind,true)
   }
 }
 for(let i=0;i<6;i++)close.push(batch('tree'+i,72,true))
 // Cycles-rendered, transparent impostors in a 6-column atlas. Nearby trees use full branch geometry as well.
 forestMat=new T.ShaderMaterial({
  uniforms:{...U,atlas:{value:textures.trees},skyColor:{value:scene.fog.color},fogRate:{value:.00016}},side:T.DoubleSide,transparent:false,depthWrite:true,alphaToCoverage:true,
  vertexShader:`
  attribute vec4 perch;attribute vec3 phase;
  varying vec2 sel;varying float shade;varying float range;
  void main(){
    vec3 base=perch.xyz;
    vec3 right=normalize(vec3(cameraPosition.z-base.z,0.,base.x-cameraPosition.x)+vec3(.001,0.,.001));
    vec3 p=base+right*(position.x*perch.w*.75)+vec3(0.,(position.y+.5)*perch.w,0.);
    range=length(p-cameraPosition);
    sel=vec2((phase.x+uv.x*.990+.005)/6.,uv.y);shade=phase.y;
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
  }`,
  fragmentShader:`
  uniform sampler2D atlas;uniform float uNight,uDawn,uCloud,fogRate;uniform vec3 uFog;
  varying vec2 sel;varying float shade;varying float range;
  void main(){
    vec4 tex=texture2D(atlas,sel);
    float a=smoothstep(mix(.31,.12,smoothstep(40.,550.,range)),.67,tex.a);
    if(a<.045)discard;
    vec3 col=pow(max(vec3(.003),tex.rgb),vec3(.455));
    col*=shade*mix(vec3(1.02,1.027,1.05),vec3(1.,.83,.8),uDawn);
    float cover=smoothstep(220.,1420.,range);
    col=mix(col,col*vec3(.61,.686,.714)+vec3(.012,.017,.047),cover);
    col=mix(col,col*vec3(.32,.46,.75),uNight);
    col=mix(col,col*vec3(.85,.91,1.),uCloud*.56);
    float fog=1.-exp(-fogRate*fogRate*range*range-.000111*range);
    gl_FragColor=vec4(mix(col,uFog,fog),a);
  }`
 })
 plainForest=forestMat
 const plane=new T.PlaneGeometry(1,1)
 for(const cell of buckets.values()){
  const g=new T.InstancedBufferGeometry()
  g.index=plane.index;g.attributes={...plane.attributes}
  const pos=[],phase=[]
  for(const [x,z,h,kind,yaw,shade]of cell.p){
   const y=height(x,z)-h*.076
   pos.push(x,y,z,h*1.076);phase.push(kind,shade,yaw)
  }
  g.instanceCount=cell.p.length
  g.setAttribute('perch',new T.InstancedBufferAttribute(new Float32Array(pos),4));g.setAttribute('phase',new T.InstancedBufferAttribute(new Float32Array(phase),3))
  const mesh=new T.Mesh(g,forestMat);mesh.frustumCulled=false;mesh.renderOrder=6;scene.add(mesh)
  cell.mesh=mesh;cell.ball=new T.Sphere(v3(cell.x,height(cell.x,cell.z)+8,cell.z),145)
  trees.push(cell)
 }
}
/** 高畫質地面：先編譯好再換上。 */
export async function applyGround(){
 const m=groundHD(),probe=new T.Scene();probe.fog=scene.fog
 for(const x of [m.near,m.far]){const o=new T.Mesh(mogulPatch.geometry,x);o.receiveShadow=true;probe.add(o)}
 await renderer.compileAsync(probe,camera,scene);groundReady=true;quality()
}
export async function applyForest(){
 // 三樣都建好才一起換上，任何一樣失敗就保留原本的樹林
 const material=forestMaterial(),shadow=forestShadow(),near=nearTrees();hdForest=material;hdShadow=shadow;hdNear=near;quality()
}
/** 依目前畫質切換基本版與高畫質材質。 */
export function quality(){
 const on=env.quality>0
 if(groundReady){const m=groundHD();for(const t of terrainTiles)t.mesh.material=on?(t.layer===0?m.near:m.far):t.layer===0?plainNear:plainFar;mogulPatch.material=on?m.near:plainNear}
 if(hdForest){forestMat=on?hdForest:plainForest;for(const c of trees){c.mesh.material=forestMat;c.mesh.customDepthMaterial=hdShadow}}
 nearRange.value=env.quality===2?24:17;U.uTracks.value=env.quality===2?5:3
 for(const [k,n] of [['uGroom',8],['uWild',6]] as const){const t=U[k]?.value,a=env.quality===2?n:n/2;if(t&&t.anisotropy!==a){t.anisotropy=a;t.needsUpdate=true}}
}
const nearAt=v3(1e9),spot=v3();let nearWas=0
function forestUpdateHD(eye){
 const far=min(3400,2300+env.quality*550)/(1+env.haze*2.9),lod=env.quality===2?1.:.8,R=nearRange.value+1,reach=U.uLocalReach.value
 // 近樹在邊緣 1 公尺內還看不見，所以鏡頭移動超過 0.8 公尺才需要重排
 const moved=nearWas!==R||nearAt.distanceToSquared(eye)>.64
 if(moved){nearAt.copy(eye);nearWas=R;for(const o of hdNear)o.count=0}
 for(const c of trees){
  const d=c.ball.center.distanceTo(eye),seen=d<far&&hull.intersectsSphere(c.ball)
  const cast=!env.indoors&&env.night<.9&&c.ball.center.distanceTo(U.uLocalPosition.value)<145+reach
  c.mesh.visible=seen||cast;c.mesh.castShadow=cast
  if(seen||cast){const f=d<900?1:d<1500?.9:d<2100?.78:.64;c.mesh.geometry.instanceCount=Math.ceil(c.p.length*(d>420?f*lod:1))}
  if(moved&&d<146+R)for(const [x,z,h,kind,rot] of c.p){
   if((x-eye.x)**2+(z-eye.z)**2>R*R)continue
   const o=hdNear[rowOf(kind,h)];if(o.count>=o.instanceMatrix.count)continue
   const s=h*1.076/13;o.setMatrixAt(o.count++,matrix(spot.set(x,height(x,z)-h*.0537,z),rot,s,s,s))
  }
 }
 for(const o of close){o.count=0;o.visible=false}
 for(const o of hdNear)if(moved)finishBatch(o);else o.visible=o.count>0
}
export function forestUpdate(){
 let eye=camera.position
 hull.setFromProjectionMatrix(mat4.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
 if(hdForest&&env.quality>0){forestUpdateHD(eye);finishForest(eye);return}
 if(hdNear)for(const o of hdNear)o.visible=false
 for(let t of close)t.count=0
 for(let c of trees){
  let d=c.ball.center.distanceTo(eye)
  const near=d<183,visible=(d<min(2900,1900+env.quality*445)/(1+env.haze*2.9))&&hull.intersectsSphere(c.ball)
  c.mesh.visible=visible;c.mesh.castShadow=false
  if(visible){
   const f=d<550?1:d<930?.854:d<1400?.75:d<1810?.612:.452
   c.mesh.geometry.instanceCount=Math.ceil(c.p.length*(env.quality===0&&d>380?f*.62:f))
  }
  if(near)for(let [x,z,h,i,rot] of c.p){
   const d2=(x-eye.x)**2+(z-eye.z)**2
   if(d2>1450||close[i].count>=72)continue
   const obj=close[i],s=h/13
   obj.setMatrixAt(obj.count++,matrix(v3(x,height(x,z)-.6,z),rot,s*(i<3?.625:.811),s*.916,s*(i<3?.625:.811)))
  }
 }
 for(let o of close)finishBatch(o)
 finishForest(eye)
}
function finishForest(eye){
 forestMat.uniforms.fogRate.value=scene.fog.density
 for(let t of terrainTiles)t.mesh.visible=t.center.distanceTo(eye)-t.r<2.5/scene.fog.density
}
