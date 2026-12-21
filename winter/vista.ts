import * as T from 'three'
import {U,renderer,scene,sun,env} from './render'
import {v3,files,abs,clamp,min,max,height,hypot,sin,cos,PI} from './data'
// Capture the large-scale winter shadows from the actual mountain and resort geometry.
// This pass follows the sun, not the player. A second, tight shadow camera resolves equipment in motion.
let view,depthCam,frame,lastHour=-100,surfaces
const focus=v3(-646,1200,-394)
export function overhead(){
 view=new T.Scene()
 const radius=1790,dim=min(innerWidth>900?3072:2048,renderer.capabilities.maxTextureSize)
 frame=new T.WebGLRenderTarget(dim,dim,{depthBuffer:true,stencilBuffer:false,format:T.RedFormat,type:T.UnsignedByteType,minFilter:T.NearestFilter,magFilter:T.NearestFilter,generateMipmaps:false})
 frame.depthTexture=new T.DepthTexture(dim,dim,T.UnsignedIntType)
 depthCam=new T.OrthographicCamera(-radius,radius,radius,-radius,60,4960)
 surfaces=new T.MeshBasicMaterial({side:T.DoubleSide,colorWrite:false})
 function wall(g,mtx){
  const b=new T.Mesh(g,surfaces)
  b.matrixAutoUpdate=false;b.matrix.copy(mtx);view.add(b)
 }
 scene.updateMatrixWorld(true)
 scene.traverse(o=>{
    if(!(o instanceof T.Mesh))return
    if(o.name==='Prince'||o.name==='station1'||o.name==='station0'||o.name==='lamp'||o.name==='rack'||o.name==='Elevation 4m'||o.name==='Elevation 24m')wall(o.geometry,o.matrixWorld)
    if(o instanceof T.InstancedMesh&&o.parent&&['Snow park · huts','Mikuni village · Asagai river','Piste start signs · edge markers'].includes(o.parent.name)){
      const b=new T.InstancedMesh(o.geometry,surfaces,o.count)
      b.instanceMatrix=o.instanceMatrix;b.count=o.count;b.matrix.copy(o.matrixWorld);b.matrixAutoUpdate=false;view.add(b)
    }
 })
 const forest=new Int16Array(files['trees.bin'].buffer)
 let verts=[],idx=[]
 for(let i=0;i<forest.length;i+=4){
   let x=forest[i]*.5,z=forest[i+1]*.5,h=forest[i+2]*.1,y=height(x,z),w=h*(forest[i+3]<3?.183:.123)
   let j=verts.length/3
   verts.push(x,y+h,z,x+w,y+h*.16,z,x-w,y+h*.16,z,x,y+h*.16,z+w,x,y+h*.16,z-w)
   idx.push(j,j+1,j+2,j,j+3,j+4)
 }
 let treeCast=new T.BufferGeometry()
 treeCast.setAttribute('position',new T.Float32BufferAttribute(verts,3));treeCast.setIndex(idx)
 view.add(new T.Mesh(treeCast,surfaces))
 U.uShadowFar.value=frame.depthTexture;U.uTexel.value=1/dim
}
export function invalidateShade(){lastHour=-100}
export function shade(){
 if(!view||abs(env.hour-lastHour)<.047||env.night>.98&&lastHour>0)return
 lastHour=env.hour
 let ray=env.sun.clone();ray.y=max(.13,ray.y)
 depthCam.position.copy(focus).addScaledVector(ray.normalize(),2530)
 depthCam.lookAt(focus);depthCam.updateMatrixWorld()
 U.uWorldToDepth.value.multiplyMatrices(depthCam.projectionMatrix,depthCam.matrixWorldInverse)
 const old=renderer.getRenderTarget()
 renderer.setRenderTarget(frame);renderer.clear();renderer.render(view,depthCam);renderer.setRenderTarget(old)
}
