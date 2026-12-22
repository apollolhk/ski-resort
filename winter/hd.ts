// 高畫質素材：先用基本包開始玩，再依畫面效益逐批下載並換上。任何一批失敗都保留原本畫面。
import * as T from 'three'
import {unpack} from './pack'
import {KTX2Loader} from 'three/examples/jsm/loaders/KTX2Loader.js'
import {files,meshes,readPackSlowly,touch,$} from './data'
import {U,renderer,scene,camera,env,sharperShadows,surfaceHD,skyHD,reflections} from './render'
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
// 全部載入後約用 0.8 GB 顯示記憶體；瀏覽器不回報記憶體時當作足夠
const lowMemory=()=>((navigator as any).deviceMemory||8)<8
/** 手機、平板、省流量模式、記憶體不足 8 GB 或顯示卡貼圖上限太小時不下載。 */
export function eligible(){
 const save=(navigator as any).connection?.saveData
 return !touch&&!lowMemory()&&!save&&renderer.capabilities.maxTextureSize>=8192&&!location.hash.includes('basic')
}
/** 連線或背景解碼太久沒有回應就放棄這一批，後面幾批才接得下去。 */
const within=<V>(job:Promise<V>,seconds:number)=>new Promise<V>((done,fail)=>{const t=setTimeout(()=>fail(new Error('等太久沒有回應')),seconds*1000);job.then(done,fail).finally(()=>clearTimeout(t))})
/** 目前這一批的下載開關；改選「流暢」或同批有檔案失敗時整批停下。 */
let stop=new AbortController()
// 有些主機找不到檔案時會回傳一般網頁（狀態碼仍是 200），所以要看檔頭
const heads:[RegExp,number[]][]=[[/\.jpg/,[255,216,255]],[/\.zip/,[80,75,3,4]],[/\.ktx2/,[171,75,84,88]]]
async function grab(url:string){
 const {signal}=stop,r=await within(fetch(url,{signal}),30);if(!r.ok||!r.body)throw new Error('HTTP '+r.status+' '+url)
 const reader=r.body.getReader(),parts:Uint8Array[]=[];let n=0
 for(;;){const {done,value}=await within(reader.read(),30);if(done)break;signal.throwIfAborted();parts.push(value);n+=value.length;hd.bytes+=value.length;progress()}
 const all=new Uint8Array(n);let o=0;for(const p of parts){all.set(p,o);o+=p.length}
 const head=heads.find(h=>h[0].test(url))?.[1];if(head?.some((v,i)=>all[i]!==v))throw new Error('內容不是預期的素材檔 '+url)
 return all
}
function progress(){
 const el=$('hd');if(!el)return
 const p=Math.min(99,Math.floor(hd.bytes/hd.total*100))
 el.hidden=hd.state!=='loading';if(!el.hidden)$('hdText').textContent='高畫質載入中 '+p+'%'
}
let ktx:KTX2Loader
async function compressed(url:string,repeat=false,srgb=false){
 const data=await grab(url),blob=URL.createObjectURL(new Blob([data]))
 try{
  const t=await within(ktx.loadAsync(blob),60);t.wrapS=t.wrapT=repeat?T.RepeatWrapping:T.ClampToEdgeWrapping;t.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace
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
 return new Promise<Uint8Array<ArrayBuffer>>((done,fail)=>{
  const plain=()=>{try{done(unpack(zip) as Uint8Array<ArrayBuffer>)}catch(e){fail(e)}}
  try{
   const w=new Worker(new URL('./pack-worker.ts',import.meta.url),{type:'module'})
   w.onmessage=e=>{w.terminate();done(e.data)};w.onerror=e=>{e.preventDefault();w.terminate();plain()};w.postMessage(zip)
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
 // 換下來的光影貼圖與模型不再使用；遠處還要用的輕量模型留著
 U.uTwin.value.dispose();U.uLobby.value.dispose();U.uTwin.value=twin;U.uLobby.value=hall
 // 玻璃倒影與積雪起伏要用到天空和雪面的素材，缺了就沿用原本外觀
 if(hd.done.includes('skies')&&hd.done.includes('ground'))surfaceHD()
 const kept=new Set(far.map(f=>f.lo));for(const g of swap.keys())if(!kept.has(g))g.dispose()
}
const jobs={skies,ground,forest,buildings}
export async function loadHD(){
 if(hd.state!=='idle'&&hd.state!=='skipped')return
 if(!eligible()||env.quality===0){hd.state='skipped';return}
 hd.state='loading';progress();ktx=new KTX2Loader();ktx.detectSupport(renderer);ktx.setWorkerLimit(2)
 const left=Object.entries(jobs).filter(([k])=>!hd.done.includes(k)&&!hd.failed.includes(k))
 while(left.length){
  if(env.quality===0){ktx.dispose();hd.state='skipped';progress();return}
  const [name,job]=left[0],before=hd.bytes;stop=new AbortController();const mine=stop
  try{await job();hd.done.push(name)}
  catch(e){
   hd.bytes=before;if(mine.signal.aborted)continue
   mine.abort();console.warn('高畫質素材未載入：'+name,e);hd.failed.push(name)
  }
  left.shift();await breathe()
 }
 ktx.dispose();sharperShadows();terrainQuality();invalidateShade()
 hd.state=hd.done.length?'ready':'failed';progress();document.body.dataset.hd=hd.failed.length?'partial':hd.state
}
/** 改選「流暢」就停止下載；選回較高畫質時從還沒完成的那一批接著抓。 */
export function followQuality(){if(env.quality===0)stop.abort();else if(hd.state==='skipped')loadHD()}
/** 顯示卡重置後，裝備的反射圖要重新產生。 */
export function restoreHD(){if(hd.done.includes('skies'))reflections(true)}
