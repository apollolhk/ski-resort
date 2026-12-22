import {unpack} from './pack'
onmessage=e=>{const out=unpack(e.data);(postMessage as any)(out,[out.buffer])}
