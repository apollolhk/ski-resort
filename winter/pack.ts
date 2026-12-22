// 還原 scripts/hd/squeeze.py 重排過的網格包。頁面與背景執行緒共用。
import {unzipSync} from 'fflate'
export function unpack(zip:Uint8Array){
 const raw=unzipSync(zip)['mesh'],size=new DataView(raw.buffer,raw.byteOffset).getUint32(0,true),base=4+size
 const meta:Record<string,number[]>=JSON.parse(new TextDecoder().decode(raw.subarray(4,base))),out=new Uint8Array(raw.length);out.set(raw.subarray(0,base))
 for(const [start,n,count,stride] of Object.values(meta)){
  const o=base+start,io=o+n*stride,idx=new Uint32Array(count)
  for(let j=0;j<stride;j++){let v=0,p=o+j*n;for(let i=0,q=o+j;i<n;i++,q+=stride)out[q]=v=v+raw[p+i]&255}
  let top=-1;for(let i=0;i<count;i++){const p=io+i,d=(raw[p]|raw[p+count]<<8|raw[p+count*2]<<16|raw[p+count*3]<<24)>>>0,v=top+1-(d|0);idx[i]=v;if(v>top)top=v}
  out.set(new Uint8Array(idx.buffer),io)
 }
 return out
}
