/**
 * 3D Alpine Ski Resort 連續可微高度場 H(x, z) 與三線壓雪雪道（黑／藍／綠）。
 *
 * 座標系（SPEC §5.1）：
 * - +Y：鉛直向上（海拔高度，單位公尺）
 * - +Z：下坡主軸（z = 0 山頂 → z = 1150 山腳木屋廣場）
 * - +X：面向下坡時之本人左側（東側，翡翠綠線）；-X 為西側（全景藍線）
 *
 * 設計保證：
 * - 所有高度與權重函數皆為 C^2 以上平滑函數（sigmoid 積分 + quintic smootherstep），無斷崖或階梯。
 * - 三條雪道各自擁有真實分級坡度：
 *   ⚫ 銀峰黑線（black）：17°..23°，寬 26m，山頂 S 彎匯入藍線
 *   🔵 全景藍線（blue）：10°..15.5°，寬 34m，西側大彎含 3 段自然緩丘（Rollers）
 *   🟢 翡翠綠線（green）：5.5°..9°，寬 44m，東側寬闊初學緩坡
 * - 山腳廣場（z ∈ [1100, 1220]）坡度平滑收斂至 1.5°..2.5°，供滑行自然減速至木屋。
 */
import type { SpawnPoint, TerrainQuery, TerrainSample, TrailId, V3 } from '../core/types';

export interface TrailPathInfo {
  id: Exclude<TrailId, 'offpiste'>;
  name: string;
  difficultyLabel: string;
  color: string;
  zStart: number;
  zEnd: number;
  centerAtZ(z: number): number;
  halfWidthAtZ(z: number): number;
}

const DEG = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const EPS = 0.25;

/** C^2 quintic smootherstep: 0 at x <= a, 1 at x >= b, zero 1st & 2nd derivatives at endpoints. */
function smootherstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

/** Numerically stable ln(1 + exp(u)), exact antiderivative of sigmoid(u). */
function ln1pExp(u: number): number {
  if (u > 25) return u;
  if (u < -25) return Math.exp(u);
  return Math.log1p(Math.exp(u));
}

interface SlopeTransition {
  z0: number;
  w: number;
  ds: number;
}

/**
 * 解析積分求高程：給定斜率函數 S(z) = s0 + Σ ds_i * sigmoid((z - z0_i) / w_i)，
 * 回傳滿足 E(zRef) = eRef 且 -dE/dz = S(z) 的精確 C^∞ 高程。
 */
function evalIntegratedElevation(
  z: number,
  zRef: number,
  eRef: number,
  s0: number,
  transitions: readonly SlopeTransition[],
): number {
  let integral = s0 * (z - zRef);
  for (let i = 0; i < transitions.length; i++) {
    const tr = transitions[i];
    integral +=
      tr.ds * tr.w * (ln1pExp((z - tr.z0) / tr.w) - ln1pExp((zRef - tr.z0) / tr.w));
  }
  return eRef - integral;
}

/* ───────────────────────── 1. 三條雪道中心線與寬度 ───────────────────────── */

/** 🔵 全景藍線中心線（z ∈ [200, 1120]）：西側蜿蜒至山腳廣場 */
function blueCenter(z: number): number {
  // z=200..960 保持於西側 -68..-38m，確保與東側綠線保有充裕山脊間距；z=960..1120 匯入廣場 -10m
  const u1 = smootherstep(200, 960, z);
  const u2 = smootherstep(960, 1120, z);
  const baseLine = -68 + 26 * u1 + 32 * u2;
  const sweep =
    -9 * Math.sin(((z - 200) / 780) * Math.PI * 2.0) * (1 - smootherstep(860, 1060, z));
  return baseLine + sweep;
}

function blueHalfWidth(z: number): number {
  return 17 + 7 * smootherstep(1030, 1120, z);
}

/** ⚫ 銀峰黑線中心線（z ∈ [0, 680]）：山頂 S 彎直下，於 z ∈ [510, 660] 平滑匯入藍線 */
function blackCenter(z: number): number {
  const sBend = 10 * Math.sin(z * 0.0145) * smootherstep(0, 90, z);
  const raw = 8 + sBend - 4 * smootherstep(180, 500, z);
  const merge = smootherstep(510, 660, z);
  return raw * (1 - merge) + blueCenter(z) * merge;
}

function blackHalfWidth(z: number): number {
  return 13 + 3 * smootherstep(590, 680, z);
}

/** 🟢 翡翠綠線中心線（z ∈ [500, 1140]）：東側寬闊緩坡匯入山腳廣場 */
function greenCenter(z: number): number {
  // z=500..980 保持於東側 +92..+50m；z=980..1140 平順匯入廣場 +12m
  const u1 = smootherstep(500, 980, z);
  const u2 = smootherstep(980, 1140, z);
  const base = 92 - 42 * u1 - 38 * u2;
  const gentleCurve =
    5 * Math.sin(((z - 500) / 520) * Math.PI * 1.2) * (1 - smootherstep(900, 1080, z));
  return base + gentleCurve;
}

function greenHalfWidth(z: number): number {
  return 22 + 6 * smootherstep(1040, 1140, z);
}

const TRAIL_PATHS: readonly TrailPathInfo[] = [
  {
    id: 'black',
    name: '銀峰黑線',
    difficultyLabel: '黑線・進階陡坡',
    color: '#1e293b',
    zStart: 0,
    zEnd: 680,
    centerAtZ: blackCenter,
    halfWidthAtZ: blackHalfWidth,
  },
  {
    id: 'blue',
    name: '全景藍線',
    difficultyLabel: '藍線・中級景觀',
    color: '#1d4ed8',
    zStart: 200,
    zEnd: 1120,
    centerAtZ: blueCenter,
    halfWidthAtZ: blueHalfWidth,
  },
  {
    id: 'green',
    name: '翡翠綠線',
    difficultyLabel: '綠線・初學寬道',
    color: '#15803d',
    zStart: 500,
    zEnd: 1140,
    centerAtZ: greenCenter,
    halfWidthAtZ: greenHalfWidth,
  },
];

export function getTrailPaths(): readonly TrailPathInfo[] {
  return TRAIL_PATHS;
}

/* ───────────────────────── 2. 三條縱向高程曲線（精確坡度控制） ───────────────────────── */

const PLAZA_SLOPE = Math.tan(2.0 * DEG); // ~0.03492
const BLUE_SLOPE = Math.tan(12.8 * DEG); // ~0.22719
const BLACK_SLOPE = Math.tan(19.0 * DEG); // ~0.34433
const GREEN_SLOPE = Math.tan(7.4 * DEG); // ~0.12988

// 藍線在 z < 160（藍線出發台以上）順滑接續山頂坡度，避免山頂與西側高差過大
const BLUE_TRANSITIONS: readonly SlopeTransition[] = [
  { z0: 155, w: 18, ds: BLUE_SLOPE - BLACK_SLOPE },
  { z0: 1072, w: 14, ds: PLAZA_SLOPE - BLUE_SLOPE },
];

/** 藍線主高程（含 z = 450..850 三段平緩 Rollers） */
function elevBlue(z: number): number {
  const base = evalIntegratedElevation(z, 1120, 4.5, BLACK_SLOPE, BLUE_TRANSITIONS);
  // 3 段自然緩丘起伏（波長 132m，振幅 0.62m → 坡度柔和調變約 ±1.6°）
  const env = Math.exp(-Math.pow((z - 650) / 155, 2));
  const rollers = 0.62 * Math.sin(((z - 452) / 132) * Math.PI * 2) * env;
  return base + rollers;
}

const E_BLUE_620 = elevBlue(620);
const E_BLUE_1080 = elevBlue(1080);

const BLACK_TRANSITIONS: readonly SlopeTransition[] = [
  { z0: 575, w: 20, ds: BLUE_SLOPE - BLACK_SLOPE },
  { z0: 1072, w: 14, ds: PLAZA_SLOPE - BLUE_SLOPE },
];

/** 黑線高程：於 z = 620 與藍線平順等高匯合，上段 17.5°..21° */
function elevBlack(z: number): number {
  const base = evalIntegratedElevation(z, 620, E_BLUE_620, BLACK_SLOPE, BLACK_TRANSITIONS);
  const env = Math.exp(-Math.pow((z - 250) / 160, 2)) * (1 - smootherstep(470, 560, z));
  const wave = 0.5 * Math.sin((z / 170) * Math.PI * 2) * env;
  return base + wave;
}

const GREEN_TRANSITIONS: readonly SlopeTransition[] = [
  { z0: 1072, w: 14, ds: PLAZA_SLOPE - GREEN_SLOPE },
];

/** 綠線高程：於 z = 1080 與藍線／山腳廣場等高匯合，中下段穩定 6°..8.5° */
function elevGreen(z: number): number {
  const base = evalIntegratedElevation(z, 1080, E_BLUE_1080, GREEN_SLOPE, GREEN_TRANSITIONS);
  const env = Math.exp(-Math.pow((z - 780) / 190, 2)) * (1 - smootherstep(980, 1060, z));
  const gentleWave = 0.25 * Math.sin(((z - 520) / 170) * Math.PI * 2) * env;
  return base + gentleWave;
}

/* ───────────────────────── 3. 3D 高度場 H(x, z) ───────────────────────── */

/** 計算點 (x, z) 距離最近壓雪雪道邊緣的帶號距離（<= 0 代表在雪道或廣場內） */
function signedDistToGroomed(x: number, z: number): number {
  let minD = 1e9;

  // 黑線
  if (z >= -10 && z <= 695) {
    const dx = Math.abs(x - blackCenter(z)) - blackHalfWidth(z);
    const dz = Math.max(0 - z, z - 680, 0);
    const d = dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
    if (d < minD) minD = d;
  }
  // 藍線
  if (z >= 185 && z <= 1135) {
    const dx = Math.abs(x - blueCenter(z)) - blueHalfWidth(z);
    const dz = Math.max(200 - z, z - 1120, 0);
    const d = dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
    if (d < minD) minD = d;
  }
  // 綠線
  if (z >= 485 && z <= 1155) {
    const dx = Math.abs(x - greenCenter(z)) - greenHalfWidth(z);
    const dz = Math.max(500 - z, z - 1140, 0);
    const d = dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
    if (d < minD) minD = d;
  }
  // 山腳平緩緩衝廣場（z ∈ [1095, 1215], |x| <= 38）
  {
    const dx = Math.abs(x) - 38;
    const dz = Math.max(1095 - z, z - 1215, 0);
    const d = dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
    if (d < minD) minD = d;
  }

  return minD;
}

/** 連續可微高度場 H(x, z) */
function heightAt(x: number, z: number): number {
  const eBlue = elevBlue(z);
  const eBlack = elevBlack(z);
  const eGreen = elevGreen(z);

  // 1) 藍線（西側）與黑線（中央偏東）之間的橫向平滑混合（z < 625 時有效）
  //    起點嚴格位於藍線東緣以外（保證藍線內 wBlack === 0），使用 C^2 smootherstep 確保法線連續
  const bxEdge = blueCenter(z) + blueHalfWidth(z) + 1.0;
  const kxEdge = blackCenter(z) - blackHalfWidth(z) - 1.0;
  const bkSpan = Math.max(24.0, kxEdge - bxEdge);
  const blackActive = 1 - smootherstep(540, 625, z);
  const wBlack = smootherstep(bxEdge, bxEdge + bkSpan, x) * blackActive;
  const eWestCenter = eBlue + (eBlack - eBlue) * wBlack;

  // 2) 西／中主體與東側綠線之間的橫向平滑混合
  //    起點隨 blackActive 平滑從黑線東緣退回藍線東緣，避免 z=630 處法線跳動
  const blackEast = blackCenter(z) + blackHalfWidth(z);
  const blueEast = blueCenter(z) + blueHalfWidth(z);
  const westLimit = blueEast + Math.max(0, blackEast - blueEast) * blackActive + 1.0;
  const greenInner = greenCenter(z) - greenHalfWidth(z) - 1.0;
  const bgSpan = Math.max(18.0, greenInner - westLimit);
  const greenActive = smootherstep(340, 495, z) * (1 - smootherstep(1060, 1110, z));
  const wGreen = smootherstep(westLimit, westLimit + bgSpan, x) * greenActive;

  let h = eWestCenter + (eGreen - eWestCenter) * wGreen;

  // 3) 雪道外自然山體起伏與山谷兩側緩升山壁（雪道內部 d <= 2m 影響嚴格為 0）
  const d = signedDistToGroomed(x, z);
  if (d > 2.0) {
    const offMask = smootherstep(2.0, 26.0, d);
    const excess = d - 2.0;
    const valleyWall = (excess * excess * 0.0085) / (1 + excess * 0.018);
    const undulation =
      (Math.sin(x * 0.032 + z * 0.017 + 0.8) +
        0.55 * Math.cos(x * 0.058 - z * 0.031 + 1.9) +
        0.25 * Math.sin(x * 0.11 + z * 0.07)) *
      1.7;
    h += offMask * (valleyWall + undulation);
  }

  return h;
}

/* ───────────────────────── 4. 安全網邊界與雪道判定 ───────────────────────── */

/** 計算該 z 處雪場西側與東側防撞安全網的 X 座標（距最外側雪道邊緣至少 8m） */
export function safetyFenceBoundsAtZ(z: number): { westX: number; eastX: number } {
  const bWest = blueCenter(z) - blueHalfWidth(z) - 10;
  const kWest = blackCenter(z) - blackHalfWidth(z) - 10;
  const kEast = blackCenter(z) + blackHalfWidth(z) + 10;
  const bEast = blueCenter(z) + blueHalfWidth(z) + 10;
  const gEast = greenCenter(z) + greenHalfWidth(z) + 10;

  // 平滑展開西界（z=140..200 納入藍線）與東界（z=430..500 納入綠線）
  const blueIn = smootherstep(140, 200, z);
  const greenIn = smootherstep(430, 500, z);
  const plazaIn = smootherstep(1060, 1110, z);

  let westX = kWest * (1 - blueIn) + Math.min(kWest, bWest) * blueIn;
  if (z > 680) {
    const kOut = smootherstep(660, 720, z);
    westX = westX * (1 - kOut) + bWest * kOut;
  }
  westX = westX * (1 - plazaIn) + Math.min(westX, -48) * plazaIn;

  const upperEast = z < 660 ? Math.max(kEast, bEast) : bEast;
  let eastX = upperEast * (1 - greenIn) + Math.max(upperEast, gEast) * greenIn;
  eastX = eastX * (1 - plazaIn) + Math.max(eastX, 48) * plazaIn;

  return { westX, eastX };
}

function classifyTrailAndGroomed(x: number, z: number): { trail: TrailId; groomed: number } {
  let bestTrail: TrailId = 'offpiste';
  let bestDist = 1e9;
  let maxGroomed = 0;

  for (let i = 0; i < TRAIL_PATHS.length; i++) {
    const tr = TRAIL_PATHS[i];
    if (z < tr.zStart - 6 || z > tr.zEnd + 6) continue;
    const dx = Math.abs(x - tr.centerAtZ(z)) - tr.halfWidthAtZ(z);
    const dz = Math.max(tr.zStart - z, z - tr.zEnd, 0);
    const dist = dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);

    const g = dist <= 0 ? 1 : dist >= 4 ? 0 : 1 - smootherstep(0, 4, dist);
    if (g > maxGroomed) maxGroomed = g;

    if (dist <= 0 && dist < bestDist) {
      bestDist = dist;
      bestTrail = tr.id;
    }
  }

  // 山腳緩衝廣場（z ∈ [1100, 1215], |x| <= 38）
  if (z >= 1094 && z <= 1221) {
    const dx = Math.abs(x) - 38;
    const dz = Math.max(1100 - z, z - 1215, 0);
    const dist = dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz);
    const g = dist <= 0 ? 1 : dist >= 4 ? 0 : 1 - smootherstep(0, 4, dist);
    if (g > maxGroomed) maxGroomed = g;
    if (dist <= 0 && bestTrail === 'offpiste') {
      bestTrail = x >= 0 ? 'green' : 'blue';
    }
  }

  return { trail: bestTrail, groomed: maxGroomed };
}

/** 計算各出發點的初始朝向（沿雪道切線） */
function trailHeadingAtZ(centerFn: (z: number) => number, z: number): number {
  const dx = (centerFn(z + 2) - centerFn(z - 2)) / 4;
  // SPEC §5.1：headingDeg > 0 朝 -X（本人右），fwdHoriz = [-sin(h), 0, cos(h)]
  return Math.atan2(-dx, 1) * RAD2DEG;
}

/* ───────────────────────── 5. 公開工廠 ───────────────────────── */

export function createResortTerrain(): TerrainQuery {
  const spawns: readonly SpawnPoint[] = [
    {
      id: 'summit',
      name: '山頂出發台',
      trail: 'black',
      subtitle: '銀峰黑線起點・俯瞰全山',
      x: blackCenter(24),
      z: 24,
      headingDeg: trailHeadingAtZ(blackCenter, 24),
    },
    {
      id: 'black_top',
      name: '銀峰陡坡口',
      trail: 'black',
      subtitle: '黑線主陡坡・高落差刻滑',
      x: blackCenter(160),
      z: 160,
      headingDeg: trailHeadingAtZ(blackCenter, 160),
    },
    {
      id: 'mid_blue',
      name: '半山全景台',
      trail: 'blue',
      subtitle: '全景藍線起點・寬大流暢彎',
      x: blueCenter(250),
      z: 250,
      headingDeg: trailHeadingAtZ(blueCenter, 250),
    },
    {
      id: 'green_top',
      name: '翡翠初學區',
      trail: 'green',
      subtitle: '翡翠綠線起點・寬闊緩坡',
      x: greenCenter(535),
      z: 535,
      headingDeg: trailHeadingAtZ(greenCenter, 535),
    },
  ];

  const bounds = { minX: -180, maxX: 180, minZ: -40, maxZ: 1240 };

  function sample(x: number, z: number): TerrainSample {
    const height = heightAt(x, z);
    const hx = (heightAt(x + EPS, z) - heightAt(x - EPS, z)) / (2 * EPS);
    const hz = (heightAt(x, z + EPS) - heightAt(x, z - EPS)) / (2 * EPS);

    // 向上單位法線 N = normalize([-hx, 1, -hz])
    const invLen = 1 / Math.hypot(hx, 1, hz);
    const nx = -hx * invLen;
    const ny = invLen;
    const nz = -hz * invLen;
    const normal: V3 = [nx, ny, nz];

    const slopeDeg = Math.atan(Math.hypot(hx, hz)) * RAD2DEG;

    // 沿坡面最陡下降方向 fallLine = normalize([nx*ny, ny*ny - 1, nz*ny])
    const fx = nx * ny;
    const fy = ny * ny - 1;
    const fz = nz * ny;
    const fLen = Math.hypot(fx, fy, fz);
    const fallLine: V3 = fLen > 1e-6 ? [fx / fLen, fy / fLen, fz / fLen] : [0, 0, 1];

    const { trail, groomed } = classifyTrailAndGroomed(x, z);

    // 安全網距離（正值 = 網內安全距離，負值 = 越界）
    const { westX, eastX } = safetyFenceBoundsAtZ(z);
    const marginX = Math.min(x - westX, eastX - x);
    const marginZ = Math.min(z - -16, 1220 - z);
    const boundaryMargin = Math.min(marginX, marginZ);

    return {
      height,
      normal,
      slopeDeg,
      fallLine,
      trail,
      groomed,
      boundaryMargin,
    };
  }

  return {
    resortId: 'classic',
    resortName: '經典雪場',
    sample,
    spawns,
    bounds,
  };
}
