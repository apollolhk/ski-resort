import {loadTextures,readBlender,ground,paths,v3,$,hotelXYZ,toWorld,ha,meshes,files,clamp,min,max,local,height,runs,lifts,cables,ids,codes,stations,nearestDoor} from './data'
import {setup,camera,scene,env,renderer,lighting,object,resize} from './render'
import {land,forestUpdate} from './terrain'
import {resort,surroundings,hazards} from './resort'
import {skier,animateBody,follow,shine} from './skier'
import {overhead,shade,invalidateShade} from './vista'
import {setupUI,updateHUD} from './ui'
import * as sim from './sim'
import {present,forgetPost} from './post'
import {hd,loadHD,detail,restoreHD} from './hd'
import {S,step,home,where,updateNear,clearInput} from './sim'
let last=0,acc=0,animateTime=0,lastHud=-1,fps=0,n=0,begin=0,slow=0,fast=0
function draw(dt=1/60,force=true){
 const now=performance.now()
 animateBody(force||now-animateTime>27)
 if(force||now-animateTime>27)animateTime=now
 const p=follow(dt)
 lighting(dt,p,S.view===3?'bird':S.indoor?'hotel':S.ride?'cabin':'ski')
 shade();forestUpdate();surroundings(S,dt);detail();shine(S.paused||S.modal?0:dt)
 present()
 if(force||now-lastHud>72){lastHud=now;updateHUD(now,force)}
}
function frame(now){
 let dt=min(.093,max(0,(now-last)/1000));last=now
 if(!S.paused&&!S.modal){
  acc+=dt*S.rate
  while(acc>=1/60){step(1/60);acc-=1/60}
 }
 if(!S.freeze)draw(dt,false)
 n++
 if(now-begin>1024){
    S.fps=fps=Math.round(n*1000/(now-begin));begin=now;n=0
    // Leave full-quality mode untouched. Sustained frame time changes only
    // affect pixel density, never the fixed physics step or the field of view.
    if(env.quality!==2&&!S.modal&&!S.paused&&!document.hidden&&!S.freeze){
      slow=fps<27?slow+1:0;fast=fps>51?fast+1:0
      if(slow>=3&&env.perf>.67){env.perf=max(.66,env.perf*.82);slow=0;resize()}
      if(fast>=14&&env.perf<1){env.perf=min(1,env.perf+.09);fast=0;resize()}
    }else{slow=fast=0}
 }
 requestAnimationFrame(frame)
}
async function main(){
 await loadTextures();readBlender();setup();land();resort();skier();overhead()
 home();setupUI();draw()
 const view=$('view')
 view.addEventListener('webglcontextlost',e=>{
   e.preventDefault();clearInput();S.paused=true;S.freeze=true
   $('load').hidden=false;$('loadText').textContent='正在恢復 3D 畫面'
 })
 view.addEventListener('webglcontextrestored',()=>{
   S.freeze=false;S.instant=true;env.perf=.78;invalidateShade();forgetPost();restoreHD();resize()
   $('load').hidden=true
 })
 if(location.hash.includes('qa'))(window as any).dbg={...sim,draw,updateHUD,hazards,env,camera,scene,renderer,paths,height,runs,ids,codes,cables,local,toWorld,nearestDoor,ha,resize,hd}
 last=performance.now();begin=last;requestAnimationFrame(frame)
 $('load').hidden=true;document.body.dataset.ready='1'
 loadHD()
}
main()
