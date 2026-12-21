import {S,events,speed} from './sim'
import {env} from './render'
import {clamp,abs,sin,PI,min,max,rng} from './data'
let ctx:AudioContext,output:GainNode,noise:AudioBuffer,air,slide,edge,cable,rumble,lastStep=0,lastTap=0,lap=-1
const rand=rng(731)
export let enabled=false
function filter(type,freq,Q,vol=0){
  let f=ctx.createBiquadFilter(),g=ctx.createGain(),s=ctx.createBufferSource()
  s.buffer=noise;s.loop=true;f.type=type;f.frequency.value=freq;f.Q.value=Q;g.gain.value=vol
  s.connect(f).connect(g).connect(output);s.start(0,rand()*noise.duration)
  return (v,h=freq,a=.14)=>{const t=ctx.currentTime;g.gain.setTargetAtTime(v,t,a);f.frequency.setTargetAtTime(h,t,.19)}
}
function tone(h,d,v,offset=0){
 if(!ctx||!enabled||document.hidden)return
 const t=ctx.currentTime+offset,g=ctx.createGain(),osc=ctx.createOscillator()
 osc.frequency.value=h;osc.connect(g).connect(output)
 g.gain.setValueAtTime(.00002,t);g.gain.exponentialRampToValueAtTime(v,t+.013)
 g.gain.exponentialRampToValueAtTime(.00002,t+d)
 osc.start(t);osc.stop(t+d+.05)
}
function crunch(freq,vol,sec){
 const s=ctx.createBufferSource(),f=ctx.createBiquadFilter(),g=ctx.createGain()
 let now=ctx.currentTime
 s.buffer=noise;f.type='bandpass';f.Q.value=.76
 f.frequency.setValueAtTime(freq,now);f.frequency.exponentialRampToValueAtTime(freq*.43,now+sec)
 g.gain.setValueAtTime(.00002,now);g.gain.linearRampToValueAtTime(vol,now+.014)
 g.gain.exponentialRampToValueAtTime(.0001,now+sec)
 s.connect(f).connect(g).connect(output);s.start(now,rand()*2);s.stop(now+sec+.04)
}
function init(){
 const C=window.AudioContext||(window as any).webkitAudioContext
 if(!C)return false
 ctx=new C();output=ctx.createGain();output.gain.value=0;output.connect(ctx.destination)
 noise=ctx.createBuffer(1,roundLen(ctx.sampleRate*5),ctx.sampleRate)
 const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=rand()*2-1
 air=filter('lowpass',226,.64);slide=filter('bandpass',1717,.77);edge=filter('bandpass',4287,.9)
 cable=filter('bandpass',405,3.5);rumble=filter('bandpass',105,2.35)
 events.addEventListener('chime',()=>{tone(708,1.57,.043);tone(1062,1.72,.025,.14)})
 events.addEventListener('runEnd',()=>{tone(587,1.1,.036);tone(880,1.7,.031,.12)})
 document.addEventListener('visibilitychange',()=>{if(document.hidden)ctx.suspend().catch(()=>{});else if(enabled)ctx.resume().catch(()=>{})})
 return true
}
const roundLen=n=>Math.round(n)
export async function flipAudio(){
 try{
   if(!ctx&&!init())return false
   if(!enabled)await ctx.resume()
   enabled=!enabled;output.gain.setTargetAtTime(enabled?.68:0,ctx.currentTime,.11)
   if(enabled)tone(918,.67,.025)
   return true
 }catch{return false}
}
export function mixAudio(){
 if(!ctx||!enabled||document.hidden)return
 let v=speed(),r=S.ride,inside=S.indoor||r?.l.cab,wind=inside?.068:.45+.14*env.snow
 const quiet=S.paused||S.modal,run=S.mode==='ski'&&!quiet?clamp(v*.095):0,gust=sin(env.sim*.61)*.051+sin(env.sim*.328)*.039
 const carve=clamp(abs(S.state.skidDeg)*.031+(S.state.effEdgeDeg||0)*.012+(S.state.wedgeDeg||0)*.018)
 air(max(.001,(wind+gust+run*.29)*(quiet?.32:.63)),inside?154:263+v*25+gust*871)
 slide(run*(.05+.145*carve)*(1-env.snow*.39)*(1+gust),720+v*39+carve*613,.067)
 edge(run*(.016+carve*.053),3121+v*58+780*carve,.05)
 const atStation=(S.station?.d||900)<29
 cable(!quiet&&r?.14:atStation&&!quiet?.036:0,345+v*15)
 rumble(!quiet&&r?.29:inside?.056:.023,92+v*4)
 if(!quiet&&S.mode==='walk'&&S.walkSpeed>.1&&abs(S.foot-lastStep)>.78){
   lastStep=S.foot;crunch(S.indoor?411:1130+rand()*350,S.indoor?.137:.169,.21+rand()*.12)
 }
 if(!quiet&&run&&S.keys.has('KeyF')&&env.sim-lastTap>.68){crunch(2511,.186,.143);lastTap=env.sim}
 if(!quiet&&r){
   let i=r.l.supports.findIndex(([x,y,z])=>Math.hypot(x-S.p[0],z-S.p[1])<4)
   if(i!==lap&&i>=0){crunch(318,.18,.29);tone(117,.21,.036,.12)}
   lap=i
 }
}
