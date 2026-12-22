"""Blender modelling helpers. All public functions use east / up / south, metres.
Native .blend geometry uses east / north / up. Panel color is authored in sRGB."""
from pathlib import Path
import bpy, math, json, random, struct, functools, sys, os
import numpy as np
from mathutils import Vector, Matrix, Euler
from math import sin,cos,pi,tau,radians,sqrt
W=Path(os.environ.get('HD_WORK',Path(__file__).resolve().parents[4]/'naeba-hd'))
assets=W/'assets'
work=W/'out'
work.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.unit_settings.scale_length=1.0
scene.render.engine='CYCLES'
scene.cycles.samples=5
scene.cycles.max_bounces=2
scene.cycles.transparent_max_bounces=3
scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED';scene.render.threads=5
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.render.film_transparent=True
scene.world=bpy.data.worlds.new('Snow skylight'); scene.world.use_nodes=True
sky=scene.world.node_tree.nodes.get('Background')
sky.inputs[0].default_value=(.71,.83,1,1);sky.inputs[1].default_value=.86
scene.view_settings.view_transform='Standard'
scene.view_settings.exposure=0
scene.render.resolution_percentage=100
def light():
    data=bpy.data.lights.new('Winter sun','SUN');data.energy=2.04;data.angle=.095;data.color=(1,.95,.84)
    o=bpy.data.objects.new('Winter sun',data);scene.collection.objects.link(o)
    o.rotation_euler=Vector((.53,-.47,-.81)).to_track_quat('-Z','Y').to_euler()
    return o
def camera(pos,at,ortho=None):
    c=bpy.data.cameras.new('Camera');o=bpy.data.objects.new('Camera',c)
    scene.collection.objects.link(o);scene.camera=o
    o.location=pos;o.rotation_euler=(Vector(at)-Vector(pos)).to_track_quat('-Z','Y').to_euler()
    if ortho:c.type='ORTHO';c.ortho_scale=ortho
    c.clip_end=35000
    return o
def group(name,parent=scene.collection):
    g=bpy.data.collections.new(name);parent.children.link(g);return g
def srgb(c):
    if type(c)==str:c=int(c,16)
    return ((c>>16&255)/255,(c>>8&255)/255,(c&255)/255)
@functools.lru_cache(None)
def lin(c):
    return tuple(v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in srgb(c))+(1,)
def tint(c,f):
    col=srgb(c)
    r,g,b=[max(0,min(255,int(v*255*f))) for v in col]
    return (r<<16)|(g<<8)|b
@functools.lru_cache(None)
def material(c,kind):
    m=bpy.data.materials.new(('%06x'%c)+'.'+str(kind));m.use_nodes=True;m.diffuse_color=lin(c)
    m['surface']=kind;m['srgb24']=c
    shader=m.node_tree.nodes.get('Principled BSDF')
    shader.inputs['Base Color'].default_value=lin(c)
    shader.inputs['Roughness'].default_value=.9 if kind==0 else [.65,.17,.29,.22,.46,.88,.62,.45,.35,.12,.52,.6][kind]
    if kind in (1,2,3,9):shader.inputs['Metallic'].default_value=.44 if kind!=2 else .71
    if kind in (4,8):shader.inputs['Emission Color'].default_value=lin(c);shader.inputs['Emission Strength'].default_value=1.45 if kind==4 else .26
    return m
class Model:
    """hd doubles curve resolution and chamfers solid boxes; far-distance variants use hd=False."""
    def __init__(self,hd=True,bevel=True):
        self.v=[];self.f=[];self.c=[];self.s=[];self.n=[]
        self.hd=hd;self.bevel=bevel
    def add(self,verts,faces,c,tag=0,smooth=False,normals=None):
        n=len(self.v);self.v.extend(verts);self.f.extend([tuple(n+i for i in f) for f in faces]);self.c.extend([(c,tag)]*len(faces));self.s.extend([smooth]*len(faces))
        self.n.extend(normals if normals is not None else [(0,0,0)]*len(verts))
    def mesh(self,name,col=None,loc=(0,0,0),yaw=0):
        if col==None:col=scene.collection
        mesh=bpy.data.meshes.new(name);mesh.from_pydata([(x,-z,y)for x,y,z in self.v],[],self.f);mesh.update()
        palette=dict.fromkeys(self.c);index={}
        for i,(c,k) in enumerate(palette):mesh.materials.append(material(c,k));index[(c,k)]=i
        mesh.polygons.foreach_set('material_index',np.asarray([index[c]for c in self.c],dtype='i'))
        if not self.hd:mesh.polygons.foreach_set('use_smooth',np.asarray(self.s,dtype=bool))
        else:
            # Every face smooth, hard edges above 48 degrees, explicit normals on chamfered boxes.
            mesh.polygons.foreach_set('use_smooth',np.ones(len(self.f),dtype=bool))
            mesh.set_sharp_from_angle(angle=radians(48))
            mesh.update()
            own=np.asarray(self.n,dtype='f').reshape(-1,3)[:,[0,2,1]]*np.array([1,-1,1],dtype='f')
            if own.any():
                loops=len(mesh.loops)
                cn=np.empty(loops*3,dtype='f');mesh.corner_normals.foreach_get('vector',cn);cn=cn.reshape(-1,3)
                vi=np.empty(loops,dtype=np.int32);mesh.loops.foreach_get('vertex_index',vi)
                sel=np.any(own[vi]!=0,axis=1);cn[sel]=own[vi][sel]
                mesh.normals_split_custom_set(cn.tolist())
        o=bpy.data.objects.new(name,mesh);col.objects.link(o)
        o.location=(loc[0],-loc[2],loc[1]);o.rotation_euler.z=yaw
        return o
    def box(self,pos,dims,c,tag=0,rot=None,bevel=None):
        x,y,z=pos;a,b,d=[v/2 for v in dims]
        r=None
        if rot!=None:r=rot if isinstance(rot,Matrix) else Euler(rot,'ZXY').to_matrix()
        if bevel is None:
            lo=min(dims);bevel=0
            if self.hd and self.bevel and lo>=.03 and max(dims)>=.15:
                if self.bevel is True or self.bevel(pos,dims):bevel=max(.006,min(.02,lo*.14))
        if bevel:return self._chamfer(pos,(a,b,d),bevel,c,tag,r)
        v=[(-a,-b,-d),(a,-b,-d),(a,b,-d),(-a,b,-d),(-a,-b,d),(a,-b,d),(a,b,d),(-a,b,d)]
        if r!=None:v=[r@Vector(t) for t in v]
        self.add([(x+i,y+j,z+k) for i,j,k in v],[(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],c,tag)
    def _chamfer(self,pos,half,e,c,tag,r):
        # 24 vertices, one set per cube face, each carrying that face normal: flat faces, rounded-looking edges.
        verts=[];normals=[];index={}
        for axis in range(3):
            for sign in (-1,1):
                for su in (-1,1):
                    for sv in (-1,1):
                        sg=[0,0,0];sg[axis]=sign;sg[(axis+1)%3]=su;sg[(axis+2)%3]=sv
                        p=[sg[i]*(half[i]-(0 if i==axis else e)) for i in range(3)]
                        nn=[0,0,0];nn[axis]=sign
                        index[(axis,tuple(sg))]=len(verts);verts.append(Vector(p));normals.append(Vector(nn))
        faces=[]
        def face(ids):
            pts=[verts[i] for i in ids]
            centre=sum(pts,Vector())/len(pts)
            nn=(pts[1]-pts[0]).cross(pts[2]-pts[0])
            faces.append(tuple(ids if nn.dot(centre)>0 else ids[::-1]))
        for axis in range(3):
            for sign in (-1,1):
                ring=[]
                for su,sv in ((-1,-1),(1,-1),(1,1),(-1,1)):
                    sg=[0,0,0];sg[axis]=sign;sg[(axis+1)%3]=su;sg[(axis+2)%3]=sv
                    ring.append(index[(axis,tuple(sg))])
                face(ring)
        for a0,a1 in ((0,1),(1,2),(2,0)):
            a2=3-a0-a1
            for s0 in (-1,1):
                for s1 in (-1,1):
                    ids=[]
                    for axis,s2 in ((a0,-1),(a0,1),(a1,1),(a1,-1)):
                        sg=[0,0,0];sg[a0]=s0;sg[a1]=s1;sg[a2]=s2
                        ids.append(index[(axis,tuple(sg))])
                    face(ids)
        for sx in (-1,1):
            for sy in (-1,1):
                for sz in (-1,1):face([index[(k,(sx,sy,sz))] for k in range(3)])
        if r!=None:verts=[r@v for v in verts];normals=[r@v for v in normals]
        self.add([(pos[0]+v.x,pos[1]+v.y,pos[2]+v.z) for v in verts],faces,c,tag,True,[tuple(v) for v in normals])
    def rod(self,A,B,r,c,tag=0,n=8,top=None,caps=True,smooth=True):
        a=Vector(A);b=Vector(B);w=(b-a).normalized()
        if (b-a).length<.001:return
        if self.hd and max(r,top or 0)>=.012:n=min(40,n*2) if n>4 else 8
        u=w.orthogonal().normalized();v=w.cross(u)
        vec=[u*cos(t*tau/n)+v*sin(t*tau/n) for t in range(n)]
        p=[a+e*r for e in vec]+[b+e*(r if top==None else top) for e in vec]
        f=[(j,(j+1)%n,(j+1)%n+n,j+n)for j in range(n)]
        if caps:f+=[tuple(reversed(range(n))),tuple(range(n,2*n))]
        self.add(p,f,c,tag,smooth)
    def pole(self,x,y,z,r,h,c,tag=0,n=12,top=None):
        self.rod((x,y,z),(x,y+h,z),r,c,tag,n,top)
    def beam(self,a,b,w,d,c,tag=0):
        a=Vector(a);b=Vector(b);v=b-a
        self.box((a+b)/2,(w,d,v.length),c,tag,v.to_track_quat('Z','Y').to_matrix())
    def glob(self,p,d,c,tag=0,n=10,m=6,rot=None,exact=False):
        # Closed ellipsoid with single pole vertices, normals oriented outwards.
        if self.hd and not exact and max(d)>=.02:n=round(n*1.7);m=round(m*1.6)
        pts=[]
        def at(j,i):
            s=pi*(j/m-.5);a=i*tau/n
            t=Vector((d[0]*cos(s)*cos(a),d[1]*sin(s),d[2]*cos(s)*sin(a)))
            return Vector(p)+(rot@t if rot else t)
        for j in range(1,m):pts+=[at(j,i) for i in range(n)]
        south=len(pts);pts.append(at(0,0));north=len(pts);pts.append(at(m,0))
        faces=[(j*n+i,(j+1)*n+i,(j+1)*n+(i+1)%n,j*n+(i+1)%n) for j in range(m-2) for i in range(n)]
        faces+=[(south,i,(i+1)%n) for i in range(n)]
        faces+=[((m-2)*n+i,north,(m-2)*n+(i+1)%n) for i in range(n)]
        self.add(pts,faces,c,tag,True)
    def loft(self,profiles,c,tag=0,corner=3,smooth=False,exact=False):
        # Interpolate clockwise rounded-rectangle sections (y, width, depth, radius[, x,z]).
        if self.hd and not exact:corner=min(9,corner*2+1)
        pts=[]
        for p in profiles:
            y,w,d,r=p[:4]; x,z=(p[4],p[5]) if len(p)>4 else (0,0)
            for i,(a,b) in enumerate([(1,1),(-1,1),(-1,-1),(1,-1)]):
                for j in range(corner+1):
                    f=(i+j/corner)*pi/2
                    pts.append((x+a*(w/2-r)+r*cos(f),y,z+b*(d/2-r)+r*sin(f)))
        n=4*(1+corner);m=len(profiles)-1
        f=[(j*n+i,(j+1)*n+i,(j+1)*n+(i+1)%n,j*n+(i+1)%n)for j in range(m)for i in range(n)]
        f+=[tuple(range(n)),tuple(range((m+1)*n-1,m*n-1,-1))]
        self.add(pts,f,c,tag,smooth)
    def pipe(self,pts,r,c,tag=0,n=8):
        # Continuous swept tube so that bends stay smooth.
        p=[Vector(t) for t in pts]
        p=[a for i,a in enumerate(p) if not i or (a-p[i-1]).length>.0005]
        if len(p)<2:return
        if not self.hd:
            for a,b in zip(p,p[1:]):self.rod(a,b,r,c,tag,n)
            return
        if r>=.012:
            n=max(8,n*2)
            # round the corners of the polyline
            q=[p[0]]
            for i in range(1,len(p)-1):
                a,b,d=p[i-1],p[i],p[i+1]
                u=a-b;v=d-b;cut=min(u.length,v.length)*.3;cut=min(cut,r*5)
                s=b+u.normalized()*cut;e=b+v.normalized()*cut
                q+=[s.lerp(b,t).lerp(b.lerp(e,t),t) for t in (0,.33,.67,1)]
            q.append(p[-1]);p=[a for i,a in enumerate(q) if not i or (a-q[i-1]).length>.0005]
        self.tube(p,[r]*len(p),c,tag,n)
    def tube(self,pts,radii,c,tag=0,n=12,caps=True,squash=1,up=None):
        """Smooth tube through pts with a radius per point; squash flattens it along the second axis."""
        p=[Vector(t) for t in pts];m=len(p)
        t=[(p[min(i+1,m-1)]-p[max(i-1,0)]).normalized() for i in range(m)]
        u=Vector(up) if up else t[0].orthogonal()
        pts2=[]
        for i in range(m):
            u=(u-t[i]*u.dot(t[i])).normalized();v=t[i].cross(u)
            pts2+=[p[i]+(u*cos(k*tau/n)+v*sin(k*tau/n)*squash)*radii[i] for k in range(n)]
        f=[(i*n+k,i*n+(k+1)%n,(i+1)*n+(k+1)%n,(i+1)*n+k) for i in range(m-1) for k in range(n)]
        if caps:f+=[tuple(reversed(range(n))),tuple(range((m-1)*n,m*n))]
        self.add(pts2,f,c,tag,True)
    def ring(self,centre,axis,R,r,c,tag=0,n=24,k=8):
        a=Vector(axis).normalized();u=a.orthogonal().normalized();v=a.cross(u)
        pts=[]
        for i in range(n):
            d=u*cos(i*tau/n)+v*sin(i*tau/n)
            pts+=[Vector(centre)+d*(R+r*cos(j*tau/k))+a*r*sin(j*tau/k) for j in range(k)]
        self.add(pts,[(i*k+j,((i+1)%n)*k+j,((i+1)%n)*k+(j+1)%k,i*k+(j+1)%k) for i in range(n) for j in range(k)],c,tag,True)
    def lathe(self,centre,profile,c,tag=0,n=24):
        """Revolve (radius, height) pairs, listed bottom to top, around the vertical axis."""
        x,y,z=centre
        pts=[(x+max(r,.0004)*cos(i*tau/n),y+h,z+max(r,.0004)*sin(i*tau/n)) for r,h in profile for i in range(n)]
        m=len(profile)
        self.add(pts,[(j*n+i,(j+1)*n+i,(j+1)*n+(i+1)%n,j*n+(i+1)%n) for j in range(m-1) for i in range(n)],c,tag,True)
    def sheet(self,grid,c,tag=0,flip=False):
        """Surface through a list of rows of points."""
        rows=len(grid);cols=len(grid[0]);pts=[p for row in grid for p in row];f=[]
        for j in range(rows-1):
            for i in range(cols-1):
                a=j*cols+i;q=(a,a+1,a+cols+1,a+cols)
                f.append(q[::-1] if flip else q)
        self.add(pts,f,c,tag,True)
    def pad(self,pos,dims,c,tag=0,rot=(0,0,0),profile=.28,n=24,levels=10):
        """Upholstered cushion: a superellipsoid filling dims, with a slightly pressed middle."""
        r=Euler(rot,'ZXY').to_matrix();a,b,d=[v/2 for v in dims];pts=[]
        def sp(v):return math.copysign(abs(v)**profile,v)
        def at(j,i):
            t=pi*(j/levels-.5);u=tau*i/n;w=sp(cos(t))
            return Vector(pos)+r@Vector((a*w*sp(cos(u)),b*sp(sin(t)),d*w*sp(sin(u))))
        for j in range(1,levels):pts+=[at(j,i) for i in range(n)]
        south=len(pts);pts.append(at(0,0));north=len(pts);pts.append(at(levels,0))
        f=[(j*n+i,(j+1)*n+i,(j+1)*n+(i+1)%n,j*n+(i+1)%n) for j in range(levels-2) for i in range(n)]
        f+=[(south,i,(i+1)%n) for i in range(n)]+[((levels-2)*n+i,north,(levels-2)*n+(i+1)%n) for i in range(n)]
        self.add(pts,f,c,tag,True)
    def join(self,model,offset=(0,0,0),yaw=0,scale=(1,1,1)):
        c=cos(yaw);s=sin(yaw);u,v,w=offset;dx,dy,dz=scale;n=len(self.v)
        self.v.extend([(u+x*c*dx+z*s*dz,v+y*dy,w+z*c*dz-x*s*dx) for x,y,z in model.v])
        for x,y,z in model.n:
            if x or y or z:
                nx,ny,nz=x/dx,y/dy,z/dz
                t=Vector((nx*c+nz*s,ny,nz*c-nx*s)).normalized();self.n.append(tuple(t))
            else:self.n.append((0,0,0))
        self.f.extend([tuple(n+i for i in f) for f in model.f]);self.c.extend(model.c);self.s.extend(model.s)
def duplicate(obj,co,p,angle=0,scale=(1,1,1)):
    o=obj.copy();o.data=obj.data;co.objects.link(o)
    o.location=(p[0],-p[2],p[1]);o.rotation_euler.z=angle;o.scale=scale[0],scale[2],scale[1]
    return o
def bundle(objects,path):
    # Export the actual evaluated Blender triangle loops, vertex normals, palette and surface IDs.
    body=bytearray();manifest={}
    bpy.context.view_layer.update()
    deps=bpy.context.evaluated_depsgraph_get()
    for key,o in objects.items():
        snapshot=o.evaluated_get(deps);m=snapshot.to_mesh()
        m.calc_loop_triangles()
        palette=np.array([[(e['srgb24']>>16)&255,(e['srgb24']>>8)&255,e['srgb24']&255,e['surface']]for e in m.materials],dtype='u1')
        coords=np.empty(len(m.vertices)*3,dtype='f');m.vertices.foreach_get("co",coords)
        coords=coords.reshape(-1,3)[:,[0,2,1]]*np.array([1,1,-1],dtype='f')
        count=len(m.loop_triangles)
        idx=np.empty(count*3,dtype=np.int32);m.loop_triangles.foreach_get('vertices',idx)
        tintid=np.empty(count,dtype=np.int32);m.loop_triangles.foreach_get('material_index',tintid)
        loop=np.empty(count*3,dtype=np.int32);m.loop_triangles.foreach_get('loops',loop)
        cn=np.empty(len(m.loops)*3,dtype='f');m.corner_normals.foreach_get('vector',cn)
        normal=cn.reshape(-1,3)[loop]
        normal=np.round(normal[:,[0,2,1]]*[127,127,-127]).astype('i1')
        row=np.empty((count*3,20),dtype='u1')
        # Half-millimetre grid: invisible, and the zeroed mantissa bits shrink the download.
        row[:,:12]=(np.round(coords[idx]*2048)/2048).astype('<f4').view('u1').reshape(-1,12)
        row[:,12:15]=normal.view('u1');row[:,15]=0
        row[:,16:]=np.repeat(palette[tintid],3,axis=0)
        # Preserve face order. Shared corners keep data modest without Draco or external files.
        if key in ('concourse','twin'):
            uv=np.empty(len(m.loops)*2,dtype='f');m.uv_layers.active.data.foreach_get('uv',uv)
            uv=uv.reshape(-1,2)[loop];uv[:,1]=1-uv[:,1]
            packed=np.rint(np.clip(uv,0,1)*65535).astype('<u2').view('u1').reshape(-1,4)
            row=np.concatenate((row,packed),axis=1)
        stride=row.shape[1]
        unique,first,inverse=np.unique(row.view('V'+str(stride)).ravel(),return_index=True,return_inverse=True)
        # Drop zero-area triangles (collapsed poles and caps), then keep vertices in first-use order:
        # same format, but the index stream compresses far better.
        tri=inverse.reshape(-1,3)
        tri=tri[(tri[:,0]!=tri[:,1])&(tri[:,1]!=tri[:,2])&(tri[:,0]!=tri[:,2])]
        used,first,inverse=np.unique(tri.ravel(),return_index=True,return_inverse=True)
        order=np.argsort(first);rank=np.empty_like(order);rank[order]=np.arange(len(order))
        unique=unique[used][order];inverse=rank[inverse.ravel()]
        manifest[key]=[len(body),len(unique),len(inverse),stride]
        body.extend(unique.tobytes());body.extend(inverse.astype('<u4').tobytes())
        snapshot.to_mesh_clear()
        print('  Blender asset',key,count,'triangles')
    head=json.dumps(manifest).encode()
    head+=b' '*(-len(head)%4)
    path.write_bytes(struct.pack('<I',len(head))+head+body)
