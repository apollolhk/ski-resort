"""Render preview-*.png from an exported pack (so the export itself is what gets looked at).
python preview.py [--bin path] shot ...
"""
from lib import *
from verify import load
args=sys.argv[1:];path=work/'blender-hd.bin'
if '--bin' in args:i=args.index('--bin');path=Path(args[i+1]);del args[i:i+2]
pack=load(path)
def lin_np(c):
    c=c/255.;return np.where(c<=.04045,c/12.92,((c+.055)/1.055)**2.4)
def mat(surface,lightmap=None):
    name='pv%d%s'%(surface,lightmap or '')
    if name in bpy.data.materials:return bpy.data.materials[name]
    m=bpy.data.materials.new(name);m.use_nodes=True;nt=m.node_tree;N=nt.nodes;L=nt.links
    bsdf=N.get('Principled BSDF');out=N.get('Material Output')
    col=N.new('ShaderNodeAttribute');col.attribute_name='col'
    if lightmap:
        tex=N.new('ShaderNodeTexImage');tex.image=bpy.data.images.load(str(work/('light-%s.jpg'%lightmap)),check_existing=True)
        tex.image.colorspace_settings.name='Non-Color';tex.extension='EXTEND'
        uv=N.new('ShaderNodeUVMap');uv.uv_map='bake';L.new(uv.outputs[0],tex.inputs[0])
        sq=N.new('ShaderNodeVectorMath');sq.operation='MULTIPLY';L.new(tex.outputs[0],sq.inputs[0]);L.new(tex.outputs[0],sq.inputs[1])
        sc=N.new('ShaderNodeVectorMath');sc.operation='SCALE';sc.inputs[3].default_value=3.22*1.5;L.new(sq.outputs[0],sc.inputs[0])
        mu=N.new('ShaderNodeVectorMath');mu.operation='MULTIPLY';L.new(col.outputs['Color'],mu.inputs[0]);L.new(sc.outputs[0],mu.inputs[1])
        e=N.new('ShaderNodeEmission')
        if surface in (4,8):L.new(col.outputs['Color'],e.inputs[0]);e.inputs[1].default_value=1.2
        else:L.new(mu.outputs[0],e.inputs[0])
        L.new(e.outputs[0],out.inputs[0])
    else:
        L.new(col.outputs['Color'],bsdf.inputs['Base Color'])
        bsdf.inputs['Roughness'].default_value=[.75,.22,.35,.28,.5,.85,.65,.55,.5,.2,.75,.8][surface]
        if surface in (1,2,3):bsdf.inputs['Metallic'].default_value=.4
        if surface in (4,8):
            L.new(col.outputs['Color'],bsdf.inputs['Emission Color']);bsdf.inputs['Emission Strength'].default_value=1.2
    return m
def place(key,pos=(0,0,0),yaw=0,light=None,scale=(1,1,1)):
    d=pack[key];tri=d['idx'].reshape(-1,3).astype(int)
    p=d['pos'][:,[0,2,1]]*np.array([1,-1,1])
    mesh=bpy.data.meshes.new(key);mesh.from_pydata(p.tolist(),[],tri.tolist());mesh.update()
    col=d['col'];kinds=col[:,3]
    a=mesh.attributes.new('col','FLOAT_COLOR','POINT')
    rgba=np.ones((len(p),4),'f');rgba[:,:3]=lin_np(col[:,:3].astype(float));a.data.foreach_set('color',rgba.ravel())
    used=sorted(set(kinds.tolist()))
    for k in used:mesh.materials.append(mat(k,light))
    mesh.polygons.foreach_set('material_index',np.array([used.index(k) for k in kinds[tri[:,0]]],dtype='i'))
    if d['uv'] is not None:
        layer=mesh.uv_layers.new(name='bake')
        uv=d['uv'][tri.ravel()].copy();uv[:,1]=1-uv[:,1];layer.data.foreach_set('uv',uv.astype('f').ravel())
    mesh.polygons.foreach_set('use_smooth',np.ones(len(tri),dtype=bool))
    # 不套用自訂法線：Blender 5.3.1 的 normals_split_custom_set_from_vertices 在這裡會讓 Python 崩潰，預覽用平滑著色即可
    o=bpy.data.objects.new(key,mesh);scene.collection.objects.link(o)
    o.location=(pos[0],-pos[2],pos[1]);o.rotation_euler.z=yaw;o.scale=(scale[0],scale[2],scale[1])
    return o
def ground(y=0,size=400,c=0xeef3fa):
    m=Model(hd=False);m.add([(-size,y,-size),(-size,y,size),(size,y,size),(size,y,-size)],[(0,1,2,3)],c,5);m.mesh('ground')
def view(pos,at,fov=50,res=(1600,900),name='x',samples=32):
    c=camera((pos[0],-pos[2],pos[1]),(at[0],-at[2],at[1]))
    c.data.angle=radians(fov)
    scene.render.resolution_x,scene.render.resolution_y=res
    scene.render.film_transparent=False;scene.cycles.samples=samples;scene.cycles.use_denoising=True
    scene.render.filepath=str(work/('preview-%s.png'%name))
    bpy.ops.render.render(write_still=True)
    print('wrote',scene.render.filepath,flush=True)
def clear():
    bpy.ops.object.select_all(action='SELECT');bpy.ops.object.delete()
def outdoor():
    clear();light();ground(-.02)
def hotel_scene():
    clear();light();ground(-.08)
    place('Prince')
    for u in (-132,-73,-5,74):
        for s in (-1,1):
            place('door',(u+s*.815,.02,-.09));place('rack',(u+s*8,.05,-2.6))
def lobby_scene():
    clear();place('concourse',light='concourse')
    for s in (-1,1):
        place('staff'+str(int(s+1)),(-5+s*3.26-s*.631,.042,13.532),pi-s*.075)
        place('elevator',(-5+7.74+s*.556,.03,14.226),light=None)
def room_scene():
    clear();place('twin',light='twin')
def shots(name):
    if name=='hotel':hotel_scene();view((-5,2.1,-17),(-5,3.0,0),62,name='hotel-entrance')
    if name=='facade':hotel_scene();view((-48,15,-62),(-22,15,0),55,name='hotel-facade')
    if name=='detail':hotel_scene();view((2,3,-10),(-12,2.0,-1),55,name='hotel-detail')
    if name=='lobby':lobby_scene();view((-5,1.65,5.4),(-5,1.55,16),68,name='lobby-desk')
    if name=='lounge':lobby_scene();view((1.5,1.75,7.0),(9,.8,13),70,name='lobby-lounge')
    if name=='lockers':lobby_scene();view((-11,1.8,6),(-14,1.0,0),70,name='lobby-lockers')
    if name=='room':room_scene();view((.75,1.65,6.3),(-.5,.8,1.6),82,name='room')
    if name=='roomdesk':room_scene();view((-.6,1.5,3.9),(1.3,.8,.6),75,name='room-desk')
    if name=='chairs':
        outdoor();place('carpair',(-1.3,3.3,0),.45);place('carquad',(1.4,3.3,0),.45);place('carhood',(4.6,3.3,0),.45)
        view((3.2,2.7,6.6),(1.5,1.4,0),52,name='chairs')
    if name=='cabins':
        outdoor();place('carA',(-1.8,4.2,0),.6);place('carB',(1.8,4.2,0),.6)
        view((3.8,3.2,7.8),(0,1.9,0),52,name='cabins')
    if name=='cabinin':
        outdoor();place('insideA',(0,4.1,0));view((-.55,1.65,.6),(1.1,.55,-.35),88,name='cabin-inside')
    if name=='skier':
        outdoor();place('visitor0',(-.65,0,0),.5);place('visitor1',(.65,0,0),-.35)
        view((.5,1.45,2.9),(0,.82,0),48,(1200,1200),name='skier',samples=48)
    if name=='seated':
        outdoor();place('carpair',(0,3.6,0));place('seated0',(.3,3.6,0));place('seated1',(-.3,3.6,0));view((1.8,2.0,3.6),(0,1.2,0),45,(1200,1200),name='seated')
    if name=='staff':
        clear();light();ground(-.001,c=0x8a7059);place('staff0',(-.38,0,0),.18);place('staff1',(.38,0,0),-.18)
        view((0,1.35,1.9),(0,1.15,0),46,(1200,1200),name='staff',samples=48)
    if name=='station0':outdoor();place('station0',(0,4.2,0));view((11,4.4,15),(-2,2.4,0),55,name='station-chair')
    if name=='station1':outdoor();place('station1',(0,5.5,0));view((17,7.4,23),(-1,2.6,0),55,name='station-cabin')
    if name=='props':
        outdoor();place('lamp',(-5,1,0),.3);place('cannon',(-2,0,0),.9);place('rack',(2,0,0));place('tower',(4.8,7,0),scale=(1,7,1));place('sheave0',(4.8,7,0));place('door',(.1,0,-1.5))
        view((1,5,19),(0,4.4,0),50,name='props')
for name in args:shots(name)
