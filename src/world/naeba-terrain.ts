import type { TerrainQuery, TerrainSample, TrailLine } from '../core/types';

export interface NaebaHeightfieldData extends Pick<TerrainQuery, 'bounds' | 'spawns' | 'lifts'> {
  cols: number;
  rows: number;
  heights: Float32Array;
  trails: TrailLine[];
  baseElevationM: number;
}

// Catmull-Rom value or analytic first derivative in cell coordinates.
function cubic(a: number, b: number, c: number, d: number, t: number, derivative = false) {
  const p = c - a,
    q = 2 * a - 5 * b + 4 * c - d,
    r = 3 * (b - c) + d - a;
  return derivative ? (p + t * (2 * q + t * 3 * r)) / 2 : b + (t * (p + t * (q + t * r))) / 2;
}

export function createNaebaTerrain(data: NaebaHeightfieldData): TerrainQuery {
  const { cols, rows, heights: h, bounds, trails, lifts, spawns } = data;
  const { minX, maxX, minZ, maxZ } = bounds;
  if (cols < 2 || rows < 2 || h.length !== cols * rows || !h.every(Number.isFinite) || !trails.length)
    throw Error('苗場地形資料不完整');
  const sx = (cols - 1) / (maxX - minX),
    sz = (rows - 1) / (maxZ - minZ);
  const segments = trails.flatMap((route) =>
    route.points.slice(1).map((b, i) => {
      const { x, z } = route.points[i],
        dx = b.x - x,
        dz = b.z - z,
        w = route.halfWidthM;
      return {
        route,
        x,
        z,
        dx,
        dz,
        inv: 1 / (dx * dx + dz * dz || 1),
        w,
        left: Math.min(x, b.x) - w,
        right: Math.max(x, b.x) + w,
        top: Math.min(z, b.z) - w,
        bottom: Math.max(z, b.z) + w,
      };
    }),
  );
  function sample(x: number, z: number): TerrainSample {
    const u = Math.max(0, Math.min(cols - 1, (x - minX) * sx)),
      v = Math.max(0, Math.min(rows - 1, (z - minZ) * sz));
    const i = Math.min(cols - 2, Math.floor(u)),
      j = Math.min(rows - 2, Math.floor(v));
    const tx = u - i,
      tz = v - j;
    function row(k: number, derivative = false) {
      const p = Math.max(0, Math.min(rows - 1, j + k)) * cols + i;
      return cubic(h[i ? p - 1 : p], h[p], h[p + 1], h[i + 2 < cols ? p + 2 : p + 1], tx, derivative);
    }
    const a = row(-1),
      b = row(0),
      c = row(1),
      d = row(2);
    const height = cubic(a, b, c, d, tz);
    const hx = cubic(row(-1, true), row(0, true), row(1, true), row(2, true), tz) * sx;
    const hz = cubic(a, b, c, d, tz, true) * sz;
    const slope = Math.hypot(hx, hz),
      ny = 1 / Math.hypot(slope, 1);
    let edge = Infinity,
      nearest = trails[0];
    for (const s of segments) {
      if (x < s.left - edge || x > s.right + edge || z < s.top - edge || z > s.bottom + edge) continue;
      const rx = x - s.x,
        rz = z - s.z,
        t = Math.max(0, Math.min(1, (rx * s.dx + rz * s.dz) * s.inv));
      const distance = Math.sqrt((rx - t * s.dx) ** 2 + (rz - t * s.dz) ** 2) - s.w;
      if (distance < edge) {
        edge = distance;
        nearest = s.route;
      }
    }
    const t = Math.max(0, Math.min(1, edge / 4.5));
    return {
      height,
      normal: [-hx * ny, ny, -hz * ny],
      slopeDeg: (Math.atan(slope) * 180) / Math.PI,
      fallLine: slope ? [(-hx * ny) / slope, -slope * ny, (-hz * ny) / slope] : [0, 0, 1],
      trail: edge <= 0 ? nearest.trail : 'offpiste',
      route: edge <= 0 ? nearest.code + ' ' + nearest.name : undefined,
      groomed: (1 - t * t * t * (10 + t * (-15 + 6 * t))) * (nearest.groomedFactor ?? 1),
      boundaryMargin: Math.min(16 - edge, x - minX - 12, maxX - x - 12, z - minZ - 12, maxZ - z - 12),
    };
  }
  return { baseElevationM: data.baseElevationM, resortId: 'naeba', resortName: '苗場王子', polylines: trails, lifts, spawns, bounds, sample };
}

// Reuse the immutable course between scene changes. Retry transient CDN failures
// during first load without discarding a successful companion download.
let loaded: TerrainQuery | undefined;
async function courseFile(name: string): Promise<Response> {
  const url = './data/naeba-' + name;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await fetch(url, { cache: attempt ? 'reload' : 'default' });
      if (result.ok) return result;
      if (result.status < 500) break;
    } catch (error) {
      if (attempt === 2) throw error;
    }
    if (attempt < 2) await new Promise(resolve => setTimeout(resolve, 350 * (attempt + 1)));
  }
  throw Error('無法載入苗場資料');
}

export async function loadNaebaTerrain(): Promise<TerrainQuery> {
  if (loaded) return loaded;
  const [meta, grid] = await Promise.all([
    courseFile('meta.json').then(r => r.json()),
    courseFile('heights.f32').then(r => r.arrayBuffer()),
  ]);
  loaded = createNaebaTerrain({ ...meta, heights: new Float32Array(grid) });
  return loaded;
}
