"""高畫質雪面、岩壁與天空貼圖。來源：Poly Haven（CC0），壓雪紋為程式生成。
用法：HD_WORK=… python scripts/hd/surfaces.py [snow|sky]
雪面貼圖 RGB＝法線 x、法線 z、高度×遮蔽。"""
import os, sys
from pathlib import Path
from multiprocessing import Pool
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter
Image.MAX_IMAGE_PIXELS = None
W = Path(os.environ.get('HD_WORK', Path.home() / 'AgentWork/滑雪遊戲/naeba-hd')); D = W / 'dl'; O = W / 'out'
load = lambda p, s=None: np.asarray(Image.open(p).resize((s, s), Image.LANCZOS) if s else Image.open(p)).astype('f4')
def save(name, nx, nz, h):
    Image.fromarray((np.clip(np.stack([nx * .5 + .5, nz * .5 + .5, h], -1), 0, 1) * 255 + .5).astype('u1')).save(O / name, compress_level=1); print(name, h.mean(), h.std(), np.abs(nx).mean(), np.abs(nz).mean())
def noise(n, lo, hi, seed, slope=1.):
    """可無縫拼接的雜訊；lo..hi 為每張圖的週期數。"""
    r = np.random.default_rng(seed); f = np.fft.rfft2(r.standard_normal((n, n)).astype('f4'))
    k = np.hypot(np.fft.fftfreq(n)[:, None], np.fft.rfftfreq(n)[None]) * n; k[0, 0] = 1
    a = k ** -slope * np.exp(-(k / hi) ** 4) * (1 - np.exp(-(k / lo) ** 4)); x = np.fft.irfft2(f * a, (n, n)).astype('f4'); return x / x.std()
def finish(name, h, size, gain=1., ao=.02, base=.5, amp=.5):
    """h：公尺高度；size：邊長公尺。"""
    n = len(h); px = size / n; gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) / (2 * px) * gain; gz = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) / (2 * px) * gain
    m = 1 / np.sqrt(1 + gx * gx + gz * gz); cav = h - gaussian_filter(h, ao / px, mode='wrap')
    save(name, -gx * m, -gz * m, base + cav / (cav.std() * 4) * amp)
def groom(_=0):
    # 3.24 m 見方、60 道壓雪紋（間距 5.4 cm），含碎雪粒、斷脊與填雪
    n = 2048; size = 3.24; z = np.arange(n) / n * 60 * 2 * np.pi
    wob = noise(n, 1, 4, 1, 1.4) * .22 + noise(n, 10, 45, 2, 1.) * .10
    ph = z[:, None] + wob * 1.7; ridge = .5 + .5 * np.cos(ph); ridge = ridge ** .8; ridge = np.where(ridge > .82, .82 + (ridge - .82) * .45, ridge)
    wear = np.clip(noise(n, 1, 7, 3, 1.2) * .30 + .72, .15, 1); crumb = np.clip(noise(n, 30, 260, 4, .35) - .7, 0, 2.4); fill = np.clip(noise(n, 7, 35, 5, .8) - 1.15, 0, 1.4)
    h = ridge * .0125 * wear; h = np.maximum(h, fill * .009) + crumb * .0021 * (1.15 - ridge * .6) + noise(n, 125, 750, 6, .2) * .00034 + noise(n, 1, 5, 7, 1.7) * .0026
    finish('snow-groom.png', gaussian_filter(h, .7, mode='wrap'), size, 1.0, .03)
def photo(a):
    name, src, s, gain = a
    nor = load(D / f'tex/{src}-nor_gl.png', s)[..., :3] / 127.5 - 1; ao = load(D / f'tex/{src}-AO.png', s); ao = (ao[..., 0] if ao.ndim == 3 else ao); ao = ao / max(ao.max(), 1)
    dis = load(D / f'tex/{src}-Displacement.png', s); dis = (dis[..., 0] if dis.ndim == 3 else dis); lum = load(D / f'tex/{src}-Diffuse.jpg', s) @ np.array([.3, .59, .11]) / 255
    cav = dis - gaussian_filter(dis, s / 60, mode='wrap'); cav /= cav.std() * 5 + 1e-6; l = lum / gaussian_filter(lum, s / 10, mode='wrap')
    # nor_gl 的 G 朝圖上方（−z），轉成 +z
    save(name, nor[..., 0] * gain, -nor[..., 1] * gain, (.62 + .30 * cav + .55 * (l - 1)) * (.55 + .45 * ao) if 'rock' not in name else np.clip(lum * 1.35 * (.5 + .5 * ao), 0, 1))
def sky(a):
    name, src, q = a; im = load(D / f'sky/{src}.jpg')[:2048]
    if name == 'night':
        g = im @ np.array([.3, .59, .11]); bg = gaussian_filter(g, 60); star = np.clip(g - gaussian_filter(g, 5) - 5, 0, 255); band = np.clip(gaussian_filter(g, 3.5) - gaussian_filter(g, 150), 0, 60)
        y = np.linspace(0, 1, 2048)[:, None]; fade = np.clip((.80 - y) / .30, 0, 1)   # 地平線附近是城市光害，淡出
        tone = im / (g[..., None] + 8); im = np.clip((star * 3.1)[..., None] * tone + band[..., None] * np.array([1.35, 1.15, 1.2]) * 1.5, 0, 255) * fade[..., None]
    Image.fromarray(im.clip(0, 255).astype('u1')).save(O / f'sky-{name}.jpg', quality=q, subsampling=0 if name != 'night' else 2, optimize=True); print(name, (O / f'sky-{name}.jpg').stat().st_size / 1e6)
if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'; jobs = []
    if what in ('all', 'snow'): jobs += [(groom, 0)] + [(photo, x) for x in [('snow-wild.png', 'snow_02', 2048, 1.), ('rock.png', 'cliff_side', 1024, 1.)]]
    if what in ('all', 'sky'): jobs += [(sky, x) for x in [('day', 'kloofendal_48d_partly_cloudy_puresky', 92), ('dusk', 'qwantani_sunset_puresky', 92), ('cloud', 'kloofendal_overcast_puresky', 90), ('night', 'qwantani_night_puresky', 80)]]
    with Pool(3) as p: [r.get() for r in [p.apply_async(f, (x,)) for f, x in jobs]]
