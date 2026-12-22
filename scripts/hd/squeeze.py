"""把網格包（4 bytes 標頭長度＋JSON＋頂點列＋u32 索引）重排成好壓的樣子再 zip。
頂點依首次使用排序、逐位元組平面做差分，索引做差分；winter/pack.ts 會還原，內容無損（--grid 另把位置取整到 1/N 公尺）。
用法：python squeeze.py <in.bin> <out.zip> [--grid N]"""
import json, struct, sys, zlib, zipfile
from pathlib import Path
import numpy as np
src, dst = Path(sys.argv[1]), Path(sys.argv[2]); grid = int(sys.argv[sys.argv.index('--grid') + 1]) if '--grid' in sys.argv else 0
raw = src.read_bytes(); n = struct.unpack('<I', raw[:4])[0]; meta = json.loads(raw[4:4 + n]); base = 4 + n; body = bytearray(); out = {}
default = 24 if src.stem.startswith('tree') else 20
for name, m in meta.items():
    start, nv, ni = m[:3]; stride = m[3] if len(m) > 3 else default
    rows = np.frombuffer(raw, 'u1', nv * stride, base + start).reshape(nv, stride).copy(); idx = np.frombuffer(raw, '<u4', ni, base + start + nv * stride)
    if grid:
        p = np.round(rows[:, :12].copy().view('<f4') * grid) / grid; rows[:, :12] = (p + 0.).astype('<f4').view('u1').reshape(nv, 12)
        u, inv = np.unique(rows.view(f'V{stride}').ravel(), return_inverse=True); rows = u.view('u1').reshape(-1, stride); idx = inv[idx]
    u, first, inv = np.unique(idx, return_index=True, return_inverse=True); order = np.argsort(first); rank = np.empty_like(order); rank[order] = np.arange(len(order))
    rows = rows[u[order]]; idx = rank[inv].astype('<i8'); nv = len(rows)
    # 索引：距離目前最大值的差，連續新頂點會變成一長串 0
    top = np.maximum.accumulate(np.concatenate([[-1], idx]))[:-1]; di = (top + 1 - idx).astype('<u4')
    dv = np.diff(rows.astype('i2'), axis=0, prepend=np.zeros((1, stride), 'i2')).astype('u1')
    out[name] = [len(body), nv, ni, stride]
    body += dv.T.tobytes() + di.view('u1').reshape(-1, 4).T.tobytes()
head = json.dumps(out, separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4)
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED, compresslevel=9) as z: z.writestr('mesh', struct.pack('<I', len(head)) + head + bytes(body))
print(dst.name, round(len(raw) / 1e6, 2), '->', round(dst.stat().st_size / 1e6, 2), 'MB')
