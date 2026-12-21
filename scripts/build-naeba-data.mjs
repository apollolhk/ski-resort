// Node 22.18+, run from repository root. GSI DEM + © OpenStreetMap contributors (ODbL).
import fs from 'node:fs';
import { createNaebaFrame, gameXZToLatLng, latLngToGameXZ } from '../src/world/naeba-geo.ts';
const frame = createNaebaFrame({ lat: 36.7875, lng: 138.7642 }, { lat: 36.7918, lng: 138.7834 });
const bounds = { minX: -620, maxX: 520, minZ: -40, maxZ: 2050 };
const cols = 229,
  rows = 419,
  cache = 'node_modules/.naeba/',
  out = 'public/data/naeba-';
fs.mkdirSync(cache, { recursive: true });
fs.mkdirSync('public/data', { recursive: true });
async function download(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw Error(url + ' ' + r.status);
  return r.text();
}
const grid = Array.from({ length: cols * rows }, (_, i) => {
  const { lat, lng } = gameXZToLatLng(
    frame,
    bounds.minX + (i % cols) * 5,
    bounds.minZ + Math.floor(i / cols) * 5,
  );
  return [
    ((lng + 180) / 360) * 2 ** 23,
    (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) * 2 ** 22,
  ];
});
async function dem() {
  const raw = new Float64Array(grid.length).fill(NaN);
  for (const layer of ['dem5a', 'dem5b', 'dem']) {
    const zoom = layer === 'dem' ? 14 : 15,
      scale = 2 ** (zoom - 15);
    const tiles = new Map();
    grid.forEach(([x, z], i) => {
      if (Number.isFinite(raw[i])) return;
      const u = Math.floor(x * scale),
        v = Math.floor(z * scale);
      const key = [layer, zoom, u >> 8, v >> 8].join('/');
      if (!tiles.has(key)) tiles.set(key, []);
      tiles.get(key).push([i, (v % 256) * 256 + (u % 256)]);
    });
    await Promise.all(
      [...tiles].map(async ([key, cells]) => {
        const file = cache + key.replaceAll('/', '-');
        try {
          const csv = fs.existsSync(file)
            ? fs.readFileSync(file, 'utf8')
            : await download('https://cyberjapandata.gsi.go.jp/xyz/' + key + '.txt');
          const values = csv
            .trim()
            .split(/[,\s]+/)
            .map(Number);
          if (values.length !== 65536) throw Error('invalid tile');
          fs.writeFileSync(file, csv);
          for (const [i, j] of cells) raw[i] = values[j] - frame.baseElevationM;
        } catch (e) {
          console.warn(key, e.message);
        }
      }),
    );
    console.log(layer, raw.filter(Number.isFinite).length, '/', raw.length);
  }
  if (!raw.every(Number.isFinite)) throw Error('Incomplete GSI coverage');
  function blur(input, stride, size) {
    return input.map((_, i) => {
      const k = Math.floor(i / stride) % size;
      let sum = 0,
        w = 0;
      for (let d = -4; d <= 4; d++) {
        const weight = Math.exp(-0.5 * (d / 1.2) ** 2);
        sum += weight * input[i + stride * Math.max(-k, Math.min(size - 1 - k, d))];
        w += weight;
      }
      return sum / w;
    });
  }
  return Float32Array.from(blur(blur(raw, 1, cols), cols, rows));
}
const heights = await dem().catch((err) => {
  console.warn(err.message, 'using packaged heightfield');
  const buf = fs.readFileSync(out + 'heights.f32');
  if (buf.length !== cols * rows * 4) throw err;
  return new Float32Array(buf.buffer, buf.byteOffset, cols * rows);
});
const fallback = fs.existsSync(out + 'meta.json')
  ? JSON.parse(fs.readFileSync(out + 'meta.json'))
  : null;
async function ways() {
  const file = cache + 'osm.json';
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file)).elements;
  const bbox = '36.779,138.754,36.802,138.787';
  const q =
    '[out:json];(way["aerialway"](' + bbox + ');way["piste:type"="downhill"](' + bbox + '););out geom;';
  for (const url of [
    'https://overpass-api.de/api/interpreter?data=' + encodeURIComponent(q),
    'https://api.openstreetmap.org/api/0.6/map.json?bbox=138.754,36.779,138.787,36.802',
  ]) {
    try {
      const data = JSON.parse(await download(url));
      if (!data.elements?.length) continue;
      fs.writeFileSync(file, JSON.stringify(data));
      return data.elements;
    } catch (e) {
      console.warn(e.message);
    }
  }
  return [];
}
const elements = await ways();
const nodes = new Map(elements.filter((e) => e.type === 'node').map((e) => [e.id, e]));
function line(id) {
  const way = elements.find((e) => e.type === 'way' && e.id === id);
  return (way?.geometry ?? way?.nodes.map((n) => nodes.get(n)))?.map(({ lat, lon }) => {
    const { x, z } = latLngToGameXZ(frame, { lat, lng: lon });
    return { x: +x.toFixed(2), z: +z.toFixed(2) };
  });
}
const trails = [
  [504298695, 'B2', '男子大迴轉競技雪道', 'black', 22],
  [504298693, 'B3', '女子大迴轉雪道', 'black', 20],
  [1517881922, 'F2', '第 8 高速纜車南側', 'black', 18],
  [1517880970, 'F3', '世界盃貓跳雪道', 'black', 14],
  [504298691, 'A1', '大斜面～一般雪道', 'blue', 18],
  [504298694, 'B1', 'Waku-Waku 中級雪道', 'blue', 18],
  [504298702, 'F1', '第 8 高速纜車北側', 'blue', 20],
  [1517881621, 'G3', '第 3 號雪道', 'blue', 20],
  [504298698, 'E1', '第 5 號初級大斜坡', 'green', 32],
  [504298697, 'D1', '第 4 高速纜車南側', 'green', 24],
  [504298699, 'H1', '第 4 號雪道南側', 'green', 26],
  [1517879950, 'H2', '第 4 號雪道北側', 'green', 26],
  [504298704, 'G1', '第 2 號初級雪道', 'green', 24],
].map(([osmId, code, name, trail, halfWidthM]) => ({
  osmId,
  code,
  name,
  trail,
  halfWidthM,
  groomedFactor: code === 'F3' ? 0.35 : 1,
  points: line(osmId) ?? fallback.trails.find((t) => t.code === code).points,
}));
const lifts = [
  [391863929, 'A', '第 2 貢多拉'],
  [391700404, 'E', '第 5 高速'],
  [391867018, 'F', '第 8 高速'],
  [391865128, 'G', '第 3 高速'],
  [391863932, 'D', '第 4 高速'],
].map(([osmId, code, name]) => {
  const points = line(osmId);
  return points
    ? { osmId, code, name, base: points[0], top: points.at(-1) }
    : fallback.lifts.find((l) => l.code === code);
});
const spawns = [
  ['green_top', 'E1', '初級', 6],
  ['mid_blue', 'F1', '中級', 1],
  ['black_top', 'B2', '競技', 2],
  ['summit', 'A1', '大斜面', 3],
].map(([id, code, label, index]) => {
  const { points, name, trail } = trails.find((t) => t.code === code);
  const { x, z } = points[index],
    b = points[index + 1];
  return {
    id,
    name: code + ' ' + label,
    subtitle: name,
    trail: id === 'summit' ? 'black' : trail,
    x,
    z,
    headingDeg: (Math.atan2(x - b.x, b.z - z) * 180) / Math.PI,
  };
});
fs.writeFileSync(out + 'heights.f32', heights);
fs.writeFileSync(
  out + 'meta.json',
  JSON.stringify(
    { frame, bounds, cols, rows, baseElevationM: frame.baseElevationM, trails, lifts, spawns },
    null,
    2,
  ) + '\n',
);
