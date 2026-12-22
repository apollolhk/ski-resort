"""高畫質樹木：Poly Haven 冷杉（CC0）＋程式生成的冬季山毛櫸，依受雪面長出積雪。
用法：HD_WORK=… python scripts/hd/trees_hd.py build <kind>   產生單棵樹（.npz）
      HD_WORK=… python scripts/hd/trees_hd.py render <kind>  8 個方位算圖（顏色、法線、遮蔽）
      HD_WORK=… python scripts/hd/trees_hd.py pack           合成圖集與近景網格
座標：x 東、y 上、z 南（與遊戲相同）。每棵樹縮放到 12.2 單位高，放在 9.75×13 的格子裡，根部在格底上方 0.27。
"""
import os, sys, math, random
from pathlib import Path
import numpy as np
W = Path(os.environ.get('HD_WORK', Path.home() / 'AgentWork/滑雪遊戲/naeba-hd'))
OUT = W / 'out' / 'trees'; OUT.mkdir(parents=True, exist_ok=True)
KINDS = ['fir_a', 'fir_b', 'fir_c', 'fir_tall', 'beech_a', 'beech_b', 'beech_c']
VIEWS = 8; CW, CH = 768, 1024; TOP = 12.2
BARK, TWIG, SNOW, DEAD = 0, 1, 2, 3

# ---------- 積雪 ----------
def snow_mesh(points, weight, voxel, spread=.075, thick=.05, level=.3, rough=.012):
    """把受雪點雲變成貼著枝葉的雪墊。spread：橫向攤開（公尺）；thick：厚度。"""
    from scipy.ndimage import gaussian_filter, map_coordinates
    from skimage.measure import marching_cubes
    lo = points.min(0) - .3; hi = points.max(0) + .35
    dim = np.ceil((hi - lo) / voxel).astype(int) + 1
    grid = np.zeros(dim, np.float32)
    for i in range(3):
        p = points + np.array([0, thick * (.25 + i * .42), 0]) * weight[:, None]
        idx = np.round((p - lo) / voxel).astype(int); np.add.at(grid, tuple(idx.T), weight)
    cap = 1.15 * (voxel / .03) ** 1
    grid = np.minimum(grid, cap)
    grid = gaussian_filter(grid, (spread / voxel, max(.6, thick * .42 / voxel), spread / voxel))
    v, f, n, _ = marching_cubes(grid, level * cap * .5)
    if rough:
        rng = np.random.default_rng(5); q = rng.random((48, 48, 48), 'f4')
        def nz(s): return map_coordinates(q, (v * voxel * s).T % 47, order=1, mode='wrap')[:, None] - .5
        v = v - n * (nz(9.) * rough * 1.6 + nz(23.) * rough) / voxel
    return (v * voxel + lo).astype('f4'), f[:, ::-1].astype('i4')

def thin(v, f, target):
    import fast_simplification
    if len(f) <= target: return v, f
    a, b = fast_simplification.simplify(v.astype('f4'), f.astype('i4'), 1 - target / len(f)); return a.astype('f4'), b.astype('i4')

def exposure(pts, others, cell=.045, dirs=14, spread=.62, depth=.10, seed=3):
    """從天頂附近多個方向看得到的比例＝會積雪的程度。"""
    rng = np.random.default_rng(seed); acc = np.zeros(len(pts), 'f4')
    allp = others
    for i in range(dirs):
        a = i * 2.39996; r = spread * math.sqrt(i / dirs)
        sh = np.array([math.cos(a) * r, math.sin(a) * r])
        q = allp[:, [0, 2]] - allp[:, 1:2] * sh; p = pts[:, [0, 2]] - pts[:, 1:2] * sh
        lo = np.minimum(q.min(0), p.min(0)) - cell
        w = int((max(q[:, 0].max(), p[:, 0].max()) - lo[0]) / cell) + 3
        def key(b):
            k = ((b - lo) / cell).astype(int); return k[:, 1] * w + k[:, 0]
        kq, kp = key(q), key(p); top = np.full(max(kq.max(), kp.max()) + 1, -1e9, 'f4')
        np.maximum.at(top, kq, allp[:, 1])
        acc += np.clip(1 - (top[kp] - pts[:, 1] - depth) / .16, 0, 1)
    return acc / dirs

def tri_points(v, f, n, seed=1):
    rng = np.random.default_rng(seed)
    a, b, c = v[f[:, 0]], v[f[:, 1]], v[f[:, 2]]
    cr = np.cross(b - a, c - a); area = np.linalg.norm(cr, axis=1) * .5
    pick = rng.choice(len(f), n, p=area / area.sum()); r = rng.random((n, 2)); s = np.sqrt(r[:, :1])
    return a[pick] * (1 - s) + b[pick] * s * (1 - r[:, 1:]) + c[pick] * s * r[:, 1:], (cr / (2 * area[:, None] + 1e-12))[pick]

# ---------- 冷杉 ----------
RECIPE = {  # 一株由幾株交錯疊成：（來源、轉角、水平比例、高度比例）
    'fir_a': [('fir_a', 0, 1.05, 1), ('fir_b', 2.1, 1.12, .985), ('fir_a', 4.05, 1.0, .955)],
    'fir_b': [('fir_b', .6, 1.05, 1), ('fir_b', 2.75, 1.1, .97), ('fir_a', 4.7, .86, .94)],
    'fir_c': [('fir_c', 0, .98, 1), ('fir_a', 2.4, 1.22, .93), ('fir_c', 4.2, .92, .90)],
    'fir_tall': [('fir_tall', 0, 1.18, 1)]}
def compose(kind):
    out = {}
    cache = {}
    for n, (src, yaw, sx, sy) in enumerate(RECIPE[kind]):
        if src not in cache: cache[src] = load_fir(src)
        q = TOP / cache[src]['hi'][0][:, 1].max(); c, s = math.cos(yaw), math.sin(yaw)
        for lod, (v, f, u, k) in cache[src].items():
            v = v * q; v = np.stack([(v[:, 0] * c + v[:, 2] * s) * sx, v[:, 1] * sy, (v[:, 2] * c - v[:, 0] * s) * sx], 1).astype('f4')
            if lod == 'lo' and n: keep = k == TWIG; f, u, k = f[keep], u[keep], k[keep]
            out.setdefault(lod, []).append((v, f, u, k))
    res = {}
    for lod, parts in out.items():
        base = 0; F = []
        for v, f, u, k in parts: F.append(f + base); base += len(v)
        res[lod] = (np.concatenate([p[0] for p in parts]), np.concatenate(F), np.concatenate([p[2] for p in parts]), np.concatenate([p[3] for p in parts]))
    return res
def load_fir(kind):
    import bpy
    tall = kind == 'fir_tall'
    src = W / 'dl/tree' / ('fir/fir.blend' if tall else 'sap/sap.blend')
    bpy.ops.wm.open_mainfile(filepath=str(src))
    deps = bpy.context.evaluated_depsgraph_get()
    res = {}
    names = {'hi': 'fir_tree_01_geometry_nodes', 'lo': 'fir_tree_01_geometry_nodes'} if tall else \
            {'hi': f'fir_sapling_medium_{kind[-1]}_LOD0', 'lo': f'fir_sapling_medium_{kind[-1]}_LOD1'}
    for lod, name in names.items():
        o = bpy.data.objects[name]
        if tall and lod == 'lo':   # 用 LOD1 的枝葉片換掉高模枝葉，再重新散佈
            for q in list(bpy.data.objects):
                low = bpy.data.objects.get(q.name + '_LOD1')
                if low: q.modifiers.clear(); q.data = low.data
            bpy.context.view_layer.update(); deps = bpy.context.evaluated_depsgraph_get()
        ev = o.evaluated_get(deps)
        vs, fs, us, ks = [], [], [], []; base = 0
        def take(me, mat):
            nonlocal base
            me.calc_loop_triangles(); n = len(me.vertices); t = len(me.loop_triangles)
            if not t: return
            co = np.empty(n * 3, 'f'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
            co = co @ np.array(mat.to_3x3()).T + np.array(mat.translation)
            tv = np.empty(t * 3, 'i'); me.loop_triangles.foreach_get('vertices', tv)
            tl = np.empty(t * 3, 'i'); me.loop_triangles.foreach_get('loops', tl)
            mi = np.empty(t, 'i'); me.loop_triangles.foreach_get('material_index', mi)
            uv = np.zeros(len(me.loops) * 2, 'f')
            if me.uv_layers: me.uv_layers.active.data.foreach_get('uv', uv)
            kindof = [(DEAD if m and 'dead' in m.name else TWIG if m and 'twig' in m.name else BARK) for m in me.materials] or [BARK]
            vs.append(co); fs.append(tv.reshape(-1, 3) + base); us.append(uv.reshape(-1, 2)[tl].reshape(-1, 3, 2)); ks.append(np.array(kindof)[np.minimum(mi, len(kindof) - 1)]); base += n
        from mathutils import Matrix
        for inst in deps.object_instances:
            ob = inst.object
            if (inst.is_instance and inst.parent and inst.parent.original == o) or (not inst.is_instance and ob.original == o):
                me = ob.to_mesh()
                if me: take(me, inst.matrix_world if inst.is_instance else Matrix.Translation(ob.matrix_world.translation) @ ob.matrix_world.to_3x3().to_4x4()); ob.to_mesh_clear()
        v = np.concatenate(vs); f = np.concatenate(fs); u = np.concatenate(us); k = np.concatenate(ks)
        v = np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
        cx = o.matrix_world.translation; v -= [cx.x, cx.z, -cx.y]
        res[lod] = (v.astype('f4'), f, u.astype('f4'), k)
        print(kind, lod, len(v), len(f), v.min(0), v.max(0), np.bincount(k))
    return res

# ---------- 冬季山毛櫸 ----------
def beech(seed, h=12.2):
    """遞迴分枝。回傳線段 (a,b,ra,rb,level)。"""
    rng = random.Random(seed); g = rng.gauss; segs = []
    def unit(v): return v / (np.linalg.norm(v) + 1e-9)
    def grow(p, d, L, r, lvl):
        n = max(2, int(L / [.55, .34, .24, .17, .12, .09][lvl])); step = L / n; pts = [p]; r0 = r
        for i in range(n):
            wob = [.05, .13, .19, .24, .28, .3][lvl]
            d = unit(d + np.array([g(0, wob), g(.02 if lvl else .05, wob * .7), g(0, wob)]) + np.array([0, .035 if lvl < 3 else .015, 0]))
            q = pts[-1] + d * step; r1 = r0 * (1 - (i + 1) / n * .78) + .0025
            segs.append((pts[-1], q, r, r1, lvl)); r = r1; pts.append(q)
            if lvl >= 5: continue
            f = (i + 1) / n
            start = [.26, .2, .14, .1, .08][lvl]
            if f < start: continue
            cnt = [1.9, 1.35, 1.3, 1.25, 1.1][lvl]; m = int(cnt) + (rng.random() < cnt % 1)
            for j in range(m):
                a = rng.random() * math.tau
                side = unit(np.cross(d, [math.cos(a), .13, math.sin(a)]))
                ang = [.95, .82, .8, .85, .9][lvl] * rng.uniform(.75, 1.15)
                if lvl == 0: ang *= 1.0 - .48 * f
                nd = unit(d * math.cos(ang) + side * math.sin(ang))
                if lvl == 0: length = h * (.50 * (1 - f) ** .62 + .07) * rng.uniform(.72, 1.15)
                else: length = L * [0, .5, .48, .46, .42][lvl] * (1 - f * .55) * rng.uniform(.6, 1.2)
                if length < .1: continue
                grow(q, nd, length, max(.0032, r * [.46, .6, .6, .62, .65][lvl]), lvl + 1)
    grow(np.array([0., -.35, 0.]), unit(np.array([g(0, .05), 1, g(0, .05)])), h * .97, .135, 0)
    return segs

def tubes(segs, sides, minr=0.):
    a = np.array([s[0] for s in segs]); b = np.array([s[1] for s in segs]); ra = np.array([s[2] for s in segs]); rb = np.array([s[3] for s in segs])
    lv = np.array([s[4] for s in segs]); V, F, U = [], [], []; base = 0
    for l in range(6):
        m = lv == l; n = sides[l]
        if not m.any() or not n: continue
        A, B, RA, RB = a[m], b[m], np.maximum(ra[m], minr), np.maximum(rb[m], minr); d = B - A; L = np.linalg.norm(d, axis=1); d /= L[:, None] + 1e-9
        B = B + d * (RB[:, None] * .5)
        t = np.where(np.abs(d[:, 1:2]) > .9, [[1., 0, 0]], [[0., 1, 0]]); u = np.cross(d, t); u /= np.linalg.norm(u, axis=1)[:, None]; w = np.cross(d, u)
        ang = np.arange(n) / n * math.tau
        ring = u[:, None] * np.cos(ang)[None, :, None] + w[:, None] * np.sin(ang)[None, :, None]
        v = np.concatenate([A[:, None] + ring * RA[:, None, None], B[:, None] + ring * RB[:, None, None]], 1).reshape(-1, 3)
        i = np.arange(n); j = (i + 1) % n
        q = np.concatenate([np.stack([i, i + n, j], 1), np.stack([j, i + n, j + n], 1)])
        f = (np.arange(m.sum())[:, None, None] * 2 * n + q[None]).reshape(-1, 3) + base
        uu = np.stack([i / n, i * 0.], 1); vv = np.stack([i / n, i * 0 + 1.], 1); uvv = np.concatenate([uu, vv])
        U.append(np.tile(uvv[q], (m.sum(), 1, 1)) * np.repeat(np.stack([np.ones(m.sum()), L * 1.2], 1), len(q), 0)[:, None])
        V.append(v); F.append(f); base += len(v)
    return np.concatenate(V).astype('f4'), np.concatenate(F).astype('i4'), np.concatenate(U).astype('f4')

def build(kind):
    from scipy.spatial import cKDTree
    if kind.startswith('fir'):
        d = compose(kind); v, f, u, k = d['hi']; lv, lf, lu, lk = d['lo']
        if kind == 'fir_tall':   # 樹幹面數過多，簡化（不需要貼圖座標）
            m = lk == TWIG; ids, inv = np.unique(lf[~m], return_inverse=True); tv, tf = thin(lv[ids], inv.reshape(-1, 3), 9000)
            lv = np.concatenate([lv, tv]); nf = tf + len(lv) - len(tv); lu = np.concatenate([lu[m], np.zeros((len(nf), 3, 2), 'f4')]); lk = np.concatenate([lk[m], np.full(len(nf), BARK)]); lf = np.concatenate([lf[m], nf])
        pts, nr = tri_points(v, f, 900000); al = np.ones(len(pts), bool)
    else:
        segs = beech({'beech_a': 12, 'beech_b': 41, 'beech_c': 77}[kind])
        top = max(s[1][1] for s in segs); q = TOP / top; w = max(max(abs(s[1][0]), abs(s[1][2])) for s in segs) * q; qx = q * min(1, 4.6 / w)
        S = np.array([qx, q, qx]); segs = [(a * S, b * S, ra, rb, l) for a, b, ra, rb, l in segs]
        print(kind, len(segs), 'segments', np.bincount([s[4] for s in segs]))
        v, f, u = tubes(segs, [14, 9, 7, 5, 4, 3], .0045); k = np.full(len(f), BARK)
        lv, lf, lu = tubes([s for s in segs if s[4] < 3], [10, 6, 4, 0, 0, 0], .007)
        # 近景細枝用扁帶（2 三角）與單片（1 三角），控制面數
        A, B, R, Q = (np.array([s[i] for s in segs if s[4] in (3, 4)]) for i in (0, 1, 2, 4)); d = B - A; w = np.cross(d, np.random.default_rng(1).standard_normal(d.shape)); w *= (np.maximum(R, .006) / (np.linalg.norm(w, axis=1) + 1e-9))[:, None]
        n = len(A); i = np.arange(n) + len(lv); m = Q == 3; lv = np.concatenate([lv, A - w, A + w, B + w * .7, B - w * .7]).astype('f4')
        nf = np.concatenate([np.stack([i, i + n, i + 2 * n], 1), np.stack([i, i + 2 * n, i + 3 * n], 1)[m]]).astype('i4'); lf = np.concatenate([lf, nf]); lu = np.zeros((len(lf), 3, 2), 'f4'); lk = np.full(len(lf), BARK)
        pts, nr = tri_points(v, f, 2200000)
    fir = kind.startswith('fir')
    if fir: pts, nr = tri_points(v, f, 1500000)
    ex = exposure(pts, pts, cell=.05 if fir else .035, depth=.10 if fir else .03)
    # 雪量用低頻雜訊打散，避免整棵一樣白
    nz = np.sin(pts[:, 0] * 2.1 + 1.3 * np.sin(pts[:, 2] * 1.7)) * np.sin(pts[:, 1] * 2.6 + pts[:, 2] * 1.9) * .5 + .5
    amount = np.clip((ex - (.15 if fir else .22)) * (2.0 if fir else 2.6), 0, 1) * (.55 + .6 * nz)
    keep = amount > .12
    if not fir: keep &= nr[:, 1] > .1
    keep &= pts[:, 1] > .9
    p, wgt = pts[keep], np.clip(amount[keep], 0, 1)
    print(kind, 'snow points', len(p), 'of', len(pts))
    if fir:
        sv, sf = snow_mesh(p, wgt, .03, .062, .085, .5); nsv, nsf = snow_mesh(p, wgt, .05, .07, .09, .5, 0)
    else:
        sv, sf = snow_mesh(p, wgt, .016, .021, .03, .42, .003); nsv, nsf = snow_mesh(p, wgt, .03, .026, .04, .42, 0)
    full = len(nsf); nsv, nsf = thin(nsv, nsf, 15000 if fir else 11000)
    print(kind, 'snow mesh', len(sf), 'near', full, '->', len(nsf), 'tree near', len(lf))
    np.savez(OUT / f'{kind}.npz', v=v, f=f, u=u, k=k, lv=lv, lf=lf, lu=lu, lk=lk, sv=sv, sf=sf, nsv=nsv, nsf=nsf)

# ---------- 算圖 ----------
def render(kind, views=range(VIEWS), size=(CW, CH), samples=40):
    import bpy
    from mathutils import Vector
    d = np.load(OUT / f'{kind}.npz'); bpy.ops.wm.read_factory_settings(use_empty=True); sc = bpy.context.scene
    fir = kind.startswith('fir')
    tex = W / ('dl/tree/fir/textures' if kind == 'fir_tall' else 'dl/tree/sap/textures'); pre = 'fir_tree_01_' if kind == 'fir_tall' else 'fir_sapling_medium_'
    def find(*w):
        for q in sorted(tex.glob('*')):
            if all(x in q.name for x in w): return q
    def mat(name, color=None, img=None, alpha=None, mul=1.):
        m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']; b.inputs['Roughness'].default_value = .9
        if 'Specular IOR Level' in b.inputs: b.inputs['Specular IOR Level'].default_value = 0
        if img:
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(img)); nt.links.new(t.outputs[0], b.inputs['Base Color'])
        else: b.inputs['Base Color'].default_value = (*color, 1)
        if alpha:
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = bpy.data.images.load(str(alpha)); t.image.colorspace_settings.name = 'Non-Color'; nt.links.new(t.outputs[0], b.inputs['Alpha'])
        return m
    snow = mat('snow', (.90, .93, .97))
    if fir:
        bark = mat('bark', img=find('trunk_a_diff') if kind == 'fir_tall' else find('branches_diff'))
        if kind == 'fir_tall': bark = mat('bark', img=find('bark_diff'))
        twig = mat('twig', img=find('twig', 'diff'), alpha=find('twig', 'alpha'))
        mats = [bark, twig, snow, bark]
    else:
        c = {'beech_a': (.135, .115, .098), 'beech_b': (.17, .152, .135), 'beech_c': (.095, .078, .064)}[kind]
        b = mat('bark', c); mats = [b, b, snow, b]
    def add(name, v, f, u=None, k=None, smooth=True):
        me = bpy.data.meshes.new(name); me.from_pydata(np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1), [], f)
        for m in mats: me.materials.append(m)
        if u is not None: me.uv_layers.new(name='uv').data.foreach_set('uv', u.reshape(-1))
        me.polygons.foreach_set('material_index', (k if k is not None else np.full(len(f), SNOW)).astype('i')); me.polygons.foreach_set('use_smooth', np.full(len(f), smooth)); me.update()
        o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
    objs = [add('tree', d['v'], d['f'], d['u'], d['k']), add('snow', d['sv'], d['sf'])]
    sc.render.engine = 'CYCLES'; pr = bpy.context.preferences.addons['cycles'].preferences
    try:
        pr.compute_device_type = 'METAL'; pr.get_devices()
        for x in pr.devices: x.use = x.type == 'METAL'
        sc.cycles.device = 'GPU'
    except Exception as e: print('CPU', e)
    sc.cycles.samples = samples; sc.cycles.use_denoising = False; sc.cycles.max_bounces = 0; sc.cycles.transparent_max_bounces = 24; sc.cycles.use_adaptive_sampling = False
    sc.render.film_transparent = True; sc.render.resolution_x, sc.render.resolution_y = size; sc.render.resolution_percentage = 100
    sc.world = bpy.data.worlds.new('w'); sc.world.light_settings.distance = 1.1
    vl = sc.view_layers[0]; vl.use_pass_normal = True; vl.use_pass_diffuse_color = True; vl.use_pass_ambient_occlusion = True
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.type = 'ORTHO'; cam.data.ortho_scale = 13.0; cam.data.clip_end = 100
    st = sc.render.image_settings
    if hasattr(st, 'media_type'): st.media_type = 'MULTI_LAYER_IMAGE'
    st.file_format = 'OPEN_EXR_MULTILAYER'; st.color_depth = '16'
    for i in views:
        # 視角 i：相機站在方位 a（遊戲座標 x=sin a, z=cos a）看向樹
        a = i / VIEWS * math.tau; p = Vector((math.sin(a) * 40, -math.cos(a) * 40, 6.23)); cam.location = p
        cam.rotation_euler = (Vector((0, 0, 6.23)) - p).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = str(OUT / f'{kind}_{i}.exr'); bpy.ops.render.render(write_still=True)

def read_view(kind, i):
    import OpenEXR
    g = {}
    for part in OpenEXR.File(str(OUT / f'{kind}_{i}.exr')).parts:
        for n, c in part.channels.items(): g[n if '.' in n else part.name() + '.' + n] = c.pixels
    low = {n.lower().replace(' ', ''): px for n, px in g.items()}
    def pick(words, comps):
        for n, px in low.items():
            if any(w in n for w in words) and px.ndim == 3: return px.astype('f4')
        return np.stack([next(px for n, px in low.items() if any(w in n for w in words) and n.endswith('.' + c.lower())) for c in comps], -1).astype('f4')
    com = pick(['combined'], 'RGBA'); col = pick(['diffusecolor', 'diffcol'], 'RGB'); nor = pick(['normal'], 'XYZ'); ao = pick(['ambientocclusion', '.ao'], 'RGB')
    al = np.clip(com[..., 3], 0, 1); k = np.maximum(al, 1e-3)[..., None]; col = col[..., :3] / k; nor = nor[..., :3] / k; ao = ao[..., 0] / k[..., 0]
    a = i / VIEWS * math.tau; nx, ny, nz = nor[..., 0], nor[..., 2], -nor[..., 1]      # → 遊戲座標
    right = nx * math.cos(a) - nz * math.sin(a); front = nx * math.sin(a) + nz * math.cos(a)
    return col, al, right, ny, front, ao

# ---------- 打包 ----------
ROWS = KINDS
def dilate(rgb, al, steps=7):
    """把邊緣顏色往透明處擴散，縮圖時才不會出現黑邊。"""
    from scipy.ndimage import uniform_filter
    out = rgb.copy(); known = (al > .5).astype('f4'); acc = out * known[..., None]
    for r in [3, 5, 9, 17, 33, 65][:steps]:
        w = uniform_filter(known, r); c = np.stack([uniform_filter(acc[..., i], r) for i in range(3)], -1)
        new = (known < .5) & (w > 1e-4); acc[new] = c[new] / w[new][:, None]; known[new] = 1
    acc[known < .5] = rgb[al > .5].mean(0) if (al > .5).any() else .5
    return np.where((al > .5)[..., None], out, acc)
def cell(job):
    r, i = job; kind = ROWS[r]; col, al, rx, up, fr, ao = read_view(kind, i); fir = kind.startswith('fir')
    lum = col @ np.array([.3, .6, .1]); snow = np.clip((lum - .38) / .3, 0, 1)[..., None]
    if fir:
        green = np.clip(col * np.array([.62, 1.0, .80]) * 1.02, 0, 1) if kind != 'fir_tall' else np.clip(lum[..., None] * np.array([.24, .40, .27]) + col * np.array([.16, .22, .14]), 0, 1); col = green * (1 - snow) + col * snow
    N = np.stack([rx, up, fr], -1); N /= np.linalg.norm(N, axis=-1, keepdims=True) + 1e-6
    y, x = np.mgrid[0:CH, 0:CW]; X = (x + .5) / CW * 9.75 - 4.875; Y = 12.73 - (y + .5) / CH * 13
    # 針葉法線太亂，混一點整體樹冠的圓錐法線，遠看才有明暗面
    rad = max(.6, np.abs(X[al > .5]).max() * .98); taper = np.clip(1.02 - Y / 12.6, .06, 1) if fir else 1.
    q = np.clip(X / (rad * taper), -.97, .97); crown = np.stack([q, np.full_like(q, .34), np.sqrt(1 - q * q)], -1); crown /= np.linalg.norm(crown, axis=-1, keepdims=True)
    N = N * (1 - (.5 if fir else .25)) + crown * (.5 if fir else .25); N /= np.linalg.norm(N, axis=-1, keepdims=True) + 1e-6
    # 樹冠內側更暗
    if fir: ao = ao * (.72 + .28 * np.clip(np.abs(q) * .9 + .28 + snow[..., 0] * .4, 0, 1))
    srgb = np.where(col <= .0031308, col * 12.92, 1.055 * np.clip(col, 1e-6, 1) ** (1 / 2.4) - .055)
    a = np.clip((al - .04) / .92, 0, 1)
    c = dilate(srgb, al); n = dilate(np.stack([N[..., 0] * .5 + .5, N[..., 1] * .5 + .5, np.clip(ao, 0, 1)], -1), al)
    u8 = lambda z: (np.clip(z, 0, 1) * 255 + .5).astype('u1')
    return r, i, np.dstack([u8(c), u8(a)]), u8(n)
def pack():
    from PIL import Image; from multiprocessing import Pool; Image.MAX_IMAGE_PIXELS = None
    A = np.zeros((len(ROWS) * CH, VIEWS * CW, 4), 'u1'); B = np.zeros((len(ROWS) * CH, VIEWS * CW, 3), 'u1')
    with Pool(5) as pool:
        for r, i, a, b in pool.imap_unordered(cell, [(r, i) for r in range(len(ROWS)) for i in range(VIEWS)]):
            A[r * CH:(r + 1) * CH, i * CW:(i + 1) * CW] = a; B[r * CH:(r + 1) * CH, i * CW:(i + 1) * CW] = b
    Image.fromarray(A).save(W / 'out/tree-color.png', compress_level=1); Image.fromarray(B).resize((VIEWS * CW // 2, len(ROWS) * CH // 2), Image.BOX).save(W / 'out/tree-normal.png', compress_level=1)
    s = Image.new('RGB', (VIEWS * 192, len(ROWS) * 256), (140, 170, 215)); t = Image.fromarray(A).resize(s.size, Image.LANCZOS); s.paste(t, (0, 0), t); s.save(W / 'out/tree-atlas-preview.jpg', quality=90)
def near():
    """近景網格：每種一段，頂點 24 bytes（位置 f32×3、法線 i8×3＋類別 u8、uv u16×2、顏色 u8×4），索引 u32。"""
    import json, struct
    body = bytearray(); meta = {}
    for kind in KINDS:
        d = np.load(OUT / f'{kind}.npz'); fir = kind.startswith('fir'); V, N, K, U, C = [], [], [], [], []
        def emit(v, f, u, k, smooth):
            p = v[f]; n = np.cross(p[:, 1] - p[:, 0], p[:, 2] - p[:, 0]); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-9
            if smooth:
                vn = np.zeros_like(v); [np.add.at(vn, f[:, i], n) for i in range(3)]; vn /= np.linalg.norm(vn, axis=1, keepdims=True) + 1e-9; nn = vn[f]
            else: nn = np.repeat(n[:, None], 3, 1)
            V.append(p.reshape(-1, 3)); N.append(nn.reshape(-1, 3)); K.append(np.repeat(k, 3)); U.append(u.reshape(-1, 2))
        v, f, u, k = d['lv'], d['lf'], d['lu'], d['lk'].copy(); k[k == DEAD] = BARK
        tw = k == TWIG
        if tw.any():
            emit(v, f[tw], u[tw], k[tw], False)
            # 枝葉片的光照法線：朝外的樹冠方向，正反面都不會黑掉
            p = V[-1]; c = np.stack([p[:, 0], np.full(len(p), .9), p[:, 2]], 1); c /= np.linalg.norm(c, axis=1, keepdims=True); N[-1] = c
        emit(v, f[~tw], np.zeros((int((~tw).sum()), 3, 2), 'f4'), k[~tw], True)
        emit(d['nsv'], d['nsf'], np.zeros((len(d['nsf']), 3, 2), 'f4'), np.full(len(d['nsf']), SNOW), True)
        V, N, K, U = map(np.concatenate, (V, N, K, U)); row = np.zeros((len(V), 24), 'u1')
        U = np.stack([U[:, 0], U[:, 1]], 1); assert U.min() > -.02 and U.max() < 1.02, (kind, U.min(), U.max())
        bark = {'beech_a': (.40, .37, .345), 'beech_b': (.445, .425, .40), 'beech_c': (.34, .31, .285)}.get(kind, (.30, .25, .21))
        # 近樹內側遮蔽寫進頂點色
        r = np.hypot(V[:, 0], V[:, 2]); shade = np.clip(.42 + r / (np.percentile(r, 97) + .01) * .62, .4, 1) if fir else np.ones(len(V))
        shade = np.where(K == SNOW, np.clip(shade + .3, 0, 1), shade)
        row[:, :12] = V.astype('<f4').view('u1').reshape(-1, 12); row[:, 12:15] = np.round(N * 127).astype('i1').view('u1'); row[:, 15] = K
        row[:, 16:20] = np.round(np.clip(U, 0, 1) * 65535).astype('<u2').view('u1').reshape(-1, 4)
        row[:, 20:23] = np.round(np.clip(bark, 0, 1) * np.ones((len(V), 3)) * 255); row[:, 23] = np.round(shade * 255)
        un, inv = np.unique(row.view('V24').ravel(), return_inverse=True)
        meta[kind] = [len(body), len(un), len(inv)]; body += un.tobytes() + inv.astype('<u4').tobytes(); print(kind, 'near', len(inv) // 3, 'tris', len(un), 'verts')
    h = json.dumps(meta).encode(); h += b' ' * (-len(h) % 4); (W / 'out/tree-near.bin').write_bytes(struct.pack('<I', len(h)) + h + body)

if __name__ == '__main__':
    cmd = sys.argv[1]
    if cmd == 'build': build(sys.argv[2])
    if cmd == 'render':
        v = [int(x) for x in sys.argv[3].split(',')] if len(sys.argv) > 3 else range(VIEWS); render(sys.argv[2], v)
    if cmd == 'pack': pack()
    if cmd == 'near': near()
