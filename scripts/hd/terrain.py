#!/usr/bin/env python3
"""Bake terrain shading maps (normal.x, normal.z, AO or vegetation) from GSI tiles.

  terrain.py            download (cached) and bake ground-far/mid/core.png
  terrain.py --check    validate the outputs and write previews
  --work DIR            data folder (default: ../../../naeba-hd)

Coordinates: metres, x east, z south, origin 36.79N 138.78E. Image row 0 = north, column 0 = west,
pixel values are sampled at pixel centres.

B channel: core = sky-visibility AO; mid/far = vegetation from the z13 seamlessphoto (satellite mosaic),
not z14/z15, whose survey patchwork leaves visible blocks.
Downloads are cached in <work>/dl/gsi, outputs go to <work>/out.
"""
import argparse, io, json, sys, time, urllib.error, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np
import scipy.ndimage as ndi
from PIL import Image

Image.MAX_IMAGE_PIXELS = None
F = np.float32
CORE = dict(x0=-2400, z0=-1680, x1=1200, z1=960, w=7200, h=5280)
MID = dict(x0=-6240, z0=-8160, x1=6240, z1=5280, w=4096, h=4096)
FAR = dict(x0=-19200, z0=-19200, x1=19200, z1=19200, w=4096, h=4096)
URL = 'https://cyberjapandata.gsi.go.jp/xyz/{layer}/{z}/{x}/{y}.{ext}'
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
STATS = {}


def log(*a):
    print(time.strftime('%H:%M:%S'), *a, flush=True)


def smoothstep(a, lo, hi):
    v = np.clip((a - lo) / (hi - lo), 0, 1)
    return v * v * (3 - 2 * v)


# ---------------------------------------------------------------- tiles

def tile_uv(x, z, zoom):
    """Global pixel coordinates; same formula as sample_dem in prepare-reference.py."""
    u = (1 + (138.78 + x / 89250) / 180) * 2 ** (zoom - 1) * 256 - .5
    v = (1 - np.arcsinh(np.tan(np.radians(36.79 - z / 111100))) / np.pi) * 2 ** (zoom - 1) * 256 - .5
    return u, v


def fetch(work, layer, z, x, y, ext):
    path = work / 'dl' / 'gsi' / layer / str(z) / f'{x}_{y}.{ext}'
    missing = path.with_suffix('.404')
    if path.exists():
        return path
    if missing.exists():
        return None
    path.parent.mkdir(parents=True, exist_ok=True)
    url = URL.format(layer=layer, z=z, x=x, y=y, ext=ext)
    for attempt in range(3):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA}), timeout=30) as r:
                data = r.read()
            Image.open(io.BytesIO(data)).verify()
            tmp = path.with_suffix('.part')
            tmp.write_bytes(data)
            tmp.replace(path)
            return path
        except urllib.error.HTTPError as e:
            if e.code == 404:
                missing.touch()
                return None
            err = e
        except Exception as e:
            err = e
        time.sleep(1.5 * (attempt + 1))
    raise RuntimeError(f'download failed: {url}: {err}')


def decode_dem(path):
    a = np.asarray(Image.open(path).convert('RGB'), dtype=np.int64)
    v = a[..., 0] * 65536 + a[..., 1] * 256 + a[..., 2]
    h = np.where(v < 2 ** 23, v, v - 2 ** 24).astype(F) * F(.01)
    h[v == 2 ** 23] = np.nan
    return h


class Mosaic:
    def __init__(self, work, layer, zoom, box, photo=False, tag=''):
        x0, z0, x1, z1 = box
        u, v = tile_uv(np.array([x0, x1]), np.array([z0, z1]), zoom)
        self.zoom = zoom
        self.i0, self.j0 = int((u[0] - 2) // 256), int((v[0] - 2) // 256)
        i1, j1 = int((u[1] + 2) // 256), int((v[1] + 2) // 256)
        ext = 'jpg' if photo else 'png'
        keys = [(i, j) for j in range(self.j0, j1 + 1) for i in range(self.i0, i1 + 1)]
        with ThreadPoolExecutor(8) as pool:
            paths = list(pool.map(lambda k: fetch(work, layer, zoom, k[0], k[1], ext), keys))
        shape = ((j1 - self.j0 + 1) * 256, (i1 - self.i0 + 1) * 256)
        self.a = np.zeros(shape + (3,), np.uint8) if photo else np.full(shape, np.nan, F)
        got = 0
        for (i, j), p in zip(keys, paths):
            sl = np.s_[(j - self.j0) * 256:(j - self.j0 + 1) * 256, (i - self.i0) * 256:(i - self.i0 + 1) * 256]
            if p is not None:
                self.a[sl] = np.asarray(Image.open(p).convert('RGB')) if photo else decode_dem(p)
                got += 1
            elif photo:  # fall back to the parent tile
                q = fetch(work, layer, zoom - 1, i // 2, j // 2, ext)
                if q is not None:
                    part = Image.open(q).convert('RGB').crop(((i % 2) * 128, (j % 2) * 128, (i % 2) * 128 + 128, (j % 2) * 128 + 128))
                    self.a[sl] = np.asarray(part.resize((256, 256), Image.BICUBIC))
        if layer in ('dem1a_png', 'dem5a_png'):
            self.a = destripe(self.a)
        STATS[f'{tag} {layer} z{zoom}'] = (got, len(keys))
        log(f'{layer} z{zoom}: {got}/{len(keys)} tiles')

    def sample(self, xs, zs, order=1):
        """Sample on the separable grid zs x xs (tile projection is separable)."""
        u, _ = tile_uv(xs, 0, self.zoom)
        _, v = tile_uv(0, zs, self.zoom)
        u = (u - self.i0 * 256).astype(F)
        v = (v - self.j0 * 256).astype(F)
        if self.a.ndim == 2:
            return sample_grid(self.a, v, u, order)
        return np.stack([sample_grid(self.a[..., k].astype(F), v, u, order) for k in range(3)], -1)


def sample_grid(a, v, u, order=1, block=512):
    out = np.empty((len(v), len(u)), F)
    for s in range(0, len(v), block):
        vv, uu = np.meshgrid(v[s:s + block], u, indexing='ij')
        ndi.map_coordinates(a, (vv, uu), output=out[s:s + block], order=order, mode='nearest', prefilter=False)
    return out


def fill_nearest(a):
    bad = ~np.isfinite(a)
    if not bad.any():
        return a
    idx = ndi.distance_transform_edt(bad, return_distances=False, return_indices=True)
    return a[tuple(idx)]


def destripe(a):
    """GSI lidar tiles carry row-wise offsets (horizontal stripes); remove the part that is coherent along rows."""
    bad = ~np.isfinite(a)
    f = fill_nearest(a)
    detail = np.clip(f - ndi.gaussian_filter1d(f, 2, axis=0), -.3, .3)
    f = f - ndi.gaussian_filter1d(detail, 7, axis=1)
    f[bad] = np.nan
    return f.astype(F)


def merge(fine, base, feather):
    """Fill holes in fine with base, carrying the local height offset across so no step appears."""
    ok = np.isfinite(fine)
    if ok.all():
        return fine
    if not ok.any():
        return base
    diff = np.where(ok, fine - base, 0).astype(F)
    num = ndi.gaussian_filter(diff[::4, ::4], feather / 4)
    den = ndi.gaussian_filter(ok[::4, ::4].astype(F), feather / 4)
    off = np.where(den > 1e-4, num / np.maximum(den, 1e-4), 0).astype(F)
    off *= smoothstep(den, 0, .15)
    off = ndi.zoom(off, (fine.shape[0] / off.shape[0], fine.shape[1] / off.shape[1]), order=1)
    filled = base + off
    w = smoothstep(ndi.distance_transform_edt(ok).astype(F), 0, feather)
    return np.where(ok, filled + (np.nan_to_num(fine) - filled) * w, filled).astype(F)


# ---------------------------------------------------------------- game data

def game_grid(work, i):
    x0, z0, d, n, m = json.loads((work / 'assets/world.json').read_text())['grids'][i]
    a = np.frombuffer((work / 'assets' / f"{['high', 'mid', 'far'][i]}.bin").read_bytes(), '<i2').reshape(m + 1, n + 1).astype(np.int64)
    a[:, 0] &= 65535
    return x0, z0, d, (np.cumsum(a, axis=1) * .05).astype(F)


def axes(g, step=None, margin=0):
    dx = step or (g['x1'] - g['x0']) / g['w']
    dz = step or (g['z1'] - g['z0']) / g['h']
    nx = round((g['x1'] - g['x0']) / dx)
    nz = round((g['z1'] - g['z0']) / dz)
    xs = g['x0'] + (np.arange(-margin, nx + margin) + .5) * dx
    zs = g['z0'] + (np.arange(-margin, nz + margin) + .5) * dz
    return xs, zs, dx, dz


def gradient(h, dx, dz):
    gz, gx = np.gradient(h, dz, dx)
    return gx.astype(F), gz.astype(F)


def sample_level(level, key, xs, zs):
    g = level['g']
    a = level[key]
    u = ((xs - g['x0']) / (g['x1'] - g['x0']) * g['w'] - .5).astype(F)
    v = ((zs - g['z0']) / (g['z1'] - g['z0']) * g['h'] - .5).astype(F)
    return sample_grid(a, v, u, 1)


def blend_edges(g, xs, zs, gx, gz, b, coarse, band):
    """Fade towards the next coarser map near the border so strength matches across the seam."""
    ex = np.minimum(xs - g['x0'], g['x1'] - xs)
    ez = np.minimum(zs - g['z0'], g['z1'] - zs)
    w = smoothstep(np.minimum(ex[None, :], ez[:, None]).astype(F), 0, band).astype(F)
    for arr, key in ((gx, 'gx'), (gz, 'gz')) + (((b, 'b'),) if b is not None else ()):
        c = sample_level(coarse, key, xs, zs)
        arr -= c
        arr *= w
        arr += c


def save(work, name, gx, gz, b):
    n = np.sqrt(gx * gx + 1 + gz * gz)
    rgb = np.empty(gx.shape + (3,), np.uint8)
    rgb[..., 0] = np.clip((-gx / n * .5 + .5) * 255 + .5, 0, 255)
    rgb[..., 1] = np.clip((-gz / n * .5 + .5) * 255 + .5, 0, 255)
    rgb[..., 2] = np.clip(b + .5, 0, 255)
    path = work / 'out' / f'ground-{name}.png'
    Image.fromarray(rgb).save(path, compress_level=6)
    log('wrote', path)


# ---------------------------------------------------------------- erosion noise

_RNG = np.random.default_rng(20261222)
_PERM = np.concatenate([_RNG.permutation(1024)] * 2).astype(np.int32)
_ANG = _RNG.random(1024) * 2 * np.pi
_GRADX, _GRADY = np.cos(_ANG).astype(F), np.sin(_ANG).astype(F)


def perlin(x, y):
    xi, yi = np.floor(x), np.floor(y)
    fx, fy = (x - xi).astype(F), (y - yi).astype(F)
    xi = xi.astype(np.int32) & 1023
    yi = yi.astype(np.int32) & 1023

    def dot(ox, oy):
        k = _PERM[_PERM[(xi + ox) & 1023] + ((yi + oy) & 1023)]
        return _GRADX[k] * (fx - ox) + _GRADY[k] * (fy - oy)

    sx = fx * fx * fx * (fx * (fx * 6 - 15) + 10)
    sy = fy * fy * fy * (fy * (fy * 6 - 15) + 10)
    a, b, c, d = dot(0, 0), dot(1, 0), dot(0, 1), dot(1, 1)
    return (a + (b - a) * sx) + ((c + (d - c) * sx) - (a + (b - a) * sx)) * sy


def erosion(xs, zs, aspect, strength, pixel, octaves=(40, 23, 13, 8), norient=8):
    """Ridged noise stretched along the fall line. Returns a height offset in metres.

    Wavelengths under ~2.4 pixels are faded out, so mid and far share the same world-space field.
    """
    out = np.zeros(strength.shape, F)
    for s in range(0, len(zs), 256):
        xx, zz = np.meshgrid(xs.astype(F), zs[s:s + 256].astype(F))
        st = strength[s:s + 256]
        # domain warp breaks up any regularity
        wx = xx + 17 * perlin(xx / 71, zz / 71) + 6 * perlin(xx / 23 + 9, zz / 23)
        wz = zz + 17 * perlin(xx / 71 + 37, zz / 71) + 6 * perlin(xx / 23, zz / 23 + 5)
        pos = (aspect[s:s + 256] % np.pi) / np.pi * norient
        base = np.floor(pos).astype(np.int32)
        frac = pos - base
        patch = np.clip(.75 + .9 * perlin(xx / 190 + 3, zz / 190 + 8), .15, 1.4)
        acc = np.zeros_like(xx)
        norm = np.zeros_like(xx)
        for k in range(norient):
            w = np.where(base % norient == k, 1 - frac, 0) + np.where((base + 1) % norient == k, frac, 0)
            m = (w > 0) & (st > 0)
            if not m.any():
                continue
            th = (k + .5 * 0) * np.pi / norient
            c, sn = np.cos(th), np.sin(th)
            along = wx[m] * c + wz[m] * sn
            across = -wx[m] * sn + wz[m] * c
            val = np.zeros(along.shape, F)
            prev = 1
            for o, wl in enumerate(octaves):
                fade = float(np.clip(wl / pixel - 2.2, 0, 1))
                if fade <= 0:
                    continue
                n = perlin(along / (wl * 3.2) + 11.3 * o + 5.7 * k, across / wl + 3.1 * o)
                ridge = np.clip(1 - np.abs(n) * 2.1, 0, 1) ** 2
                val += F(fade * wl * .085) * (ridge - F(.38)) * (.55 + .45 * prev)
                prev = ridge
            acc[m] += val * w[m]
            norm[m] += (w[m] ** 2)
        out[s:s + 256] = acc / np.sqrt(np.maximum(norm, 1e-6)) * st * patch
    return out


def erosion_for(h, xs, zs, dx, dz, gain=1.0):
    broad = ndi.gaussian_filter(h, (45 / dz, 45 / dx))
    gx, gz = gradient(broad, dx, dz)
    local = np.hypot(*gradient(ndi.gaussian_filter(h, (12 / dz, 12 / dx)), dx, dz))
    strength = (smoothstep(local, .38, 1.05) * gain).astype(F)
    return erosion(xs, zs, np.arctan2(gz, gx), strength, max(dx, dz))


# ---------------------------------------------------------------- vegetation
# The z14/z15 seamlessphoto is a patchwork of surveys from different seasons whose borders cannot
# be removed reliably. z13 of the same layer is a single satellite mosaic, so forest type is
# classified once from it and both mid and far sample that one result.

SAT_ZOOM = 13


def find_clouds(rgb):
    """Bright blobs that cast a dark shadow in the sun direction (snow and bare rock do not)."""
    lum = rgb @ np.array([.3, .59, .11], F)
    bright = rgb.min(-1) > 140
    dark = lum < np.percentile(lum, 5)
    label, n = ndi.label(bright)
    index = np.arange(1, n + 1)
    size = ndi.sum_labels(bright, label, index)
    core = ndi.binary_opening(bright, iterations=2)
    _, dj, di = max((np.sum(np.roll(core, (j, i), (0, 1)) & dark), j, i)
                    for j in range(-40, 41, 2) for i in range(-40, 41, 2) if abs(i) + abs(j) > 8)
    frac = np.zeros(n)
    hole = np.zeros(bright.shape, bool)
    shifts = [(int(round(dj * k)), int(round(di * k))) for k in (.5, .75, 1, 1.25, 1.6, 2)]
    for j, i in shifts:  # cloud height varies
        frac = np.maximum(frac, ndi.mean(np.roll(dark, (-j, -i), (0, 1)), label, index))
    keep = np.zeros(n + 1, bool)
    keep[1:] = (frac > .18) & (size > 8)
    cloud = keep[label]
    grown = ndi.binary_dilation(cloud, iterations=5)
    hole |= grown
    for j, i in shifts:
        hole |= np.roll(grown, (j, i), (0, 1)) & dark
    return ndi.binary_dilation(hole, iterations=2)


class Forest:
    """Vegetation darkness on the satellite pixel grid: conifer ~230, deciduous ~130, open ~20."""

    def __init__(self, work, xs, zs, gx, gz):
        m = Mosaic(work, 'seamlessphoto', SAT_ZOOM, (xs[0], zs[0], xs[-1], zs[-1]), photo=True, tag='forest')
        self.i0, self.j0 = m.i0, m.j0
        rgb = m.a.astype(F)
        h, w = rgb.shape[:2]
        # world coordinates of the satellite pixels, then terrain normals there
        world = 2.0 ** (SAT_ZOOM - 1) * 256
        lon = ((m.i0 * 256 + np.arange(w) + .5) / world - 1) * 180
        lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - (m.j0 * 256 + np.arange(h) + .5) / world))))
        px, pz = (lon - 138.78) * 89250, (36.79 - lat) * 111100
        u = ((px - xs[0]) / (xs[1] - xs[0])).astype(F)
        v = ((pz - zs[0]) / (zs[1] - zs[0])).astype(F)
        sx, sz = sample_grid(gx, v, u), sample_grid(gz, v, u)
        n = np.sqrt(sx * sx + 1 + sz * sz)
        nx, nz = -sx / n, -sz / n
        slope = np.hypot(sx, sz)
        pixel = float(abs(px[1] - px[0]))

        r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        lum = .3 * r + .59 * g + .11 * b
        green = (2 * g - r - b) / (r + g + b + 6)
        hole = find_clouds(rgb)
        STATS['satellite cloud %'] = round(100 * float(hole.mean()), 2)
        # the south-west corner is an older leaf-off scene; treat it like cloud and borrow forest nearby
        brown, _ = ndi.label(ndi.gaussian_filter(green, 12) < .5 * float(np.median(green)))
        corner = brown[-100:, :100]
        other = np.zeros_like(hole)
        if corner.any():
            other = ndi.binary_dilation(brown == np.bincount(corner[corner > 0]).argmax(), iterations=6)
        STATS['satellite other scene %'] = round(100 * float(other.mean()), 2)
        hole |= other
        water = ndi.binary_opening((slope < .12) & (b > g - 4) & (lum < 110) & ~hole)
        plant = (green > np.percentile(green, 20)) & (lum < np.percentile(lum, 90)) & ~hole

        # one scene, one sun: remove hill shading with a single linear fit
        A = np.stack([np.ones(plant[::4, ::4].sum()), nx[::4, ::4][plant[::4, ::4]], nz[::4, ::4][plant[::4, ::4]]], 1)
        coef = np.linalg.lstsq(A, lum[::4, ::4][plant[::4, ::4]], rcond=None)[0]
        lum = lum - F(coef[1]) * nx - F(coef[2]) * nz

        def local_mean(a, sigma):
            weight = ndi.gaussian_filter(plant.astype(F), sigma)
            return ndi.gaussian_filter(np.where(plant, a, 0).astype(F), sigma) / np.maximum(weight, 1e-3)

        ref = local_mean(lum, 1500 / pixel)  # takes out haze and the older strip in the far south-west
        z = (lum - ref) / max(float(np.std((lum - ref)[plant])), 1.)
        z = ndi.gaussian_filter(z.astype(F), .8)
        gref = local_mean(green, 1500 / pixel)
        conifer = smoothstep(-z, .35, 1.5)
        bare = np.maximum(smoothstep(z, 1.3, 2.8), 1 - smoothstep(green - gref, -.22, -.07))
        out = 132 - 10 * np.clip(z, -1.2, 1.6) + 98 * conifer
        out = (out + (20 - out) * bare).astype(F)
        out[water] = 20
        # fill clouds and their shadows with real stand texture shifted in from 1.5-9 km away
        filled, need = out.copy(), hole.copy()
        for step in (100, 200, 350, 600):
            for dj, di in ((-1, 0), (0, 1), (0, -1), (1, 0), (-1, 1), (1, 1)):
                take = need & ~np.roll(hole, (dj * step, di * step), (0, 1))
                filled[take] = np.roll(out, (dj * step, di * step), (0, 1))[take]
                need &= ~take
        soft = np.maximum(ndi.gaussian_filter(hole.astype(F), 3), hole.astype(F))
        # feathered rim: blend the borrowed texture over the original only near and inside the hole
        ok = (~hole).astype(F)
        rim = ndi.gaussian_filter(out * ok, 5) / np.maximum(ndi.gaussian_filter(ok, 5), 1e-3)
        out = np.where(hole, filled, out + (rim - out) * soft)
        self.value = np.clip(out, 20, 235).astype(F)

    def sample(self, xs, zs, pixel):
        """Sample at world coordinates, breaking up the 15 m satellite pixels with warped edges and crown grain."""
        out = np.empty((len(zs), len(xs)), F)
        for s in range(0, len(zs), 256):
            xx, zz = np.meshgrid(xs.astype(F), zs[s:s + 256].astype(F))
            wx = xx + 16 * perlin(xx / 47, zz / 47) + 7 * perlin(xx / 19 + 4, zz / 19)
            wz = zz + 16 * perlin(xx / 47 + 21, zz / 47) + 7 * perlin(xx / 19, zz / 19 + 7)
            u, v = tile_uv(wx, wz, SAT_ZOOM)
            coords = ((v - self.j0 * 256).astype(F), (u - self.i0 * 256).astype(F))
            val = ndi.map_coordinates(self.value, coords, order=1, mode='nearest', prefilter=False)
            grain = perlin(xx / (2.6 * pixel) + 5, zz / (2.6 * pixel)) + .7 * perlin(xx / 29, zz / 29 + 13)
            out[s:s + 256] = val + 13 * grain * smoothstep(val, 60, 130)
        return np.clip(out, 20, 235)


# ---------------------------------------------------------------- levels

def bake_far(work):
    g = FAR
    xs, zs, dx, dz = axes(g, margin=8)
    box = (xs[0], zs[0], xs[-1], zs[-1])
    h = fill_nearest(Mosaic(work, 'dem_png', 14, box, tag='far').sample(xs, zs, 1))
    h = ndi.gaussian_filter(h, .55)
    h += erosion_for(h, xs, zs, dx, dz, gain=1.0)
    gx, gz = gradient(h, dx, dz)
    forest = Forest(work, xs, zs, gx, gz)
    b = forest.sample(xs, zs, dx)
    c = np.s_[8:-8, 8:-8]
    gx, gz, b = gx[c].copy(), gz[c].copy(), b[c].copy()
    save(work, 'far', gx, gz, b)
    return dict(g=g, gx=gx, gz=gz, b=b, forest=forest)


def bake_mid(work, far):
    g = MID
    xs, zs, dx, dz = axes(g, margin=16)
    box = (xs[0], zs[0], xs[-1], zs[-1])
    ten = fill_nearest(Mosaic(work, 'dem_png', 14, box, tag='mid').sample(xs, zs, 1))
    five = Mosaic(work, 'dem5a_png', 15, box, tag='mid').sample(xs, zs, 1)
    coarse = ~np.isfinite(five)
    STATS['mid DEM5A coverage %'] = round(100 * float((~coarse).mean()), 2)
    h = merge(five, ten, 24)
    h = ndi.gaussian_filter(h, .6)
    # full erosion detail where only 10 m data exists, half elsewhere
    gain = .55 + .45 * ndi.gaussian_filter(coarse.astype(F), 12)
    h += erosion_for(h, xs, zs, dx, dz, gain=gain)
    gx, gz = gradient(h, dx, dz)
    b = far['forest'].sample(xs, zs, (dx + dz) / 2)
    c = np.s_[16:-16, 16:-16]
    gx, gz, b = gx[c].copy(), gz[c].copy(), b[c].copy()
    blend_edges(g, xs[16:-16], zs[16:-16], gx, gz, b, far, 500)
    save(work, 'mid', gx, gz, b)
    return dict(g=g, gx=gx, gz=gz, b=b)


def groom_mask(work, xs, zs):
    """1 inside pistes, hotel apron and car parks; ~12 m soft edge. xs/zs must be 1 m spaced."""
    cover = np.asarray(Image.open(work / 'assets/cover.jpg').convert('RGB'))[..., 0].astype(F) / 255
    h0, w0 = cover.shape
    disk = np.hypot(*np.mgrid[-6:7, -6:7]) <= 6
    white = ndi.binary_opening(ndi.gaussian_filter(cover, 1.5) > .75, disk)  # drops lift lines and thin tracks
    runs = json.loads((work / 'assets/world.json').read_text())['runs']
    centre = np.zeros((h0, w0), bool)
    corridor = np.zeros((h0, w0), bool)
    for run in runs.values():
        p = np.array(run['p'], float)
        line = np.zeros((h0, w0), bool)
        for a, b in zip(p[:-1], p[1:]):
            n = int(np.hypot(*(b - a))) * 2 + 2
            q = a + (b - a) * np.linspace(0, 1, n)[:, None]
            i = np.clip((q[:, 0] - CORE['x0']).astype(int), 0, w0 - 1)
            j = np.clip((q[:, 1] - CORE['z0']).astype(int), 0, h0 - 1)
            line[j, i] = True
        centre |= line
        corridor |= ndi.distance_transform_edt(~line) <= run['width'] * .5
    gx = CORE['x0'] + np.arange(w0) + .5
    gz = CORE['z0'] + np.arange(h0) + .5
    X, Z = gx[None, :], gz[:, None]
    # hotel / base apron, same shape as base_grade() in prepare-reference.py
    front = 394 + (Z + 230) * .173
    base = (1 - smoothstep(np.abs(X - (front + 14)), 35, 66)) * smoothstep(Z, -385, -348) * (1 - smoothstep(Z, -77, -48)) > .5
    label, _ = ndi.label(white)
    keep = np.unique(label[(centre | base) & white])
    solid = corridor | base | np.isin(label, keep[keep > 0])
    sd = ndi.distance_transform_edt(solid) - ndi.distance_transform_edt(~solid)
    mask = smoothstep(ndi.gaussian_filter(sd.astype(F), 2), -6, 6).astype(F)
    u = (xs - CORE['x0'] - .5).astype(F)
    v = (zs - CORE['z0'] - .5).astype(F)
    return sample_grid(mask, v, u, 1)


def occlusion(h, step=1.0, azimuths=16):
    """Sky visibility from horizon angles up to 80 m, returns occlusion in 0..1."""
    dists = [1, 2, 3, 4, 6, 8, 11, 15, 20, 27, 36, 48, 62, 80]
    pad = 81
    p = np.pad(h, pad, mode='edge')
    H, W = h.shape
    tx, tz = gradient(ndi.gaussian_filter(h, 3), step, step)
    total = np.zeros_like(h)
    for k in range(azimuths):
        a = 2 * np.pi * k / azimuths
        best = np.zeros_like(h)
        for d in dists:
            oi, oj = int(round(np.cos(a) * d / step)), int(round(np.sin(a) * d / step))
            r = np.hypot(oi, oj) * step
            np.maximum(best, (p[pad + oj:pad + oj + H, pad + oi:pad + oi + W] - h) * F(1 / r), out=best)
        # discount part of the planar slope so an even hillside is not dirtied
        t = best - .55 * np.maximum(tx * F(np.cos(a)) + tz * F(np.sin(a)), 0)
        np.maximum(t, 0, out=t)
        total += t / np.sqrt(1 + t * t)
    return total / azimuths


def ao_byte(h):
    occ = occlusion(h)
    cavity = np.clip((ndi.gaussian_filter(h, 5) - h) / 1.1, -.25, 1).astype(F)
    cavity += .6 * np.clip((ndi.gaussian_filter(h, 2) - h) / .6, -.3, 1).astype(F)
    ao = 251 - 235 * occ - 30 * np.maximum(cavity, 0) + 8 * np.maximum(-cavity, 0)
    return np.clip(ao, 90, 253).astype(F)


def bake_core(work, mid):
    g = CORE
    m = 200  # 100 m margin at 0.5 m
    xs, zs, d, _ = axes(g, step=.5, margin=m)
    box = (xs[0], zs[0], xs[-1], zs[-1])
    one = Mosaic(work, 'dem1a_png', 17, box, tag='core').sample(xs, zs, 1)
    inner = np.s_[m:-m, m:-m]
    STATS['core DEM1A coverage %'] = round(100 * float(np.isfinite(one[inner]).mean()), 2)
    if not np.isfinite(one).all():
        ten = fill_nearest(Mosaic(work, 'dem_png', 14, box, tag='core').sample(xs, zs, 1))
        five = Mosaic(work, 'dem5a_png', 15, box, tag='core').sample(xs, zs, 1)
        STATS['core DEM5A coverage of DEM1A holes %'] = round(100 * float(np.isfinite(five[~np.isfinite(one)]).mean()), 2)
        base = merge(five, ten, 40)
        one = merge(one, base, 40)
        del ten, five, base
    np.save(work / 'out' / 'core-dem1m.npy', ((one[inner][::2, ::2] + one[inner][1::2, ::2] + one[inner][::2, 1::2] + one[inner][1::2, 1::2]) / 4).astype(F))
    log('core smoothing')
    low = ndi.gaussian_filter(one, 1.5 / d)
    h = ndi.gaussian_filter(one, .4 / d)
    del one
    h = low + F(.85) * (h - low)
    del low
    gx, gz = gradient(h, d, d)

    log('core AO')
    h1 = (h[::2, ::2] + h[1::2, ::2] + h[::2, 1::2] + h[1::2, 1::2]) / 4
    del h
    ao = ao_byte(h1)
    del h1

    log('groomed areas')
    x1 = xs[::2] + .25
    z1 = zs[::2] + .25
    mask = groom_mask(work, x1, z1)
    x0, z0, gd, gh = game_grid(work, 0)
    gh = ndi.gaussian_filter(gh, 1.2)  # high.bin has 4 m stair-stepped ditches near the hotel

    def game(xx, zz):
        return sample_grid(gh, ((zz - z0) / gd).astype(F), ((xx - x0) / gd).astype(F), 3)

    ao += (ao_byte(game(x1, z1)) - ao) * mask
    # expand 1 m fields to 0.5 m
    u = (np.arange(g['w']) * .5 - .25 + m / 2).astype(F)
    v = (np.arange(g['h']) * .5 - .25 + m / 2).astype(F)
    w = sample_grid(mask, v, u, 1)
    b = sample_grid(ao, v, u, 1)
    del mask, ao
    pad = 2
    sm = game(g['x0'] + (np.arange(-pad, g['w'] + pad) + .5) * .5, g['z0'] + (np.arange(-pad, g['h'] + pad) + .5) * .5)
    sx, sz = gradient(sm, .5, .5)
    del sm
    gx, gz = gx[inner].copy(), gz[inner].copy()
    gx += (sx[pad:-pad, pad:-pad] - gx) * w
    gz += (sz[pad:-pad, pad:-pad] - gz) * w
    del sx, sz
    np.save(work / 'out' / 'core-groom.npy', (w[::2, ::2] * 255).astype(np.uint8))
    del w
    # border: match the mid map's normal strength (B keeps its AO meaning)
    blend_edges(g, xs[inner[1]], zs[inner[0]], gx, gz, None, mid, 120)
    save(work, 'core', gx, gz, b)


# ---------------------------------------------------------------- check

def load(work, name):
    return np.asarray(Image.open(work / 'out' / f'ground-{name}.png'))


def normals(rgb):
    nx = rgb[..., 0].astype(F) / 255 * 2 - 1
    nz = rgb[..., 1].astype(F) / 255 * 2 - 1
    return nx, np.sqrt(np.clip(1 - nx * nx - nz * nz, 1e-4, 1)), nz


def seam_ratio(img, g, zoom, channels, margin=300):
    """Mean pixel-to-pixel jump across tile borders divided by the jump elsewhere."""
    res = []
    for axis, n, lo, hi in ((1, g['w'], g['x0'], g['x1']), (0, g['h'], g['z0'], g['z1'])):
        coord = lo + (np.arange(n) + .5) * (hi - lo) / n
        u, v = tile_uv(coord, coord, zoom)
        tile = np.floor(((u if axis == 1 else v) + .5) / 256)
        border = tile[1:] != tile[:-1]
        if axis == 1:
            jump = np.array([np.abs(np.diff(img[s:s + 512][..., list(channels)].astype(np.int16), axis=1)).mean((0, 2)) * len(img[s:s + 512]) for s in range(0, len(img), 512)]).sum(0) / len(img)
        else:
            jump = np.array([np.abs(img[j + 1, :, list(channels)].astype(np.int16) - img[j, :, list(channels)]).mean() for j in range(n - 1)])
        res.append(float(jump[border].mean() / jump[~border].mean()))
    return res


def shade(rgb):
    nx, ny, nz = normals(rgb)
    a = np.radians(30)
    sx, sy, sz = np.cos(a) * np.sin(np.pi / 4), np.sin(a), np.cos(a) * np.cos(np.pi / 4)  # south-east
    l = np.clip(nx * sx + ny * sy + nz * sz, 0, 1)
    return np.clip((.18 + .9 * l) * 255, 0, 255).astype(np.uint8)


def check(work):
    out = work / 'out'
    ok = True

    def verdict(name, passed, text):
        nonlocal ok
        ok &= bool(passed)
        print(f"{'PASS' if passed else 'FAIL'} {name}: {text}")

    imgs = {k: load(work, k) for k in ('core', 'mid', 'far')}
    for k, g in (('core', CORE), ('mid', MID), ('far', FAR)):
        verdict(f'{k} format', imgs[k].shape == (g['h'], g['w'], 3) and imgs[k].dtype == np.uint8, str(imgs[k].shape))

    # alignment against the game grid, outside groomed areas
    dem = np.load(out / 'core-dem1m.npy')
    groom = np.load(out / 'core-groom.npy')
    x0, z0, d, gh = game_grid(work, 0)
    xs = x0 + np.arange(gh.shape[1]) * d
    zs = z0 + np.arange(gh.shape[0]) * d
    at = sample_grid(ndi.uniform_filter(dem, 4), (zs - CORE['z0'] - .5).astype(F), (xs - CORE['x0'] - .5).astype(F), 1)
    free = sample_grid(groom.astype(F), (zs - CORE['z0'] - .5).astype(F), (xs - CORE['x0'] - .5).astype(F), 0) < 1
    free = ndi.binary_erosion(free, iterations=6)
    diff = (at - gh)[free]
    rmse = float(np.sqrt(np.mean(diff ** 2)))
    verdict('height RMSE outside pistes', rmse < 2.5, f'{rmse:.2f} m (bias {diff.mean():+.2f}, median abs {np.median(np.abs(diff)):.2f}, n={free.sum()})')

    hp = lambda a: (a - ndi.gaussian_filter(a, 8)) * np.outer(np.hanning(a.shape[0]), np.hanning(a.shape[1]))
    fa, fb = np.fft.rfft2(hp(at) * free), np.fft.rfft2(hp(gh) * free)
    cross = fa * np.conj(fb)
    corr = np.fft.irfft2(cross / (np.abs(cross) + 1e-6), at.shape)
    pj, pi = np.unravel_index(np.argmax(corr), corr.shape)

    def sub(c0, c1, c2):
        den = c0 - 2 * c1 + c2
        return 0 if den == 0 else .5 * (c0 - c2) / den

    ny_, nx_ = corr.shape
    sj = (pj + ny_ // 2) % ny_ - ny_ // 2 + sub(corr[pj - 1, pi], corr[pj, pi], corr[(pj + 1) % ny_, pi])
    si = (pi + nx_ // 2) % nx_ - nx_ // 2 + sub(corr[pj, pi - 1], corr[pj, pi], corr[pj, (pi + 1) % nx_])
    verdict('phase-correlation shift', np.hypot(si, sj) < 1, f'dx {si * d:+.2f} m, dz {sj * d:+.2f} m')

    # normal sign against high.bin finite differences (same sign convention as winter/terrain.ts)
    gx, gz = gradient(gh, d, d)
    ref = np.stack([-gx, np.ones_like(gx), -gz], -1)
    ref /= np.linalg.norm(ref, axis=-1, keepdims=True)
    pick_i = np.clip(((xs - CORE['x0']) * 2).astype(int), 0, CORE['w'] - 1)
    pick_j = np.clip(((zs - CORE['z0']) * 2).astype(int), 0, CORE['h'] - 1)
    nx, ny, nz = normals(imgs['core'])
    mine = np.stack([ndi.uniform_filter(c, 8)[np.ix_(pick_j, pick_i)] for c in (nx, ny, nz)], -1)
    mine /= np.linalg.norm(mine, axis=-1, keepdims=True)
    del nx, ny, nz
    dot = (mine * ref).sum(-1)
    horiz = lambda sign_x, sign_z: float((sign_x * mine[..., 0] * ref[..., 0] + sign_z * mine[..., 2] * ref[..., 2] + mine[..., 1] * ref[..., 1]).mean())
    verdict('normal dot with high.bin', dot.mean() > .95,
            f'{dot.mean():.4f} (flipped x {horiz(-1, 1):.3f}, flipped z {horiz(1, -1):.3f}; outside pistes {dot[free].mean():.4f})')

    for k, g, zoom in (('core', CORE, 17), ('mid', MID, 15), ('far', FAR, 14)):
        rn = seam_ratio(imgs[k], g, zoom, (0, 1))
        rb = seam_ratio(imgs[k], g, zoom if k == 'core' else SAT_ZOOM, (2,))
        verdict(f'{k} tile seams z{zoom}', max(rn + rb) <= 1.3, f'normal x/z {rn[0]:.3f}/{rn[1]:.3f}, B {rb[0]:.3f}/{rb[1]:.3f}')

    # strength across level borders: compare both maps resampled to the coarser pixel, in a band
    def strength(name_f, gf, name_c, gc):
        fine = np.hypot(*normals(imgs[name_f])[::2])
        coarse = np.hypot(*normals(imgs[name_c])[::2])
        px = (gc['x1'] - gc['x0']) / gc['w']
        pz = (gc['z1'] - gc['z0']) / gc['h']
        i0, i1 = int(np.ceil((gf['x0'] - gc['x0']) / px)), int((gf['x1'] - gc['x0']) / px)
        j0, j1 = int(np.ceil((gf['z0'] - gc['z0']) / pz)), int((gf['z1'] - gc['z0']) / pz)
        small = np.asarray(Image.fromarray(fine).resize((i1 - i0, j1 - j0), Image.BOX))
        ref_ = coarse[j0:j1, i0:i1]
        res = {}
        for label, a, b in (('border 0-40px', 0, 40), ('band 40-200px', 40, 200)):
            sel = np.zeros(small.shape, bool)
            sel[a:-a or None, a:-a or None] = True
            sel[b:-b, b:-b] = False
            res[label] = float(small[sel].mean() / ref_[sel].mean())
        return res

    for args in (('core', CORE, 'mid', MID), ('mid', MID, 'far', FAR)):
        r = strength(*args)
        verdict(f'{args[0]}/{args[2]} normal strength', all(.8 < v < 1.25 for v in r.values()), ', '.join(f'{k} ratio {v:.3f}' for k, v in r.items()))

    for k in imgs:
        b = imgs[k][..., 2]
        print(f'INFO {k} B percentiles 1/10/50/90/99: {np.percentile(b[::4, ::4], [1, 10, 50, 90, 99]).astype(int).tolist()}')

    # previews
    for k, img in imgs.items():
        h, w = img.shape[:2]
        s = 1600 / max(h, w)
        size = (round(w * s), round(h * s))
        left = Image.fromarray(shade(img)).resize(size, Image.LANCZOS)
        right = Image.fromarray(img[..., 2].copy()).resize(size, Image.LANCZOS)
        both = Image.new('L', (size[0] * 2 + 12, size[1]), 255)
        both.paste(left, (0, 0))
        both.paste(right, (size[0] + 12, 0))
        both.save(out / f'preview-{k}.jpg', quality=90)
    for n, (cx, cz) in enumerate([(-1550, 250), (-700, -900), (150, -150)], 1):
        i, j = int((cx - CORE['x0']) * 2) - 300, int((cz - CORE['z0']) * 2) - 300
        crop = imgs['core'][j:j + 600, i:i + 600]
        both = Image.new('L', (1212, 600), 255)
        both.paste(Image.fromarray(shade(crop)), (0, 0))
        both.paste(Image.fromarray(crop[..., 2].copy()), (612, 0))
        both.save(out / f'preview-core-crop{n}.jpg', quality=92)
    print('OVERALL', 'PASS' if ok else 'FAIL')
    return ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--work', type=Path, default=Path(__file__).resolve().parents[3] / 'naeba-hd')
    ap.add_argument('--check', action='store_true')
    args = ap.parse_args()
    work = args.work.resolve()
    (work / 'out').mkdir(parents=True, exist_ok=True)
    stats = work / 'out' / 'terrain-stats.json'
    if args.check:
        if stats.exists():
            print('tiles / coverage:', stats.read_text())
        sys.exit(0 if check(work) else 1)
    far = bake_far(work)
    mid = bake_mid(work, far)
    del far
    bake_core(work, mid)
    stats.write_text(json.dumps(STATS))
    log(json.dumps(STATS))


if __name__ == '__main__':
    main()
