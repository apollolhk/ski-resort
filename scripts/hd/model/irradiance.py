"""Cycles indirect and area lighting for the walkable Prince Hotel interiors.
python irradiance.py twin|concourse [samples] [passes]. Both maps are linear RGB with a square-root transfer.
"""
from lib import *
import hotel,time,hashlib
sizes={'twin':3072,'concourse':4096}
MARGIN=2
def unwrap(o,key,stamp=None):
    # Deterministic charts: edge-connected faces within 60 degrees of a seed face, projected onto its plane.
    # Chamfers therefore share the chart of a neighbouring flat face. Shared by the baker and GL exporter.
    data=o.data;size=sizes[key]
    co=np.empty(len(data.vertices)*3,dtype='f');data.vertices.foreach_get('co',co);co=co.reshape(-1,3).astype('f8')
    polys=[tuple(p.vertices) for p in data.polygons]
    starts=[p.loop_start for p in data.polygons]
    fn=np.empty(len(polys)*3,dtype='f');data.polygons.foreach_get('normal',fn);fn=fn.reshape(-1,3).astype('f8')
    area=np.empty(len(polys),dtype='f');data.polygons.foreach_get('area',area)
    edges={}
    for i,p in enumerate(polys):
        for a,b in zip(p,p[1:]+p[:1]):edges.setdefault((a,b) if a<b else (b,a),[]).append(i)
    near=[[] for _ in polys]
    for faces in edges.values():
        for i in faces:near[i]+=[j for j in faces if j!=i]
    nl=fn.tolist()
    owner=[-1]*len(polys);groups=[]
    for seed in np.argsort(-area,kind='stable').tolist():
        if owner[seed]>=0:continue
        g=len(groups);owner[seed]=g;members=[seed];sx,sy,sz=nl[seed]
        for f in members:
            for j in near[f]:
                if owner[j]<0 and nl[j][0]*sx+nl[j][1]*sy+nl[j][2]*sz>.52:owner[j]=g;members.append(j)
        groups.append(members)
    charts=[]
    for members in groups:
        seed=members[0];n=fn[seed]
        pts=co[list(polys[seed])];edge=np.roll(pts,-1,0)-pts
        v=edge[np.argmax((edge**2).sum(1))];v=v-n*v.dot(n)
        if np.linalg.norm(v)<1e-9:v=np.array((1.,0,0)) if abs(n[0])<.9 else np.array((0,1.,0))
        v/=np.linalg.norm(v);w=np.cross(n,v)
        ids=[i for f in members for i in polys[f]]
        p=co[ids];x=p@v;y=p@w
        dx=max(x.max()-x.min(),1e-6);dy=max(y.max()-y.min(),1e-6)
        if dy>dx:x,y,dx,dy=y,-x,dy,dx
        charts.append((dx,dy,members,(x-x.min())/dx,(y-y.min())/dy))
    order=sorted(range(len(charts)),key=lambda i:(-charts[i][1],-charts[i][0],i))
    def pack(ppm):
        coords=[None]*len(charts);sx=0;sy=0;shelf=0
        for i in order:
            dx,dy=charts[i][:2];density=min(ppm,(size-8)/dx)
            width=max(2,math.ceil(dx*density)+1);height=max(2,math.ceil(dy*density)+1)
            if sx+width+MARGIN*2>size:sx=0;sy+=shelf;shelf=0
            if sy+height+MARGIN*2>size:return None
            coords[i]=(sx+MARGIN,sy+MARGIN,width,height)
            sx+=width+MARGIN*2;shelf=max(shelf,height+MARGIN*2)
        return coords
    ppm=260.0 if key=='twin' else 70.0
    while 1:
        rects=pack(ppm)
        if rects:break
        ppm*=.96
        assert ppm>1,'atlas too small for %d charts'%len(charts)
    out=np.zeros((len(data.loops),2),'f')
    for (dx,dy,members,u,v),(x,y,w,h) in zip(charts,rects):
        k=0
        for f in members:
            for j in range(len(polys[f])):
                out[starts[f]+j]=((x+.5+u[k]*(w-1))/size,(y+.5+v[k]*(h-1))/size);k+=1
    layer=data.uv_layers.get('Cycles light') or data.uv_layers.new(name='Cycles light')
    layer.data.foreach_set('uv',out.flatten());data.update()
    if stamp:
        digest=hashlib.sha1(np.round(co,4).tobytes()+np.round(out,6).tobytes()).hexdigest()
        (work/('uv-%s-%s.txt'%(key,stamp))).write_text(digest)
    print('   UV:',key,len(polys),'faces',len(charts),'charts',round(ppm,1),'px per metre',flush=True)
    return [(r,c[2]) for c,r in zip(charts,rects)]
def fill(name,p,at,size,energy,c=0xffddb2,vertical=0.0):
    light=bpy.data.lights.new(name,'AREA');light.energy=energy;light.color=lin(c)[:3];light.shape='RECTANGLE';light.size=size;light.size_y=vertical or size
    ob=bpy.data.objects.new(name,light);scene.collection.objects.link(ob)
    x,y,z=p;a,b,d=at
    ob.location=(x,-z,y);ob.rotation_euler=Vector((a-x,z-d,b-y)).to_track_quat('-Z','Y').to_euler()
def device():
    prefs=bpy.context.preferences.addons['cycles'].preferences
    try:
        prefs.compute_device_type='METAL';prefs.get_devices()
        for d in prefs.devices:d.use=d.type=='METAL'
        assert any(d.use for d in prefs.devices)
        scene.cycles.device='GPU';return 'METAL GPU'
    except Exception as e:
        print('Metal unavailable:',e);scene.cycles.device='CPU';scene.render.threads=6;return 'CPU'
def bake(key,samples,passes):
    start=time.monotonic()
    size=sizes[key];bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
    obj=getattr(hotel,key)().mesh(key);unwrap(obj,key,'bake')
    obj.select_set(True);bpy.context.view_layer.objects.active=obj
    lights(key)
    tex=bpy.data.images.new('Illumination.'+key,width=size,height=size,float_buffer=True,alpha=True)
    tex.colorspace_settings.name='Non-Color'
    for m in obj.data.materials:
        node=m.node_tree.nodes.new('ShaderNodeTexImage');node.image=tex
        m.node_tree.nodes.active=node
        shader=m.node_tree.nodes.get('Principled BSDF')
        shader.inputs['Metallic'].default_value=0;shader.inputs['Roughness'].default_value=.82
        if m['surface']==8:shader.inputs['Emission Strength'].default_value=1.5
    scene.render.engine='CYCLES';scene.cycles.samples=samples//passes;scene.cycles.max_bounces=3
    scene.cycles.diffuse_bounces=2;scene.cycles.glossy_bounces=0;scene.cycles.use_adaptive_sampling=False
    scene.cycles.use_denoising=False
    print('Device',device(),flush=True)
    total=None;light=np.empty((size,size,4),np.float32)
    blank=np.full(size*size*4,-1,np.float32)
    for i in range(passes):
        scene.cycles.seed=i*101+7
        tex.pixels.foreach_set(blank)
        bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=MARGIN,margin_type='EXTEND',use_clear=False)
        tex.pixels.foreach_get(light.reshape(-1))
        frame=light[::-1,:,:3].copy()
        total=frame if total is None else total+frame
        np.save(work/('light-'+key+'.npy'),total/(i+1))
        print(key,'pass',i+1,'of',passes,(i+1)*(samples//passes),'samples',round(time.monotonic()-start),'s',flush=True)
def lights(key):
    sky.inputs[0].default_value=(.65,.79,1.,1.)
    sky.inputs[1].default_value=.45
    if key=='twin':
        fill('Window light',(0,1.46,-.44),(0,1.32,4.1),2.42,83,0xe3efff,1.55)
        fill('Headboard',(-1.301,1.16,3.14),(-1.5,2.3,3.14),.12,5.5,0xffcd7a,4.42)
        fill('Headboard bounce',(-1.284,.948,3.2),(-.47,.64,3.2),.098,4.4,0xffbf71,4.82)
        for z in (2,4,6,7.71):fill('Downlight',(.906,2.621,z),(.19,.2,z),.4,7.6,0xffeccc)
        fill('Bedside indirect',(.08,2.45,3.58),(-.59,0,3.48),1.41,8.8,0xffefdb,3.2)
    else:
        # Close the exterior behind window panels. The four doors admit reflected snow light.
        m=Model();b=m.box
        for wall_start,end in [(-158,-133.71),(-130.28,-74.71),(-71.28,-6.71),(-3.29,72.29),(75.71,106)]:
            b(((wall_start+end)*.5,2,-.093),(end-wall_start,4.6,.17),0x617483,0)
        m.mesh('enclosure')
        for u,no in hotel.doors:
            fill('Entrance',(u,1.51,-.35),(u,.7,5.3),3.48,175,0xe9f3ff,2.76)
            for i in [-1,0,1]:
                x=u+i*3.26
                fill('Counter lamp',(x,2.92,12.43),(x,.2,12.42),.55,23,0xffeabf)
                fill('Wall washer',(x,3.79,14.37),(x,2.29,15.81),1.1,13,0xffdaa2)
            fill('Counter footlight',(u,.232,11.855),(u,0,11.37),9.78,10.6,0xffcf7d,.094)
            for x in (-7.74,7.74):fill('Elevator spot',(u+x,3.88,14.11),(u+x,0,15.1),1.28,14,0xffe7c3)
            fill('Nook',(u+12.44,2.54,12.19),(u+12.44,0,11.64),3.61,27.4,0xffd791,.52)
            fill('Lockers',(u-10.55,3.92,2.53),(u-10.55,0,1.67),6.74,35.1,0xffe5c1,.83)
        for i in range(-151,111,10):
            for z in (4.1,8.6,13.7):
                fill('Concourse',(i,3.966,z),(i,.3,z+.14),7.44,76,0xffefd9,2.73)
def refine(key):
    # Filter in linear space independently on each chart, ignoring texels nobody baked, keeping contact
    # shadows, then regenerate every margin from the nearest texel so charts never bleed into each other.
    from scipy.ndimage import gaussian_filter,distance_transform_edt
    from PIL import Image,ImageDraw
    size=sizes[key]
    obj=getattr(hotel,key)().mesh(key+'-refine');charts=unwrap(obj,key)
    uv=np.empty(len(obj.data.loops)*2,dtype='f');obj.data.uv_layers.active.data.foreach_get('uv',uv)
    uv=uv.reshape(-1,2)*size;uv[:,1]=size-uv[:,1]
    img=np.load(work/('light-'+key+'.npy'))
    covered=img[:,:,0]>=-.001
    img[~covered]=0
    ids=Image.new('I',(size,size),0);draw=ImageDraw.Draw(ids)
    polys=obj.data.polygons
    for c,(rect,members) in enumerate(charts):
        for f in members:
            a=polys[f].loop_start;b=a+polys[f].loop_total
            pts=[(float(x)-.5,float(y)-.5) for x,y in uv[a:b]]
            draw.polygon(pts,fill=c+1,outline=c+1)
    ids=np.asarray(ids)
    valid=covered&(ids>0)
    out=img.copy();done=np.zeros((size,size),bool)
    sigma=1.25 if key=='concourse' else 1.6
    for c,((x,y,w,h),members) in enumerate(charts):
        x0,x1=x-MARGIN,x+w+MARGIN;y0,y1=size-y-h-MARGIN,size-y+MARGIN
        mine=valid[y0:y1,x0:x1]&(ids[y0:y1,x0:x1]==c+1)
        if not mine.any():mine=covered[y0:y1,x0:x1]
        if not mine.any():continue
        a=img[y0:y1,x0:x1];m=mine.astype('f4')
        norm=gaussian_filter(m,sigma,mode='constant')
        soft=gaussian_filter(a*m[:,:,None],(sigma,sigma,0),mode='constant')/np.maximum(norm,1e-6)[:,:,None]
        gain=np.abs(soft[:,:,1]-a[:,:,1])/(soft[:,:,1]+.087)
        weight=(.965*(1.-np.clip((gain-.25)*1.58,0.,.89)))[:,:,None]
        out[y0:y1,x0:x1][mine]=(soft*weight+(1.-weight)*a)[mine]
        done[y0:y1,x0:x1]|=mine
    near=distance_transform_edt(~done,return_distances=False,return_indices=True)
    out=out[near[0],near[1]]
    encode(key,out)
    values=out[done]
    print(key,'texel percentiles',np.round(np.percentile(values,[10,25,50,75,90,99],axis=0),3),'coverage',round(float(done.mean()),3),flush=True)
def encode(key,irradiance,quality=92):
    from PIL import Image
    pixels=np.sqrt(np.clip(irradiance/3.22,0,1))*255
    Image.fromarray(np.uint8(np.rint(pixels))).save(work/('light-'+key+'.jpg'),quality=quality,subsampling=0,optimize=True)
if __name__=='__main__':
    k=sys.argv[1] if len(sys.argv)>1 else 'twin'
    if 'filter' not in sys.argv:bake(k,int(sys.argv[2])if len(sys.argv)>2 else 256,int(sys.argv[3])if len(sys.argv)>3 else 4)
    refine(k)
