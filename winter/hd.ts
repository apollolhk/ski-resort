// 高畫質素材：先用基本包開始玩，再依畫面效益逐批下載並換上。任何一批失敗都保留原本畫面。
import * as T from 'three'
import {unpack} from './pack'
import {KTX2Loader} from 'three/examples/jsm/loaders/KTX2Loader.js'
import {files,meshes,readPackSlowly,$} from './data'
import {U,renderer,scene,camera,env,sharperShadows,surfaceHD,skyHD} from './render'
import {applyGround,applyForest,quality as terrainQuality} from './terrain'
import {invalidateShade} from './vista'
import skyDay from './hd/sky-day.jpg?url'
import skyDusk from './hd/sky-dusk.jpg?url'
import skyCloud from './hd/sky-cloud.jpg?url'
import skyNight from './hd/sky-night.jpg?url'
import groundCore from './hd/ground-core.jpg?url'
import groundMid from './hd/ground-mid.jpg?url'
import groundWide from './hd/ground-far.jpg?url'
import snowGroom from './hd/snow-groom.ktx2?url'
import snowWild from './hd/snow-wild.ktx2?url'
import rock from './hd/rock.ktx2?url'
import treeColor from './hd/tree-color.ktx2?url'
import treeNormal from './hd/tree-normal.ktx2?url'
import twig from './hd/twig.ktx2?url'
import treeNear from './hd/tree-near.zip?url'
import models from './hd/models.zip?url'
import lightTwin from './hd/light-twin.jpg?url'
import lightHall from './hd/light-concourse.jpg?url'
export const hd={state:'idle' as 'idle'|'loading'|'ready'|'failed'|'skipped',bytes:0,total:HD_BYTES,done:[] as string[],failed:[] as string[]}
declare const HD_BYTES:number
const lowMemory=()=>((navigator as any).deviceMemory||8)<4
const phone=()=>matchMedia('(pointer: coarse)').matches&&Math.min(screen.width,screen.height)<900
/** 手機、省流量模式、記憶體不足或顯示卡貼圖上限太小時不下載。 */
export function eligible(){
 const save=(navigator as any).connection?.saveData
 return !phone()&&!lowMemory()&&!save&&renderer.capabilities.maxTextureSize>=8192&&!location.hash.includes('basic')
}
async function grab(url:string){
 const r=await fetch(url);if(!r.ok||!r.body)throw new Error('HTTP '+r.status+' '+url)
 const reader=r.body.getReader(),parts:Uint8Array[]=[];let n=0
 for(;;){const {done,value}=await reader.read();if(done)break;parts.push(value);n+=value.length;hd.bytes+=value.length;progress()}
 const all=new Uint8Array(n);let o=0;for(const p of parts){all.set(p,o);o+=p.length}
 return all
}
function progress(){
 const el=$('hd');if(!el)return
 const p=Math.min(99,Math.floor(hd.bytes/hd.total*100))
 el.hidden=hd.state!=='loading';if(!el.hidden)$('hdText').textContent='高畫質載入中 '+p+'%'
}
const ktx=new KTX2Loader()
async function compressed(url:string,repeat=false,srgb=false){
 const data=await grab(url),blob=URL.createObjectURL(new Blob([data]))
 try{
  const t=await ktx.loadAsync(blob);t.wrapS=t.wrapT=repeat?T.RepeatWrapping:T.ClampToEdgeWrapping;t.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace
  t.magFilter=T.LinearFilter;t.minFilter=T.LinearMipmapLinearFilter;t.anisotropy=repeat?6:4;t.needsUpdate=true;return t
 }finally{URL.revokeObjectURL(blob)}
}
async function picture(url:string,{mips=true,wrapX=false}={}){
 const bmp=await createImageBitmap(new Blob([await grab(url)],{type:'image/jpeg'}),{colorSpaceConversion:'none',premultiplyAlpha:'none'})
 const t=new T.Texture(bmp as any);t.flipY=false;t.generateMipmaps=mips;t.minFilter=mips?T.LinearMipmapLinearFilter:T.LinearFilter;t.magFilter=T.LinearFilter;t.anisotropy=mips?4:1
 if(wrapX)t.wrapS=T.RepeatWrapping;t.needsUpdate=true;return t
}
/** 解壓與還原放到背景執行緒；瀏覽器不支援時直接在頁面做。 */
function geometry(zip:Uint8Array){
 return new Promise<Uint8Array<ArrayBuffer>>(done=>{
  const plain=()=>done(unpack(zip) as Uint8Array<ArrayBuffer>)
  try{
   const w=new Worker(new URL('./pack-worker.ts',import.meta.url),{type:'module'})
   w.onmessage=e=>{w.terminate();done(e.data)};w.onerror=()=>{w.terminate();plain()};w.postMessage(zip)
  }catch{plain()}
 })
}
const far:{m:T.Mesh,lo:T.BufferGeometry,hi:T.BufferGeometry,d:number}[]=[],spot=new T.Vector3()
/** 依距離在精細與輕量模型間切換，每格都便宜。 */
export function detail(){
 for(const f of far){
  const d=spot.copy(f.m.position).sub(camera.position).length()-(f.m.name==='Prince'?150:0),k=f.m.geometry===f.hi?1.12:1
  const g=env.quality>0&&d<f.d*k?f.hi:f.lo;if(f.m.geometry!==g)f.m.geometry=g
 }
}
const breathe=()=>new Promise<void>(r=>requestAnimationFrame(()=>r()))
/** 先把貼圖送上顯示卡（一格一張）再換材質，避免滑行中卡頓。 */
async function upload(...list:T.Texture[]){for(const t of list){renderer.initTexture(t);await breathe()}}
async function skies(){
 const [a,b,c,d]=await Promise.all([skyDay,skyDusk,skyCloud,skyNight].map(u=>picture(u,{mips:false,wrapX:true})))
 await upload(a,b,c,d);U.uDay.value.dispose();U.uDusk.value.dispose();U.uDay.value=a;U.uDusk.value=b;U.uCloudSky.value=c;U.uStars.value=d;skyHD()
}
async function ground(){
 const [core,mid,wide,groom,wild,stone]=await Promise.all([picture(groundCore),picture(groundMid),picture(groundWide),compressed(snowGroom,true),compressed(snowWild,true),compressed(rock,true)])
 await upload(core,mid,wide,groom,wild,stone)
 Object.assign(U,{uGround:{value:core},uMid:{value:mid},uWide:{value:wide},uGroom:{value:groom},uWild:{value:wild},uRock:{value:stone}})
 await applyGround()
}
async function forest(){
 const [color,normal,leaf,zip]=await Promise.all([compressed(treeColor,false,true),compressed(treeNormal),compressed(twig,false,true),grab(treeNear)])
 files['tree-near.bin']=await geometry(zip);await upload(color,normal,leaf)
 Object.assign(U,{uTreeColor:{value:color},uTreeNormal:{value:normal},uTwig:{value:leaf}});await applyForest()
}
async function buildings(){
 const [zip,twin,hall]=await Promise.all([grab(models),picture(lightTwin,{mips:false}),picture(lightHall,{mips:false})])
 const fresh=await readPackSlowly(await geometry(zip),breathe);await upload(twin,hall)
 const swap=new Map<T.BufferGeometry,T.BufferGeometry>()
 for(const [name,g] of Object.entries(fresh))if(meshes[name]){swap.set(meshes[name],g);meshes[name]=g}
 // 單獨擺放的大物件：遠處沿用原本的輕量模型
 const range:Record<string,number>={Prince:240,station0:95,station1:95,lamp:70,cannon:60,rack:45,concourse:0,twin:0}
 scene.traverse(o=>{
  const m=o as T.Mesh;if(!m.isMesh||!swap.has(m.geometry))return
  const lo=m.geometry,hi=swap.get(lo)!;m.geometry=hi
  if(range[m.name]&&!(m as any).isInstancedMesh)far.push({m,lo,hi,d:range[m.name]})
 })
 U.uTwin.value=twin;U.uLobby.value=hall;surfaceHD()
}
export async function loadHD(){
 if(hd.state!=='idle')return
 if(!eligible()||env.quality===0){hd.state='skipped';return}
 hd.state='loading';progress();ktx.detectSupport(renderer);ktx.setWorkerLimit(2)
 for(const [name,job] of Object.entries({skies,ground,forest,buildings})){
  try{await job();hd.done.push(name)}catch(e){console.warn('高畫質素材未載入：'+name,e);hd.failed.push(name)}
  await breathe()
 }
 ktx.dispose();sharperShadows();terrainQuality();invalidateShade()
 hd.state=hd.done.length?'ready':'failed';progress();document.body.dataset.hd=hd.failed.length?'partial':hd.state
}
