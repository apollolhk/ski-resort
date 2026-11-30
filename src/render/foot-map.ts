/** 足底壓力圖：由上往下看、腳趾朝上，依六區畫真實腳掌輪廓與熱區。大趾在內側（兩腳大趾相對）。 */
import type {FootPressure,Foot} from '../core/types';

/** 右腳輪廓，座標 100×240；內側（大趾側）在左。左腳以水平鏡射得到。 */
const OUTLINE='M52 238C34 238 24 224 24 204C24 184 32 170 33 152C34 136 22 124 15 108C8 92 8 74 9 58C9 36 18 10 34 8C44 7 48 16 50 20C56 14 64 16 66 24C72 22 79 28 79 37C85 38 88 46 87 55C91 68 90 84 88 100C87 122 84 138 82 156C80 178 80 196 78 208C76 228 66 238 52 238Z';
type Zone=keyof FootPressure;
/** 熱區中心與半徑（右腳座標）。 */
const ZONES:Record<Zone,[number,number,number,number]>={
 bigToe:[27,36,19,32],ballInner:[32,92,21,24],ballOuter:[67,98,22,26],
 archOuter:[68,152,15,30],heelInner:[41,208,21,24],heelOuter:[62,208,20,24],
};
export const ZONE_LABEL:Record<Zone,string>={bigToe:'大趾',ballInner:'內側腳掌前緣',ballOuter:'外側腳掌前緣',archOuter:'外側足弓',heelInner:'內側腳跟',heelOuter:'外側腳跟'};
const NAVY='#10233f',SOLE='#e6eef7',SOLE_OFF='#f1f5fa';

/** 回傳壓力最高的區域名稱，供無障礙描述使用。 */
export function topZone(p:FootPressure):Zone{
 return (Object.keys(ZONES) as Zone[]).reduce((a,b)=>p[b]>p[a]?b:a);
}

export function drawFootMap(canvas:HTMLCanvasElement,pressure:FootPressure,opts:{side:Foot;load:number}){
 const ctx=canvas.getContext('2d');if(!ctx)return;
 const W=canvas.width,H=canvas.height,k=W/100;
 ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,W,H);
 ctx.save();ctx.scale(k,k);ctx.translate(0,1);
 if(opts.side==='left'){ctx.translate(100,0);ctx.scale(-1,1);}
 const path=new Path2D(OUTLINE),lifted=opts.load<=0.001;
 ctx.fillStyle=lifted?SOLE_OFF:SOLE;ctx.fill(path);
 if(!lifted){
  ctx.save();ctx.clip(path);
  for(const z of Object.keys(ZONES) as Zone[]){
   const a=Math.sqrt(Math.min(1,Math.max(0,pressure[z]/0.15))),[cx,cy,rx,ry]=ZONES[z];
   if(a<=0.02)continue;
   ctx.save();ctx.translate(cx,cy);ctx.scale(rx,ry);
   const g=ctx.createRadialGradient(0,0,0,0,0,1);
   g.addColorStop(0,`rgba(180,83,9,${(0.15+0.75*a*a).toFixed(3)})`);
   g.addColorStop(0.45,`rgba(245,158,11,${(0.9*a).toFixed(3)})`);
   g.addColorStop(1,'rgba(245,158,11,0)');
   ctx.fillStyle=g;ctx.beginPath();ctx.arc(0,0,1,0,Math.PI*2);ctx.fill();ctx.restore();
  }
  ctx.restore();
 }
 ctx.lineJoin='round';ctx.lineWidth=2;ctx.strokeStyle=NAVY;
 if(lifted)ctx.setLineDash([5,4]);
 ctx.stroke(path);ctx.setLineDash([]);
 ctx.restore();
}
