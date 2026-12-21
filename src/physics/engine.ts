/**
 * 即時 60 Hz 雙板物理引擎（純 TypeScript，不依賴 three 或 DOM）。
 *
 * 世界右手座標系（見 SPEC.md §5.1）：
 * - +Y = 鉛直向上，+Z = 下坡主方向（0 = 山頂 → 1200 = 山腳）
 * - 面向 +Z 時：+X = 本人左側，-X = 本人右側
 * - headingDeg = 0 朝 +Z；headingDeg > 0 往本人右轉（fwdHoriz = [-sin h, 0, cos h]）
 * - travelDeg = atan2(-vx, vz) * 180 / PI；skidDeg = wrapDeg(headingDeg - travelDeg)
 */
import type {
  AssistMode,
  SkiEdgeState,
  SkierControlInput,
  SkierPhysicsState,
  SpawnId,
  TerrainQuery,
  TerrainSample,
} from '../core/types';
import { classifyTechniqueAndDiagnostic } from './technique';

const DEG = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;
const GRAVITY = 9.81;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, w: number): number {
  return a + (b - a) * w;
}

function smoothstep(x: number): number {
  const c = clamp(x, 0, 1);
  return c * c * (3 - 2 * c);
}

function wrapDeg(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d <= -180) d += 360;
  return d;
}

function expFollow(current: number, target: number, dt: number, tau: number): number {
  if (tau <= 1e-6) return target;
  return current + (target - current) * (1 - Math.exp(-dt / tau));
}

function contactFromRoll(rollDeg: number, side: 'left' | 'right'): 'flat' | 'inner' | 'outer' {
  if (Math.abs(rollDeg) < 2.0) return 'flat';
  return (side === 'left' ? rollDeg > 0 : rollDeg < 0) ? 'inner' : 'outer';
}

/** 外側板承重對轉向的支撐係數（承重 < 45% 時抓地力急遽流失） */
function outsideSupport(load: number): number {
  if (load >= 0.5) return 0.65 + 0.7 * load;
  return 0.2 + 0.8 * Math.pow(Math.max(0, load - 0.2) / 0.3, 3);
}

export function defaultControlInput(assistMode: AssistMode = 'assisted'): SkierControlInput {
  return {
    edgeInput: 0,
    rotaryInput: 0,
    wedgeTargetDeg: 0,
    flexInput: 0,
    foreAftInput: 0,
    weightBiasInput: 0,
    torsoCounterInput: 0,
    polePlantTrigger: false,
    hockeyBrakeHeld: false,
    assistMode,
  };
}

function makeSkiState(
  rollDeg: number,
  yawDeg: number,
  side: 'left' | 'right',
  loadShare: number,
  skidDeg: number,
  speedMs: number,
): SkiEdgeState {
  const contact = contactFromRoll(rollDeg, side);
  const skiSkid = wrapDeg(skidDeg + yawDeg);
  const carving = Math.abs(rollDeg) >= 18 && Math.abs(skiSkid) < 5.0 && speedMs >= 3.2;
  return {
    rollDeg,
    yawDeg,
    contact,
    loadShare,
    skidDeg: skiSkid,
    carving,
  };
}

export function createInitialPhysicsState(
  terrain: TerrainQuery,
  spawnId?: SpawnId,
): SkierPhysicsState {
  const spawn =
    (spawnId ? terrain.spawns.find((s) => s.id === spawnId) : undefined) ??
    terrain.spawns[0] ?? {
      id: 'green_top' as SpawnId,
      name: '起點',
      trail: 'green' as const,
      subtitle: '',
      x: 0,
      z: 0,
      headingDeg: 0,
    };

  const sample = terrain.sample(spawn.x, spawn.z);
  const input = defaultControlInput('assisted');

  const base: Omit<SkierPhysicsState, 'technique' | 'diagnostic'> = {
    time: 0,
    x: spawn.x,
    z: spawn.z,
    vx: 0,
    vz: 0,
    speedMs: 0,
    headingDeg: wrapDeg(spawn.headingDeg),
    travelDeg: wrapDeg(spawn.headingDeg),
    yawRateDeg: 0,
    skidDeg: 0,
    wedgeDeg: 0,
    recentWedgeMaxDeg: 0,
    flexionLevel: 0,
    normalG: 1,
    foreAft: 0,
    lateralCom: 0,
    torsoRelDeg: 0,
    polePlantSide: 'none',
    polePlantProgress: 0,
    turnDir: 0,
    outsideFoot: 'none',
    leftSki: makeSkiState(0, 0, 'left', 0.5, 0, 0),
    rightSki: makeSkiState(0, 0, 'right', 0.5, 0, 0),
    terrain: sample,
    instability: 0,
    fallen: false,
    fallReason: '',
  };

  const { technique, diagnostic } = classifyTechniqueAndDiagnostic(base, input);
  return { ...base, technique, diagnostic };
}

export function recoverSkier(state: SkierPhysicsState, terrain: TerrainQuery): SkierPhysicsState {
  const x = clamp(state.x, terrain.bounds.minX + 2, terrain.bounds.maxX - 2);
  const z = clamp(state.z, terrain.bounds.minZ + 2, terrain.bounds.maxZ - 2);
  const sample = terrain.sample(x, z);
  const input = defaultControlInput('assisted');

  const base: Omit<SkierPhysicsState, 'technique' | 'diagnostic'> = {
    ...state,
    x,
    z,
    vx: 0,
    vz: 0,
    speedMs: 0,
    headingDeg: 0,
    travelDeg: 0,
    yawRateDeg: 0,
    skidDeg: 0,
    wedgeDeg: 0,
    recentWedgeMaxDeg: 0,
    flexionLevel: 0,
    normalG: 1,
    foreAft: 0,
    lateralCom: 0,
    torsoRelDeg: 0,
    polePlantSide: 'none',
    polePlantProgress: 0,
    turnDir: 0,
    outsideFoot: 'none',
    leftSki: makeSkiState(0, 0, 'left', 0.5, 0, 0),
    rightSki: makeSkiState(0, 0, 'right', 0.5, 0, 0),
    terrain: sample,
    instability: 0,
    fallen: false,
    fallReason: '',
  };

  const { technique, diagnostic } = classifyTechniqueAndDiagnostic(base, input);
  return { ...base, technique, diagnostic };
}

export function stepPhysics(
  state: SkierPhysicsState,
  rawInput: SkierControlInput,
  terrain: TerrainQuery,
  rawDt: number,
): SkierPhysicsState {
  const dt = clamp(Number.isFinite(rawDt) ? rawDt : 1 / 60, 1 / 240, 0.05);
  const input: SkierControlInput = {
    edgeInput: clamp(Number.isFinite(rawInput.edgeInput) ? rawInput.edgeInput : 0, -1, 1),
    rotaryInput: clamp(Number.isFinite(rawInput.rotaryInput) ? rawInput.rotaryInput : 0, -1, 1),
    wedgeTargetDeg: clamp(Number.isFinite(rawInput.wedgeTargetDeg) ? rawInput.wedgeTargetDeg : 0, 0, 40),
    flexInput: clamp(Number.isFinite(rawInput.flexInput) ? rawInput.flexInput : 0, -1, 1),
    foreAftInput: clamp(Number.isFinite(rawInput.foreAftInput) ? rawInput.foreAftInput : 0, -1, 1),
    weightBiasInput: clamp(Number.isFinite(rawInput.weightBiasInput) ? rawInput.weightBiasInput : 0, -1, 1),
    torsoCounterInput: clamp(Number.isFinite(rawInput.torsoCounterInput) ? rawInput.torsoCounterInput : 0, -1, 1),
    polePlantTrigger: Boolean(rawInput.polePlantTrigger),
    hockeyBrakeHeld: Boolean(rawInput.hockeyBrakeHeld),
    assistMode: rawInput.assistMode === 'pro' ? 'pro' : 'assisted',
  };

  const nextTime = state.time + dt;
  const curTerrain = terrain.sample(state.x, state.z);

  // ── 跌倒滑停狀態 ──
  if (state.fallen) {
    const speed0 = Math.hypot(state.vx, state.vz);
    const decel = 6.2;
    const nextSpeed = Math.max(0, speed0 - decel * dt);
    const scale = speed0 > 1e-6 ? nextSpeed / speed0 : 0;
    const vx = state.vx * scale;
    const vz = state.vz * scale;
    const x = clamp(state.x + vx * dt, terrain.bounds.minX, terrain.bounds.maxX);
    const z = clamp(state.z + vz * dt, terrain.bounds.minZ, terrain.bounds.maxZ);
    const nextTerrain = terrain.sample(x, z);

    const base: Omit<SkierPhysicsState, 'technique' | 'diagnostic'> = {
      ...state,
      time: nextTime,
      x,
      z,
      vx,
      vz,
      speedMs: nextSpeed,
      yawRateDeg: 0,
      normalG: expFollow(state.normalG, 1, dt, 0.2),
      polePlantProgress: Math.max(0, state.polePlantProgress - dt / 0.35),
      polePlantSide: state.polePlantProgress - dt / 0.35 > 0.01 ? state.polePlantSide : 'none',
      terrain: nextTerrain,
      fallen: true,
    };
    const { technique, diagnostic } = classifyTechniqueAndDiagnostic(base, input);
    return { ...base, technique, diagnostic };
  }

  // ── 1. 冰球急煞組合鍵映射（自然驅動平行高立刃＋大推板＋沉低重心） ──
  let effEdgeInput = input.edgeInput;
  let effRotaryInput = input.rotaryInput;
  let effWedgeTarget = input.wedgeTargetDeg;
  let effFlexTarget = input.flexInput;

  const currentSpeed = Math.hypot(state.vx, state.vz);
  if (input.hockeyBrakeHeld && currentSpeed > 0.35) {
    const brakeDir =
      Math.abs(input.rotaryInput) > 0.15
        ? Math.sign(input.rotaryInput)
        : Math.abs(input.edgeInput) > 0.15
          ? Math.sign(input.edgeInput)
          : Math.abs(state.skidDeg) > 10
            ? Math.sign(state.skidDeg)
            : 1;
    effWedgeTarget = 0;
    effEdgeInput = brakeDir * Math.max(0.78, Math.abs(input.edgeInput));
    effFlexTarget = Math.max(0.72, input.flexInput);
    // 讓板向快速橫轉至約 72° 滑移角後維持急煞，不會過度旋轉 360°
    const targetSkid = brakeDir * 72;
    const skidErr = wrapDeg(targetSkid - state.skidDeg);
    effRotaryInput = clamp(skidErr / 26, -1.25, 1.25);
  }

  // ── 2. 屈伸與垂直卸重（Up-Unweighting） ──
  const nextFlexion = expFollow(state.flexionLevel, effFlexTarget, dt, 0.12);
  const flexVel = (nextFlexion - state.flexionLevel) / dt; // 負值 = 快速站起引伸
  const slopeRad = curTerrain.slopeDeg * DEG;
  const centripetalG = clamp((currentSpeed * Math.abs(state.yawRateDeg * DEG)) / GRAVITY * 0.42, 0, 0.55);
  const baseG = clamp(Math.cos(slopeRad) + centripetalG, 0.85, 1.6);

  let nextNormalG: number;
  if (flexVel < -0.55) {
    // 由蹲姿快速引伸站起：產生短暫垂直卸重（normalG 降至 ~0.58）
    const unweightTarget = clamp(0.56 + 0.12 * Math.exp((flexVel + 0.55) * 0.4), 0.52, 0.74);
    nextNormalG = expFollow(state.normalG, unweightTarget, dt, 0.045);
  } else if (flexVel > 1.2) {
    // 快速深蹲壓板（短暫增壓）
    nextNormalG = expFollow(state.normalG, clamp(baseG + 0.22, 0.9, 1.65), dt, 0.08);
  } else {
    // 卸重維持 ~0.35s 視窗後平順回到常態 1G
    nextNormalG = expFollow(state.normalG, baseG, dt, 0.34);
  }

  // ── 3. 前後重心與八字張角 ──
  const nextForeAft = expFollow(state.foreAft, input.foreAftInput, dt, 0.14);
  const nextWedgeDeg = clamp(expFollow(state.wedgeDeg, effWedgeTarget, dt, 0.15), 0, 40);
  // 過去 ~1.4s 滑動記憶最大八字角（用於偵測 Wedge Christie 由八字收平行）
  const decayedRecentWedge = state.recentWedgeMaxDeg * Math.exp(-dt / 3.4);
  const nextRecentWedgeMax = Math.max(nextWedgeDeg, decayedRecentWedge);
  const wedgeBlend = smoothstep((nextWedgeDeg - 4) / 6); // 0 = 平行, 1 = 犁式

  // ── 4. 判斷彎向與左右承重分配 ──
  const turnIntent = effEdgeInput + effRotaryInput * 0.55;
  let turnDir: -1 | 0 | 1 = 0;
  if (Math.abs(turnIntent) > 0.08) {
    turnDir = turnIntent > 0 ? 1 : -1;
  } else if (Math.abs(state.yawRateDeg) > 4.5 && currentSpeed > 0.8) {
    turnDir = state.yawRateDeg > 0 ? 1 : -1;
  }
  const outsideFoot: 'left' | 'right' | 'none' =
    turnDir > 0 ? 'left' : turnDir < 0 ? 'right' : 'none';

  let leftLoad: number;
  if (input.assistMode === 'pro') {
    // Pro 模式：完全由玩家 weightBiasInput 決定（<0 左腳，>0 右腳）
    leftLoad = clamp(0.5 - 0.45 * input.weightBiasInput, 0.05, 0.95);
  } else {
    // Assisted 模式：玩家有主動偏置時尊重覆寫，否則自動給外側板 68%..78% 承重
    if (Math.abs(input.weightBiasInput) > 0.08) {
      leftLoad = clamp(0.5 - 0.45 * input.weightBiasInput, 0.05, 0.95);
    } else if (turnDir !== 0) {
      const turnMag = clamp(Math.abs(effEdgeInput) * 0.85 + Math.abs(effRotaryInput) * 0.45, 0.35, 1);
      const shift = 0.28 * turnMag;
      leftLoad = turnDir > 0 ? 0.5 + shift : 0.5 - shift;
    } else {
      leftLoad = 0.5;
    }
  }
  const rightLoad = 1 - leftLoad;

  // ── 5. 雙板立刃角（rollDeg）與偏角（yawDeg） ──
  // The fall line in Naeba rotates with the terrain. Heading zero is world south.
  const relativeHeading = wrapDeg(state.headingDeg - Math.atan2(-curTerrain.fallLine[0],curTerrain.fallLine[2])*RAD2DEG);
  const acrossSlope = curTerrain.slopeDeg > 1 && Math.abs(Math.abs(relativeHeading) - 90) < 28;
  const sidestepCommand =
    acrossSlope && !input.polePlantTrigger &&
    currentSpeed < 1.4 &&
    (input.flexInput < -0.2 || (input.foreAftInput > 0.3 && currentSpeed < 1.1));

  // 平行立刃目標（±46°）
  const rollTau = nextNormalG < 0.82 ? 0.08 : 0.12;
  let parallelRollTarget = effEdgeInput * 46;
  if (sidestepCommand && Math.abs(effEdgeInput) < 0.2) {
    // 橫板側步時自動立起上坡刃（朝右 +90° 時左側為上坡 → roll < 0；朝左 -90° 時右側為上坡 → roll > 0）
    parallelRollTarget = relativeHeading > 0 ? -18 : 18;
  }

  // 犁式內刃目標：雙板維持基礎內刃（左 +、右 -），隨轉向與承重偏置加深外側板
  const baseWedgeRoll = 8 + nextWedgeDeg * 0.35;
  const wedgeRollLTarget = clamp(baseWedgeRoll + effEdgeInput * 16 + (leftLoad - 0.5) * 14, 0, 42);
  const wedgeRollRTarget = -clamp(baseWedgeRoll - effEdgeInput * 16 + (rightLoad - 0.5) * 14, 0, 42);

  const rollLTarget = lerp(parallelRollTarget, wedgeRollLTarget, wedgeBlend);
  const rollRTarget = lerp(parallelRollTarget, wedgeRollRTarget, wedgeBlend);

  const nextRollL = expFollow(state.leftSki.rollDeg, rollLTarget, dt, rollTau);
  const nextRollR = expFollow(state.rightSki.rollDeg, rollRTarget, dt, rollTau);

  const yawL = nextWedgeDeg * 0.5;
  const yawR = -nextWedgeDeg * 0.5;

  const effEdgeDeg = Math.abs(nextRollL) * leftLoad + Math.abs(nextRollR) * rightLoad;
  const signedParallelRoll = nextRollL * leftLoad + nextRollR * rightLoad;

  // ── 6. 側切刻滑轉向 vs 旋轉推板（Rotary Pivot） ──
  const outLoad = outsideFoot === 'left' ? leftLoad : outsideFoot === 'right' ? rightLoad : 0.5;
  const outSupport = outsideFoot === 'none' ? 1.0 : outsideSupport(outLoad);
  const foreAftSupport =
    nextForeAft < -0.4
      ? lerp(1.0, 0.55, clamp((-nextForeAft - 0.4) / 0.6, 0, 1))
      : 1.0 + 0.14 * clamp(nextForeAft, 0, 1);

  // 平行側切刻滑角速度：omega = (v / R_eff) * sin(roll) * support
  const R_EFF = 10.5;
  const parallelCarveYaw =
    clamp(
      ((currentSpeed / R_EFF) * Math.sin(signedParallelRoll * DEG) * outSupport * foreAftSupport * (0.85 + 0.15 * clamp(nextNormalG, 0.5, 1.4))) *
        RAD2DEG,
      -95,
      95,
    );

  // 犁式轉彎角速度：外側板多承重＋內刃壓雪帶動轉向
  const wedgeTurnYaw =
    ((leftLoad - rightLoad) * 2.0 * (0.55 + 0.45 * Math.min(1, nextWedgeDeg / 22)) + effEdgeInput * 0.55) *
    48 *
    clamp(currentSpeed / 3.5, 0.38, 1.3) *
    foreAftSupport;

  const carveYawRate = lerp(parallelCarveYaw, wedgeTurnYaw, wedgeBlend);

  // 卸重時推板旋轉更容易（+40%）
  const unweightRotaryBonus =
    nextNormalG < 0.85 ? 1.0 + 0.4 * clamp((0.85 - nextNormalG) / 0.27, 0, 1) : 1.0;
  const rotaryYawRate = effRotaryInput * 115 * unweightRotaryBonus * foreAftSupport;

  let nextYawRate = carveYawRate + rotaryYawRate;
  if (currentSpeed < 0.25 && Math.abs(effRotaryInput) < 0.05) {
    nextYawRate = 0;
  }
  const nextHeadingDeg = wrapDeg(state.headingDeg + nextYawRate * dt);

  // ── 7. 點杖與平地雙杖推進 ──
  let polePlantSide = state.polePlantSide;
  let polePlantProgress = Math.max(0, state.polePlantProgress - dt / 0.45);
  let poleSpeedBoost = 0;

  if (input.polePlantTrigger && state.polePlantProgress < 0.15) {
    polePlantProgress = 1.0;
    if (effEdgeInput > 0.1) polePlantSide = 'right';
    else if (effEdgeInput < -0.1) polePlantSide = 'left';
    else if (turnDir > 0) polePlantSide = 'right';
    else if (turnDir < 0) polePlantSide = 'left';
    else polePlantSide = state.polePlantSide === 'right' ? 'left' : 'right';

    if (currentSpeed < 5.0) {
      poleSpeedBoost = 1.4;
    }
  }
  if (polePlantProgress <= 0.01) {
    polePlantProgress = 0;
    polePlantSide = 'none';
  }

  // ── 8. 三維坡面重力、側切貼軌、雪面阻力與位移積分 ──
  const hRad = nextHeadingDeg * DEG;
  const fwdX = -Math.sin(hRad);
  const fwdZ = Math.cos(hRad);

  let vx = state.vx;
  let vz = state.vz;

  if (poleSpeedBoost > 0) {
    vx += fwdX * poleSpeedBoost;
    vz += fwdZ * poleSpeedBoost;
  }

  // 沿 fallLine 施加重力加速度
  const [fx, , fz] = curTerrain.fallLine;
  const fHoriz = Math.hypot(fx, fz);
  const fallDirX = fHoriz > 1e-6 ? fx / fHoriz : 0;
  const fallDirZ = fHoriz > 1e-6 ? fz / fHoriz : 1;
  const aGrav = GRAVITY * Math.sin(slopeRad);

  // 側步上坡：若正在橫板側步，抵消下滑並給予緩慢上坡位移
  if (sidestepCommand) {
    const climbSpeed = 0.55;
    vx = -fallDirX * climbSpeed;
    vz = -fallDirZ * climbSpeed;
  } else {
    // 靜止於微坡且無推杖時避免微幅蠕動
    if (currentSpeed < 0.08 && curTerrain.slopeDeg < 2.2 && poleSpeedBoost === 0) {
      vx = 0;
      vz = 0;
    } else {
      vx += aGrav * fallDirX * dt;
      vz += aGrav * fallDirZ * dt;
    }
  }

  let speedMs = Math.hypot(vx, vz);
  let travelDeg = speedMs > 0.05 ? wrapDeg(Math.atan2(-vx, vz) * RAD2DEG) : nextHeadingDeg;
  let skidDeg = speedMs > 0.05 ? wrapDeg(nextHeadingDeg - travelDeg) : 0;

  if (!sidestepCommand && speedMs > 0.05) {
    // 板刃側切抓雪：無主動推板時，行進方向緊貼板頭方向（純刻滑 |skidDeg| < 4°）
    const edgeSin = Math.sin(clamp(effEdgeDeg, 0, 52) * DEG);
    const groomedBonus = 0.55 + 0.45 * curTerrain.groomed;
    const activeRotary = Math.abs(effRotaryInput);

    let trackRate: number;
    if (input.hockeyBrakeHeld) {
      trackRate = 0.9;
    } else if (nextWedgeDeg < 7 && activeRotary < 0.15 && effEdgeDeg >= 10 && outLoad >= 0.45) {
      // 純刻滑鐵軌咬雪：極高貼軌率
      trackRate = 12 + 34 * edgeSin * outSupport * groomedBonus;
    } else if (activeRotary >= 0.15) {
      // 主動推板滑移：降低貼軌率讓滑移角自然張開
      trackRate = 1.4 + 4.2 * edgeSin * outSupport * Math.max(0.15, 1 - 0.72 * activeRotary);
    } else {
      // 犁式或低立刃直滑
      trackRate = 4.5 + 14 * edgeSin * outSupport * groomedBonus;
    }

    const alignAlpha = 1 - Math.exp(-trackRate * dt);
    travelDeg = wrapDeg(travelDeg + wrapDeg(nextHeadingDeg - travelDeg) * alignAlpha);
    skidDeg = wrapDeg(nextHeadingDeg - travelDeg);

    // 阻力分解：壓雪滾動摩擦 + 空氣阻力 + 犁式八字制動 + 橫向刮雪制動
    const muBase =
      curTerrain.trail === 'offpiste'
        ? 0.145
        : 0.026 + (1 - curTerrain.groomed) * 0.04;
    const aeroCoeff = 0.0042 - 0.0014 * Math.max(0, nextFlexion);
    const aBase = muBase * GRAVITY * Math.cos(slopeRad);
    const aAero = aeroCoeff * speedMs * speedMs;

    // 犁式制動：中緩坡可穩定制動，極陡坡高速下制動力有飽和上限（引發 overspeed_wedge）
    const aWedge =
      (nextWedgeDeg / 40) *
      (1.6 + 4.4 * edgeSin) *
      Math.min(1, speedMs / 2.2) *
      clamp(nextNormalG, 0.5, 1.5);

    // 橫向刮雪阻力：隨 sin(|skid|) × 立刃咬雪 × 正向力劇增
    const edgeBite = 0.24 + 0.96 * edgeSin;
    const brakeBoost = input.hockeyBrakeHeld ? 1.5 : 1.0;
    const aSkid =
      15.5 *
      Math.abs(Math.sin(skidDeg * DEG)) *
      edgeBite *
      clamp(nextNormalG, 0.4, 1.6) *
      brakeBoost;

    const totalDecel = aBase + aAero + aWedge + aSkid;
    speedMs = Math.max(0, speedMs - totalDecel * dt);

    const tRad = travelDeg * DEG;
    vx = -speedMs * Math.sin(tRad);
    vz = speedMs * Math.cos(tRad);
  }

  // ── 9. 位移更新與防撞安全網彈回 ──
  let nextX = clamp(state.x + vx * dt, terrain.bounds.minX, terrain.bounds.maxX);
  let nextZ = clamp(state.z + vz * dt, terrain.bounds.minZ, terrain.bounds.maxZ);
  let nextTerrain: TerrainSample = terrain.sample(nextX, nextZ);

  let fallen = false;
  let fallReason = '';
  let instability = state.instability;

  if (nextTerrain.boundaryMargin < 0) {
    // 利用邊界距離梯度估算往雪道內的法線方向
    const gx = terrain.sample(nextX + 1, nextZ).boundaryMargin - terrain.sample(nextX - 1, nextZ).boundaryMargin;
    const gz = terrain.sample(nextX, nextZ + 1).boundaryMargin - terrain.sample(nextX, nextZ - 1).boundaryMargin;
    const gLen = Math.hypot(gx, gz);
    const inX = gLen > 1e-5 ? gx / gLen : nextX > 0 ? -1 : 1;
    const inZ = gLen > 1e-5 ? gz / gLen : 0;

    const pushDist = Math.min(2.0, -nextTerrain.boundaryMargin + 0.35);
    nextX = clamp(nextX + inX * pushDist, terrain.bounds.minX, terrain.bounds.maxX);
    nextZ = clamp(nextZ + inZ * pushDist, terrain.bounds.minZ, terrain.bounds.maxZ);

    if (speedMs > 18) {
      fallen = true;
      fallReason = '高速撞擊安全護網失衡';
      vx *= 0.35;
      vz *= 0.35;
      speedMs = Math.hypot(vx, vz);
    } else {
      // 柔和反彈並衰減速度
      const vDotIn = vx * inX + vz * inZ;
      if (vDotIn < 0) {
        vx -= 1.45 * vDotIn * inX;
        vz -= 1.45 * vDotIn * inZ;
      }
      vx *= 0.58;
      vz *= 0.58;
      speedMs = Math.hypot(vx, vz);
      if (speedMs > 0.05) {
        travelDeg = wrapDeg(Math.atan2(-vx, vz) * RAD2DEG);
        skidDeg = wrapDeg(nextHeadingDeg - travelDeg);
      }
    }
    nextTerrain = terrain.sample(nextX, nextZ);
  }

  // ── 10. 失衡累積與卡刃摔倒判定 ──
  if (!fallen) {
    const opposingEdgePush =
      speedMs > 10 &&
      nextNormalG >= 0.98 &&
      Math.abs(effRotaryInput) > 0.65 &&
      Math.sign(effRotaryInput) * Math.sign(signedParallelRoll) < 0 &&
      effEdgeDeg > 15;

    const extremeWrongFoot =
      speedMs > 12 &&
      outsideFoot !== 'none' &&
      outLoad < 0.25 &&
      effEdgeDeg > 25 &&
      nextNormalG >= 0.92;

    if (opposingEdgePush) {
      instability = clamp(instability + dt * 1.05, 0, 1);
    } else if (extremeWrongFoot) {
      instability = clamp(instability + dt * 0.48, 0, 1);
    } else {
      const recoveryRate = nextNormalG < 0.82 ? 1.25 : 0.6;
      instability = clamp(instability - dt * recoveryRate, 0, 1);
    }

    if (instability >= 1.0) {
      fallen = true;
      fallReason = '高速未卸重強行推板卡刃摔倒';
    }
  }

  // ── 11. 質心側移與上身分離角 ──
  const targetLatCom = clamp(
    (turnDir * (effEdgeDeg / 46) * clamp(speedMs / 10, 0.25, 1) * 0.65) +
      (rightLoad - leftLoad) * 0.25,
    -1,
    1,
  );
  const nextLatCom = expFollow(state.lateralCom, targetLatCom, dt, 0.14);

  const fallLineHeading = wrapDeg(Math.atan2(-fallDirX, fallDirZ) * RAD2DEG);
  const relToFallLine = wrapDeg(fallLineHeading - nextHeadingDeg);
  const targetTorsoRel = clamp(relToFallLine * 0.55 + input.torsoCounterInput * 28, -45, 45);
  const nextTorsoRel = expFollow(state.torsoRelDeg, targetTorsoRel, dt, 0.16);

  const leftSki = makeSkiState(nextRollL, yawL, 'left', leftLoad, skidDeg, speedMs);
  const rightSki = makeSkiState(nextRollR, yawR, 'right', rightLoad, skidDeg, speedMs);

  const base: Omit<SkierPhysicsState, 'technique' | 'diagnostic'> = {
    time: nextTime,
    x: nextX,
    z: nextZ,
    vx,
    vz,
    speedMs,
    headingDeg: nextHeadingDeg,
    travelDeg,
    yawRateDeg: nextYawRate,
    skidDeg,
    wedgeDeg: nextWedgeDeg,
    recentWedgeMaxDeg: nextRecentWedgeMax,
    flexionLevel: nextFlexion,
    normalG: nextNormalG,
    foreAft: nextForeAft,
    lateralCom: nextLatCom,
    torsoRelDeg: nextTorsoRel,
    polePlantSide,
    polePlantProgress,
    turnDir,
    outsideFoot,
    leftSki,
    rightSki,
    terrain: nextTerrain,
    instability,
    fallen,
    fallReason,
  };

  const { technique, diagnostic } = classifyTechniqueAndDiagnostic(base, input);
  return { ...base, technique, diagnostic };
}
