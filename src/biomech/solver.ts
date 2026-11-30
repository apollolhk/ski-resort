/**
 * 即時連續生物力學求解器（純 TypeScript，不依賴 three 或 DOM）。
 * 移植自 ski-lab/v2/src/biomech.ts 的解析式兩段 IK，改由連續物理狀態 SkierPhysicsState 直接驅動。
 *
 * 座標（BodyPose Space）：x＝本人右，y＝垂直雪面向上，z＝板尖方向，單位公尺；角度單位度。
 * 嚴格不變量：|hip - knee| = 0.44m、|knee - ankle| = 0.43m（±1mm），六區足壓加總 = leg.load，
 * 外側膝內偏 <= 0.055m（ACL 安全），所有狀態（含 fallen）座標皆為有限值。
 */
import {
  edgeContact,
  type BodyPose,
  type ControlCue,
  type FootPressure,
  type LegPose,
  type SkierPhysicsState,
  type V3,
} from '../core/types';

export { edgeContact };

// ───────────────────────── 常數 ─────────────────────────
const DEG = Math.PI / 180;
const THIGH = 0.44;
const SHANK = 0.43;
const UPPER_ARM = 0.29;
const FOREARM = 0.26;
const POLE = 1.2;
const ANKLE_HEIGHT = 0.1;
const PELVIS_WIDTH = 0.18;
const SHOULDER_WIDTH = 0.38;
const STANCE_HALF = 0.13;
const STANCE_WIDEN_PER_DEG = 0.0009;
const WEDGE_SPREAD = 0.78;
const SKI_HALF_WIDTH = 0.05;
const BINDING_STACK = 0.04;
const FOOT_TOE = 0.16;
const FOOT_HEEL = 0.13;
const IK_MARGIN = 0.002;
const MAX_LEG = THIGH + SHANK - 2 * IK_MARGIN;
const MAX_KNEE_INWARD = 0.1;
const MAX_KNEE_INWARD_OUTSIDE = 0.055;
const MAX_PELVIS_TILT = 20;
const STANCE_SHIFT = 0.08;
const STANCE_TILT = 5;
const FEET_OUT_PER_DEG = 0.0052;
const STANDING = { ankle: 22, knee: 48, spine: 36 };
const UPPER_BODY_LEAN = 0.6;

// ───────────────────────── 向量工具 ─────────────────────────
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3, fallback: V3 = [0, 0, 1]): V3 => {
  const l = len(a);
  return l > 1e-9 ? mul(a, 1 / l) : fallback;
};
const fin = (v: number, d = 0) => (Number.isFinite(v) ? v : d);
const smooth = (x: number) => {
  const c = clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
};
const lerp = (a: number, b: number, w: number) => a + (b - a) * w;
const lerp3 = (a: V3, b: V3, w: number): V3 => [
  lerp(a[0], b[0], w),
  lerp(a[1], b[1], w),
  lerp(a[2], b[2], w),
];
const wrapAngle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

// ───────────────────────── 兩段解析式 IK ─────────────────────────
interface Chain {
  root: V3;
  end: V3;
  u: V3;
  d: number;
  along: number;
  radius: number;
}

function chain(root: V3, end: V3, a: number, b: number, moveRoot: boolean): Chain {
  const raw = sub(end, root);
  let d = len(raw);
  const u = unit(raw, [0, -1, 0]);
  const maxD = a + b - IK_MARGIN;
  const minD = Math.abs(a - b) + 0.03;
  if (d > maxD || d < minD) {
    d = clamp(d, minD, maxD);
    if (moveRoot) root = sub(end, mul(u, d));
    else end = add(root, mul(u, d));
  }
  const along = (a * a + d * d - b * b) / (2 * d);
  const radius = Math.sqrt(Math.max(0, a * a - along * along));
  return { root, end, u, d, along, radius };
}

const jointAt = (c: Chain, w: V3): V3 => add(add(c.root, mul(c.u, c.along)), mul(w, c.radius));

function perpTo(u: V3, pole: V3): V3 {
  const p = sub(pole, mul(u, dot(pole, u)));
  if (len(p) > 1e-6) return unit(p);
  const alt: V3 = Math.abs(u[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
  return unit(sub(alt, mul(u, dot(alt, u))));
}

function solveKnee(
  c: Chain,
  poleYawDeg: number,
  shiftX: number,
  maxInward: number,
): { knee: V3; offsetX: number } {
  const yaw = poleYawDeg * DEG;
  const e1 = perpTo(c.u, [Math.sin(yaw), 0, Math.cos(yaw)]);
  const e2 = unit(cross(c.u, e1));
  const dy = c.end[1] - c.root[1];
  const slope = Math.abs(dy) > 1e-6 ? (c.end[0] - c.root[0]) / dy : 0;
  const c1 = e1[0] - slope * e1[1];
  const c2 = e2[0] - slope * e2[1];
  const amp = c.radius * Math.hypot(c1, c2);
  const neutral = c.radius * c1;
  let phi = 0;
  if (amp > 1e-9) {
    const wanted = clamp(neutral + shiftX, -maxInward, maxInward);
    const ratio = 0.9 * Math.tanh(wanted / amp / 0.9);
    const theta = Math.atan2(c2, c1);
    const span = Math.acos(clamp(ratio, -1, 1));
    const a = wrapAngle(theta + span);
    const b = wrapAngle(theta - span);
    phi = Math.abs(a) <= Math.abs(b) ? a : b;
  }
  const w = add(mul(e1, Math.cos(phi)), mul(e2, Math.sin(phi)));
  const knee = jointAt(c, w);
  const lineX = c.root[0] + slope * (knee[1] - c.root[1]);
  return { knee, offsetX: knee[0] - lineX };
}

// ───────────────────────── 雪板姿態 ─────────────────────────
interface Ski {
  center: V3;
  ankle: V3;
  toe: V3;
  heel: V3;
  fwd: V3;
  normal: V3;
  lateral: V3;
}

function skiPose(baseX: number, rollDeg: number, yawDeg: number, lift: number): Ski {
  const r = clamp(rollDeg, -60, 60) * DEG;
  const y = yawDeg * DEG;
  const fwd: V3 = [Math.sin(y), 0, Math.cos(y)];
  const lateral: V3 = [Math.cos(y), 0, -Math.sin(y)];
  const normal: V3 = add(mul(lateral, Math.sin(r)), [0, Math.cos(r), 0]);
  const shift = Math.sign(r) * SKI_HALF_WIDTH * (1 - Math.cos(Math.abs(r)));
  const baseCenter: V3 = add(
    [baseX, SKI_HALF_WIDTH * Math.sin(Math.abs(r)) + lift, 0],
    mul(lateral, shift),
  );
  const center = add(baseCenter, mul(normal, BINDING_STACK));
  return {
    center,
    ankle: add(center, mul(normal, ANKLE_HEIGHT)),
    toe: add(center, mul(fwd, FOOT_TOE)),
    heel: sub(center, mul(fwd, FOOT_HEEL)),
    fwd,
    normal,
    lateral,
  };
}

function sidestepState(phase01: number) {
  const STEP = 0.22;
  const u = ((phase01 % 1) + 1) % 1;
  const upper = u < 0.5;
  const w = upper ? u * 2 : (u - 0.5) * 2;
  const weight = 1 - smooth(w / 0.15) * (1 - smooth((w - 0.85) / 0.15));
  const move = smooth((w - 0.15) / 0.7);
  const lift = 0.12 * Math.sin(Math.PI * clamp((w - 0.15) / 0.7, 0, 1));
  const a = upper ? move : 1;
  const b = upper ? 0 : move;
  const shift = (STEP / 2) * (a - b);
  return {
    weightL: upper ? weight : 1,
    weightR: upper ? 1 : weight,
    liftL: upper ? lift : 0,
    liftR: upper ? 0 : lift,
    shiftL: -shift,
    shiftR: shift,
  };
}

// ───────────────────────── 足底六區壓力 ─────────────────────────
function footPressure(load: number, flow: number, inner: number): FootPressure {
  if (load <= 1e-12) {
    return { bigToe: 0, ballInner: 0, ballOuter: 0, archOuter: 0, heelInner: 0, heelOuter: 0 };
  }
  const ARCH = 0.1;
  const fl = clamp(flow, -1, 1);
  // fl > 0 前壓靴舌 → 前腳掌比例升至 0.67；fl < 0 後座 → 前腳掌降至 0.23、腳跟升至 0.67
  const F = 0.45 + 0.22 * fl;
  const H = 0.9 - F;
  const innerShare = clamp(0.5 + ARCH / (2 * F), 0.15, 0.85);
  const mi = 1 + 0.6 * inner;
  const mo = 1 - 0.6 * inner;
  const raw = {
    bigToe: F * innerShare * 0.42 * mi,
    ballInner: F * innerShare * 0.58 * mi,
    ballOuter: F * (1 - innerShare) * mo,
    archOuter: ARCH * mo,
    heelInner: H * 0.5 * mi,
    heelOuter: H * 0.5 * mo,
  };
  const total =
    raw.bigToe +
    raw.ballInner +
    raw.ballOuter +
    raw.archOuter +
    raw.heelInner +
    raw.heelOuter;
  const k = load / total;
  return {
    bigToe: raw.bigToe * k,
    ballInner: raw.ballInner * k,
    ballOuter: raw.ballOuter * k,
    archOuter: raw.archOuter * k,
    heelInner: raw.heelInner * k,
    heelOuter: raw.heelOuter * k,
  };
}

const ZONE_POS: Record<keyof FootPressure, [number, number]> = {
  bigToe: [0.12, 0.025],
  ballInner: [0.07, 0.03],
  ballOuter: [0.07, -0.03],
  archOuter: [-0.01, -0.03],
  heelInner: [-0.1, 0.02],
  heelOuter: [-0.1, -0.02],
};

// ───────────────────────── 主函式：poseFromPhysics ─────────────────────────
export function poseFromPhysics(state: SkierPhysicsState): BodyPose {
  const t = fin(state.time);
  const mode = state.technique;
  const rollL = fin(state.leftSki.rollDeg);
  const rollR = fin(state.rightSki.rollDeg);
  const yawL = fin(state.leftSki.yawDeg);
  const yawR = fin(state.rightSki.yawDeg);
  const dir = state.turnDir;
  const wedge = fin(state.wedgeDeg);
  const flex = clamp(fin(state.flexionLevel), -1, 1);
  const foreAft = clamp(fin(state.foreAft), -1, 1);
  const latCom = clamp(fin(state.lateralCom), -1, 1);
  const speedMs = Math.max(0, fin(state.speedMs));
  const fallen = Boolean(state.fallen);

  const loadL0 = clamp(fin(state.leftSki.loadShare, 0.5), 0, 1);
  const loadR0 = clamp(fin(state.rightSki.loadShare, 0.5), 0, 1);
  const loadSum0 = loadL0 + loadR0;
  const normL0 = loadSum0 > 1e-6 ? loadL0 / loadSum0 : 0.5;
  const normR0 = loadSum0 > 1e-6 ? loadR0 / loadSum0 : 0.5;

  const stanceDiff = mode === 'stance' ? normL0 - normR0 : 0;
  const edgeW = Math.abs(rollL) * normL0 + Math.abs(rollR) * normR0;

  // 1. 內傾與反弓分解
  const speedScale = 0.4 + 0.6 * clamp((speedMs - 2) / 14, 0, 1);
  const inclShare = 0.65 * speedScale;
  const inclination = fallen
    ? (dir !== 0 ? dir : 1) * 44
    : inclShare * edgeW * dir;
  const angulation = fallen ? 10 : (1 - inclShare) * edgeW;

  // 2. 屈伸（直接由 state.flexionLevel 與彎中離心壓縮驅動）
  const centrifugalKnee = clamp((fin(state.normalG, 1) - 1) * 26, -12, 18);
  const modeOffset =
    -6 * (wedge / 40) +
    (mode === 'carving' ? 6 : 0) +
    (mode === 'hockeyStop' ? 10 : 0) +
    (fallen ? 34 : 0);
  const kneeMean = clamp(
    STANDING.knee + flex * 28 + centrifugalKnee + modeOffset,
    14,
    88,
  );
  const ankleMean = clamp(STANDING.ankle + 0.3 * (kneeMean - STANDING.knee) + foreAft * 6, 8, 42);
  const spineLean = clamp(
    STANDING.spine + 0.2 * (kneeMean - STANDING.knee) + foreAft * 8 + (fallen ? 18 : 0),
    14,
    58,
  );

  // 3. 腳位與雪板姿態
  const step =
    mode === 'sidestep'
      ? sidestepState(t * 0.55)
      : { weightL: 1, weightR: 1, liftL: 0, liftR: 0, shiftL: 0, shiftR: 0 };

  const feetOut = fallen
    ? -(dir !== 0 ? dir : 1) * 0.22
    : -dir * Math.min(edgeW, 50) * FEET_OUT_PER_DEG * speedScale;
  const widen = Math.min(edgeW, 36) * STANCE_WIDEN_PER_DEG * Math.abs(dir);
  const baseXL =
    feetOut - (STANCE_HALF + widen + WEDGE_SPREAD * Math.sin(Math.abs(yawL) * DEG)) + step.shiftL;
  const baseXR =
    feetOut + STANCE_HALF + widen + WEDGE_SPREAD * Math.sin(Math.abs(yawR) * DEG) + step.shiftR;
  const skiL = skiPose(baseXL, rollL, yawL, step.liftL);
  const skiR = skiPose(baseXR, rollR, yawR, step.liftR);

  // 承重（側步時抬腳 load 歸零）
  const rawL = loadL0 * step.weightL;
  const rawR = loadR0 * step.weightR;
  const rawSum = rawL + rawR;
  const wSum = step.weightL + step.weightR;
  const loadL = rawSum > 1e-12 ? (rawL / rawSum) * loadSum0 : (step.weightL / wSum) * loadSum0;
  const loadR = rawSum > 1e-12 ? (rawR / rawSum) * loadSum0 : (step.weightR / wSum) * loadSum0;

  // 4. 骨盆（剛體兩髖距固定 0.18m，二分法求骨盆高度，fallen 時貼近雪面但保持骨長不變）
  const torsoRel = fin(state.torsoRelDeg);
  const pelvisYaw = 0.3 * torsoRel;
  const psi = pelvisYaw * DEG;
  const pelvisX = fallen
    ? (dir !== 0 ? dir : 1) * 0.28
    : latCom * 0.26 - stanceDiff * STANCE_SHIFT;

  const meanLen = Math.sqrt(
    THIGH * THIGH + SHANK * SHANK + 2 * THIGH * SHANK * Math.cos(kneeMean * DEG),
  );
  const maxTilt = fallen ? 40 : MAX_PELVIS_TILT;
  const tiltMag = Math.min(1.15 * Math.abs(inclination), Math.abs(inclination) + 4, maxTilt);
  const pelvisSide = clamp(
    Math.sign(inclination) * tiltMag + stanceDiff * STANCE_TILT,
    -maxTilt,
    maxTilt,
  );
  const sideRad = pelvisSide * DEG;
  const rightAxis: V3 = [
    Math.cos(psi) * Math.cos(sideRad),
    -Math.sin(sideRad),
    -Math.sin(psi) * Math.cos(sideRad),
  ];

  const kneeA = kneeMean * DEG;
  const ankA = Math.max(8, ankleMean) * DEG;
  // state.foreAft 直接驅動骨盆前後位置（W 前壓、S 後座）
  const pelvisZ =
    (skiL.ankle[2] + skiR.ankle[2]) / 2 +
    SHANK * Math.sin(ankA) -
    THIGH * Math.sin(kneeA - ankA) +
    foreAft * 0.085;

  const hipAt = (py: number, sign: number): V3 => [
    pelvisX + sign * (PELVIS_WIDTH / 2) * rightAxis[0],
    py + sign * (PELVIS_WIDTH / 2) * rightAxis[1],
    pelvisZ + sign * (PELVIS_WIDTH / 2) * rightAxis[2],
  ];

  const lengths = (py: number): [number, number] => {
    const hl = hipAt(py, -1);
    const hr = hipAt(py, 1);
    return [
      Math.hypot(hl[0] - skiL.ankle[0], hl[1] - (skiL.ankle[1] - step.liftL), hl[2] - skiL.ankle[2]),
      Math.hypot(hr[0] - skiR.ankle[0], hr[1] - (skiR.ankle[1] - step.liftR), hr[2] - skiR.ankle[2]),
    ];
  };

  let lo = fallen ? 0.12 : 0.0;
  let hi = fallen ? 0.55 : 1.4;
  for (let i = 0; i < 50; i++) {
    const m = (lo + hi) / 2;
    const [a, b] = lengths(m);
    if ((a + b) / 2 > meanLen || Math.max(a, b) > MAX_LEG) hi = m;
    else lo = m;
  }
  const pelvisY = lo;
  const hipL = hipAt(pelvisY, -1);
  const hipR = hipAt(pelvisY, 1);

  // 5. 大腿內旋與兩腿 IK
  const steerActivity = clamp(Math.abs(fin(state.yawRateDeg)) / 45, 0, 1);
  const turnTwist = (side: 'left' | 'right') =>
    state.outsideFoot === 'none'
      ? 0
      : (state.outsideFoot === side ? 1 : -1) * 14 * steerActivity;

  const makeLeg = (side: 'left' | 'right'): LegPose => {
    const left = side === 'left';
    const mid = left ? 1 : -1;
    const ski = left ? skiL : skiR;
    const roll = left ? rollL : rollR;
    const yaw = left ? yawL : yawR;
    const load = left ? loadL : loadR;
    const lifted = left ? step.liftL > 0 : step.liftR > 0;
    const contact = left ? state.leftSki.contact : state.rightSki.contact;
    const hip0: V3 = left ? hipL : hipR;
    const innerRoll = mid * roll;

    const wedgePart = Math.abs(yaw);
    const twist = turnTwist(side);
    const femurRotation = wedgePart + twist;
    const poleYaw = yaw + mid * twist;

    const shiftX = Math.sign(roll) * MAX_KNEE_INWARD * Math.min(1, Math.abs(roll) / 40);
    const maxInward =
      state.outsideFoot === side || (state.outsideFoot === 'none' && contact === 'inner')
        ? MAX_KNEE_INWARD_OUTSIDE
        : MAX_KNEE_INWARD;

    const c = chain(hip0, ski.ankle, THIGH, SHANK, true);
    const { knee, offsetX } = solveKnee(c, poleYaw, shiftX, maxInward);
    const hip = c.root;
    const ankle = c.end;

    const thigh = sub(knee, hip);
    const shinUp = sub(knee, ankle);
    const kneeInterior = Math.acos(
      clamp(dot(unit(sub(hip, knee)), unit(sub(ankle, knee))), -1, 1),
    );
    const kneeFlexion = 180 - kneeInterior / DEG;
    const ankleFlexion = Math.atan2(dot(shinUp, ski.fwd), dot(shinUp, ski.normal)) / DEG;
    const hipFlexion = Math.atan2(thigh[2], -thigh[1]) / DEG + spineLean;
    const hipAbduction = Math.atan2(-mid * thigh[0], -thigh[1]) / DEG;

    const innerAmount = clamp(innerRoll / 25, -1, 1);
    const pressure = footPressure(load, foreAft, innerAmount);
    const shinBase = clamp(((ankleFlexion - 4) / 34) * 0.4 + 0.25 * Math.max(0, foreAft), 0, 1);
    const shinPressure = lifted || load <= 1e-12 ? 0 : clamp(shinBase * 2 * load, 0, 1);

    return {
      hip,
      knee,
      ankle,
      toe: ski.toe,
      heel: ski.heel,
      skiCenter: ski.center,
      skiRoll: roll,
      skiYaw: yaw,
      hipFlexion,
      hipAbduction,
      femurRotation,
      kneeFlexion,
      kneeInward: mid * offsetX,
      ankleFlexion,
      ankleTilt: innerRoll,
      shinPressure,
      legLength: c.d,
      load,
      edge: contact,
      pressure,
    };
  };

  const left = makeLeg('left');
  const right = makeLeg('right');

  const pelvis: V3 = mul(add(left.hip, right.hip), 0.5);
  const pelvisTilt: V3 = [0.5 * spineLean, pelvisSide, pelvisYaw];

  // 6. 上身、手臂與點杖
  const rho = fallen
    ? (dir !== 0 ? dir : 1) * 62 * DEG
    : inclination * UPPER_BODY_LEAN * DEG;
  const pitch = spineLean * DEG;
  const spine: V3 = [
    Math.sin(rho),
    Math.cos(rho) * Math.cos(pitch),
    Math.cos(rho) * Math.sin(pitch),
  ];
  const torsoYawRad = torsoRel * DEG;
  const fwd0: V3 = [Math.sin(torsoYawRad), 0, Math.cos(torsoYawRad)];
  const chestFwd = unit(sub(fwd0, mul(spine, dot(fwd0, spine))));
  const chestRight = unit(cross(spine, chestFwd));
  const chest = add(pelvis, mul(spine, 0.3));
  const neck = add(pelvis, mul(spine, 0.5));
  const shoulderBase = add(pelvis, mul(spine, 0.46));
  const shoulderL = sub(shoulderBase, mul(chestRight, SHOULDER_WIDTH / 2));
  const shoulderR = add(shoulderBase, mul(chestRight, SHOULDER_WIDTH / 2));
  const headDir: V3 = [
    Math.sin(rho * 0.3),
    Math.cos(rho * 0.3) * Math.cos(pitch * 0.3),
    Math.cos(rho * 0.3) * Math.sin(pitch * 0.3),
  ];
  const head = add(neck, mul(headDir, 0.17));

  const plantProg = clamp(fin(state.polePlantProgress), 0, 1);
  const plantEnvelope = Math.sin(Math.PI * plantProg);
  const isDoublePoling = mode === 'poling';
  const poleTouch: BodyPose['poleTouch'] =
    !fallen && state.polePlantSide !== 'none' && plantProg >= 0.45 ? state.polePlantSide : 'none';

  const trunkUp: V3 = [Math.sin(rho), Math.cos(rho), 0];
  const handFwd = unit(sub(fwd0, mul(trunkUp, dot(fwd0, trunkUp))));

  const makeArm = (side: 'left' | 'right') => {
    const isL = side === 'left';
    const shoulder = isL ? shoulderL : shoulderR;
    const outward = isL ? mul(chestRight, -1) : chestRight;
    const w = fallen
      ? 0
      : isDoublePoling
        ? plantEnvelope
        : state.polePlantSide === side
          ? plantEnvelope
          : 0;

    const rest = add(
      add(add(shoulder, mul(handFwd, 0.27)), mul(trunkUp, -0.3)),
      mul(outward, 0.1),
    );
    const target = add(rest, add(mul(trunkUp, -0.05 * w), mul(handFwd, 0.14 * w)));
    const c = chain(shoulder, target, UPPER_ARM, FOREARM, false);
    const elbow = jointAt(
      c,
      perpTo(c.u, add(add(mul(outward, 0.75), mul(trunkUp, -0.6)), mul(handFwd, -0.25))),
    );
    const hand = c.end;

    const tipY = lerp(0.12, 0, w);
    const vy = -clamp((hand[1] - tipY) / POLE, 0, 1);
    const horizontal = unit(
      lerp3([outward[0] * 0.35, 0, -1], [outward[0] * 0.5, 0, 0.8], w),
      [0, 0, -1],
    );
    const k = Math.sqrt(Math.max(0, 1 - vy * vy));
    const dirPole: V3 = [horizontal[0] * k, vy, horizontal[2] * k];
    return { elbow, hand, tip: add(hand, mul(dirPole, POLE)) };
  };

  const armL = makeArm('left');
  const armR = makeArm('right');

  // 7. 質心（COM）與足底壓力中心（COP）
  const comMid = add(pelvis, mul(sub(chest, pelvis), 0.3));
  const com: V3 = [pelvisX, comMid[1], comMid[2]];

  let cx = 0;
  let cz = 0;
  let cw = 0;
  for (const [leg, ski, mid] of [
    [left, skiL, 1],
    [right, skiR, -1],
  ] as const) {
    for (const key of Object.keys(ZONE_POS) as (keyof FootPressure)[]) {
      const v = leg.pressure[key];
      const [fw, inn] = ZONE_POS[key];
      cx += v * (ski.center[0] + ski.fwd[0] * fw + ski.lateral[0] * mid * inn);
      cz += v * (ski.center[2] + ski.fwd[2] * fw + ski.lateral[2] * mid * inn);
      cw += v;
    }
  }
  const cop: V3 = cw > 1e-9 ? [cx / cw, 0, cz / cw] : [pelvis[0], 0, pelvis[2]];

  return {
    t,
    mode,
    pelvis,
    pelvisTilt,
    chest,
    neck,
    head,
    torsoYaw: torsoRel,
    spineLean,
    inclination,
    angulation,
    shoulderL,
    shoulderR,
    elbowL: armL.elbow,
    elbowR: armR.elbow,
    handL: armL.hand,
    handR: armR.hand,
    poleTipL: armL.tip,
    poleTipR: armR.tip,
    poleTouch,
    com,
    cop,
    left,
    right,
  };
}

// ───────────────────────── 動作要領提示：cuesFromPhysics ─────────────────────────
export function cuesFromPhysics(state: SkierPhysicsState, pose: BodyPose): ControlCue[] {
  const sideLabel = (s: 'left' | 'right') => (s === 'left' ? '左' : '右');
  const out = state.outsideFoot === 'none' ? '' : sideLabel(state.outsideFoot);
  const outFoot = out ? `${out}腳` : '雙腳';
  const turnWord = state.turnDir > 0 ? '右' : state.turnDir < 0 ? '左' : '';
  const lifted =
    pose.left.load < 1e-4 && pose.right.load > 0
      ? '左'
      : pose.right.load < 1e-4 && pose.left.load > 0
        ? '右'
        : '';

  let foot: string;
  let ankle: string;
  let knee: string;
  let hip: string;
  let upper: string;

  switch (state.technique) {
    case 'fallen':
      foot = '先讓雙板停穩，不要強行扭轉雪靴';
      ankle = '放鬆腳踝，等待身體完全靜止';
      knee = '收攏雙膝準備起身，按 R 鍵回到雪道';
      hip = '重心先坐穩，再將雙板擺橫於坡面';
      upper = '雙手撐起上身，按 R 鍵恢復滑行';
      break;

    case 'sidestep':
      foot = lifted
        ? `${lifted}腳抬離雪面，落下時立好上坡刃再承重`
        : '雙腳踩穩上坡刃，準備抬起上坡側的腳';
      ankle = '腳踝保持彎曲，讓板刃朝上坡確實咬雪';
      knee = '雙膝微彎保持彈性，支撐腳穩定承重';
      hip = lifted ? '髖部穩住，將重量先移到支撐腳' : '髖部放鬆居中，逐步往山坡上方移動';
      upper = '上身面向橫坡前方，雙手穩定在身前';
      break;

    case 'poling':
      foot = '雙腳平均踩平雪板，減少多餘立刃阻力';
      ankle = '腳踝微前傾，保持重心順著前進方向';
      knee = '雙膝微彎彈動，配合雙杖向後推雪';
      hip = '髖部隨推杖節奏微向前送';
      upper = '雙手同步點杖後推，平緩雪面穩定加速';
      break;

    case 'hockeyStop':
      foot = '雙腳同步把板刃壓向雪面，腳掌均勻踩穩';
      ankle = '腳踝強力彎曲立刃，透過雪靴把板刃推入雪面';
      knee = '兩膝深彎吸收制動衝擊，對齊腳尖方向';
      hip = '髖部沉低，雙腿俐落帶動雪板橫轉刮雪';
      upper = '上身面向下坡分離，雙手穩穩置於前方';
      break;

    case 'sideslip':
      foot = '雙腳平均踩穩，透過放輕上坡刃控制側滑速度';
      ankle = '微調腳踝傾角即可加減速，隨時準備立刃煞停';
      knee = '膝蓋微彎吸收雪面起伏，保持板身平行';
      hip = '髖部維持在雙腳上方，不要過度倒向山坡';
      upper = '上身面向下坡，雙手向前穩定平衡';
      break;

    case 'snowplow':
      foot = '雙腳內緣均勻壓住靴底，維持對稱八字';
      ankle = '兩腳踝同時立起內刃，小腿輕壓靴舌';
      knee = '雙膝對著腳尖方向，不要過度內夾';
      hip = '髖部居中沉穩，讓雙板內刃均勻刮雪控速';
      upper = '上身挺直微前傾，雙手置於身體前側';
      break;

    case 'wedgeTurn':
      foot = `${outFoot}承重較多，腳掌內緣踩穩靴底`;
      ankle = `腳踝加深${outFoot}內刃，小腿輕壓靴舌`;
      knee = `膝蓋對著腳尖，外側腿撐長、內側腿微收`;
      hip = `髖部帶動大腿轉向${turnWord || '彎內'}，重量穩落${outFoot}`;
      upper = '上身面向下坡分離，雙手穩定在前方';
      break;

    case 'wedgeChristie':
      foot = `重心穩落${outFoot}，內側板順勢收平併攏`;
      ankle = `${outFoot}內刃帶動收彎，內側腳踝順勢翻刃平行`;
      knee = '雙膝同步微彎，出彎時順暢引伸準備下個彎';
      hip = '髖部隨彎形微向彎內傾斜，保持重心居中';
      upper = '上身持續面向下坡，保持上下身分離';
      break;

    case 'carving':
      foot = `${outFoot}紮實承重，前腳掌到足弓穩定咬住側切軌跡`;
      ankle = `腳踝穩定傾倒高立刃，小腿緊壓靴舌不後座`;
      knee = '外側腿撐長支撐離心力，內側膝順勢折入不內夾';
      hip = '髖部向彎內傾倒並折出反弓角度，穩定壓出鐵軌雙痕';
      upper = '上身面向下坡並微反弓，肩膀保持接近水平';
      break;

    case 'parallelTurn':
      foot = `${outFoot}主導承重，雙腳平行同步滑移控速`;
      ankle = `腳踝同向傾倒立刃，小腿維持前壓靴舌`;
      knee = state.normalG < 0.8
        ? '引伸卸重中！膝蓋伸展釋放板刃壓力準備換刃'
        : '膝蓋持續彎曲吸收壓力，外側腿略長於內側腿';
      hip = '髖部保持在腳掌上方，由下肢帶動雪板旋轉';
      upper = '上身面向下坡穩定不動，雙手在前引導節奏';
      break;

    case 'glide':
      foot = '雙腳前後均勻受力，板底平放減少多餘刮雪';
      ankle = '腳踝微彎，小腿輕貼靴舌保持主動姿態';
      knee = '雙膝微彎保持彈性，隨時準備立刃入彎';
      hip = '髖部居中落在腳掌正上方，避免後座';
      upper = '上身穩定微前傾，視線看向前方雪道';
      break;

    case 'stance':
    default:
      foot = '腳掌前後均勻受力，前腳掌到腳跟都踩穩';
      ankle = '腳踝微彎，小腿輕靠靴舌';
      knee = '膝蓋微彎朝向腳尖，不要內夾';
      hip = '髖部微彎，重心留在雙腳中央上方';
      upper = '上身挺直微前傾，雙手放在身體前方';
      break;
  }

  // 即時診斷覆寫特定部位提示（精準對焦玩家當下需要修正的部位）
  if (state.diagnostic.code === 'backseat') {
    ankle = '小腿立刻前壓靴舌！把重心從腳跟移回前腳掌與靴舌';
  } else if (state.diagnostic.code === 'wrong_foot') {
    foot = `立刻把承重移到外側腳（${outFoot}），才能讓雪板咬雪轉彎`;
  } else if (state.diagnostic.code === 'edge_catch_risk') {
    knee = '先引伸站起卸重再換刃，避免高速硬推卡刃';
  }

  if (pose.poleTouch !== 'none' && state.technique !== 'fallen') {
    upper = `${sideLabel(pose.poleTouch)}手點杖，引導上身面向下坡並銜接下一個彎`;
  }

  return [
    { part: 'foot', label: '腳掌', text: foot },
    { part: 'ankle', label: '腳踝', text: ankle },
    { part: 'knee', label: '膝蓋', text: knee },
    { part: 'hip', label: '髖部', text: hip },
    { part: 'upper', label: '上身', text: upper },
  ];
}
