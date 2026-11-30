import { describe, expect, it } from 'vitest';
import type {
  BodyPose,
  FootPressure,
  SkierControlInput,
  SkierPhysicsState,
  SpawnPoint,
  TerrainQuery,
  TerrainSample,
  TrailId,
  V3,
} from '../src/core/types';
import {
  createInitialPhysicsState,
  defaultControlInput,
  recoverSkier,
  stepPhysics,
} from '../src/physics/engine';
import {
  TECHNIQUE_LABELS,
  classifyTechniqueAndDiagnostic,
} from '../src/physics/technique';
import {
  cuesFromPhysics,
  edgeContact,
  poseFromPhysics,
} from '../src/biomech/solver';

// ───────────────────────── 測試用理想坡面工廠 ─────────────────────────
function makeSlopeTerrain(opts?: {
  slopeDeg?: number;
  trail?: TrailId;
  groomed?: number;
  halfWidth?: number;
  spawnHeadingDeg?: number;
}): TerrainQuery {
  const slopeDeg = opts?.slopeDeg ?? 12;
  const trail = opts?.trail ?? 'blue';
  const groomed = opts?.groomed ?? (trail === 'offpiste' ? 0.15 : 0.95);
  const halfWidth = opts?.halfWidth ?? 40;
  const rad = (slopeDeg * Math.PI) / 180;
  const normal: V3 = [0, Math.cos(rad), Math.sin(rad)];
  const fallLine: V3 = [0, -Math.sin(rad), Math.cos(rad)];

  const spawns: SpawnPoint[] = [
    {
      id: 'mid_blue',
      name: '藍線測試起點',
      trail: 'blue',
      subtitle: 'test',
      x: 0,
      z: 100,
      headingDeg: opts?.spawnHeadingDeg ?? 0,
    },
  ];

  return {
    spawns,
    bounds: { minX: -180, maxX: 180, minZ: -40, maxZ: 1240 },
    sample(x: number, z: number): TerrainSample {
      return {
        height: Math.max(0, 300 - z * Math.tan(rad)),
        normal,
        slopeDeg,
        fallLine,
        trail,
        groomed,
        boundaryMargin: halfWidth - Math.abs(x),
      };
    },
  };
}

function runSteps(
  initial: SkierPhysicsState,
  input: SkierControlInput,
  terrain: TerrainQuery,
  steps: number,
  dt = 1 / 60,
): SkierPhysicsState {
  let s = initial;
  for (let i = 0; i < steps; i++) {
    s = stepPhysics(s, input, terrain, dt);
  }
  return s;
}

function dist3(a: V3, b: V3): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

function sumPressure(p: FootPressure): number {
  return p.bigToe + p.ballInner + p.ballOuter + p.archOuter + p.heelInner + p.heelOuter;
}

function allPoseFinite(pose: BodyPose): boolean {
  const vecs: V3[] = [
    pose.pelvis,
    pose.pelvisTilt,
    pose.chest,
    pose.neck,
    pose.head,
    pose.shoulderL,
    pose.shoulderR,
    pose.elbowL,
    pose.elbowR,
    pose.handL,
    pose.handR,
    pose.poleTipL,
    pose.poleTipR,
    pose.com,
    pose.cop,
    pose.left.hip,
    pose.left.knee,
    pose.left.ankle,
    pose.left.toe,
    pose.left.heel,
    pose.left.skiCenter,
    pose.right.hip,
    pose.right.knee,
    pose.right.ankle,
    pose.right.toe,
    pose.right.heel,
    pose.right.skiCenter,
  ];
  for (const v of vecs) {
    if (!v.every(Number.isFinite)) return false;
  }
  const nums = [
    pose.t,
    pose.torsoYaw,
    pose.spineLean,
    pose.inclination,
    pose.angulation,
    pose.left.kneeFlexion,
    pose.left.kneeInward,
    pose.left.ankleFlexion,
    pose.left.hipFlexion,
    pose.left.hipAbduction,
    pose.left.shinPressure,
    pose.left.legLength,
    pose.left.load,
    pose.right.kneeFlexion,
    pose.right.kneeInward,
    pose.right.ankleFlexion,
    pose.right.hipFlexion,
    pose.right.hipAbduction,
    pose.right.shinPressure,
    pose.right.legLength,
    pose.right.load,
  ];
  return nums.every(Number.isFinite);
}

// ───────────────────────── 1. 世界座標與符號約定 ─────────────────────────
describe('Coordinate conventions & dual-ski edge signs', () => {
  it('follows Section 5.1 right-handed world coordinates: +Z downhill, -X right, heading > 0 turns right', () => {
    const terrain = makeSlopeTerrain({ slopeDeg: 14 });
    let s = createInitialPhysicsState(terrain, 'mid_blue');
    // 先直滑累積速度
    s = runSteps(s, defaultControlInput('assisted'), terrain, 90);
    expect(s.vz).toBeGreaterThan(2);
    expect(Math.abs(s.vx)).toBeLessThan(0.05);
    expect(Math.abs(s.travelDeg)).toBeLessThan(1);

    // 向右立刃轉彎（edgeInput > 0）→ headingDeg > 0、往本人右側 (-X) 移動、左腳為外側板且立內刃
    const rightTurn = { ...defaultControlInput('assisted'), edgeInput: 0.75 };
    s = runSteps(s, rightTurn, terrain, 60);
    expect(s.headingDeg).toBeGreaterThan(10);
    expect(s.vx).toBeLessThan(-0.5);
    expect(s.turnDir).toBe(1);
    expect(s.outsideFoot).toBe('left');
    expect(s.leftSki.rollDeg).toBeGreaterThan(15);
    expect(s.leftSki.contact).toBe('inner');
    expect(s.rightSki.contact).toBe('outer');

    // 驗證 travelDeg 與 (vx, vz) 一致
    const expectedTravel = (Math.atan2(-s.vx, s.vz) * 180) / Math.PI;
    expect(Math.abs(s.travelDeg - expectedTravel)).toBeLessThan(0.2);
  });

  it('left turn sets turnDir = -1, outsideFoot = right, rightSki inner edge', () => {
    const terrain = makeSlopeTerrain({ slopeDeg: 14 });
    let s = createInitialPhysicsState(terrain, 'mid_blue');
    s = runSteps(s, defaultControlInput('assisted'), terrain, 90);

    const leftTurn = { ...defaultControlInput('assisted'), edgeInput: -0.75 };
    s = runSteps(s, leftTurn, terrain, 60);
    expect(s.headingDeg).toBeLessThan(-10);
    expect(s.vx).toBeGreaterThan(0.5);
    expect(s.turnDir).toBe(-1);
    expect(s.outsideFoot).toBe('right');
    expect(s.rightSki.rollDeg).toBeLessThan(-15);
    expect(s.rightSki.contact).toBe('inner');
    expect(s.leftSki.contact).toBe('outer');
  });
});

// ───────────────────────── 2. 湧現技巧全覆蓋 ─────────────────────────
describe('Emergent dual-ski techniques without mode buttons', () => {
  it('re-exports TECHNIQUE_LABELS with all 12 techniques', () => {
    expect(Object.keys(TECHNIQUE_LABELS).length).toBe(12);
    expect(TECHNIQUE_LABELS.carving).toBeTruthy();
    expect(TECHNIQUE_LABELS.wedgeChristie).toBeTruthy();
  });

  it('starts in stance on flat ground and accelerates via poling when polePlantTrigger fires', () => {
    const flat = makeSlopeTerrain({ slopeDeg: 0, trail: 'green' });
    let s = createInitialPhysicsState(flat, 'mid_blue');
    expect(s.technique).toBe('stance');
    expect(s.speedMs).toBe(0);

    // 觸發平地雙杖推進
    s = stepPhysics(s, { ...defaultControlInput('assisted'), polePlantTrigger: true }, flat, 1 / 60);
    expect(s.speedMs).toBeGreaterThan(1.0);
    expect(s.technique).toBe('poling');
    expect(s.polePlantProgress).toBeGreaterThan(0.8);
  });

  it('glides straight downhill on flat parallel skis', () => {
    const terrain = makeSlopeTerrain({ slopeDeg: 10, trail: 'green' });
    let s = createInitialPhysicsState(terrain, 'mid_blue');
    s = runSteps(s, defaultControlInput('assisted'), terrain, 90);
    expect(s.speedMs).toBeGreaterThan(2.0);
    expect(s.technique).toBe('glide');
  });

  it('performs snowplow braking and wedgeTurn', () => {
    const terrain = makeSlopeTerrain({ slopeDeg: 10, trail: 'green' });
    let s = createInitialPhysicsState(terrain, 'mid_blue');
    s = runSteps(s, defaultControlInput('assisted'), terrain, 120);
    const speedBefore = s.speedMs;

    // 對稱八字犁式控速
    const plowInput = { ...defaultControlInput('assisted'), wedgeTargetDeg: 28 };
    s = runSteps(s, plowInput, terrain, 90);
    expect(s.wedgeDeg).toBeGreaterThan(20);
    expect(s.technique).toBe('snowplow');
    expect(s.leftSki.contact).toBe('inner');
    expect(s.rightSki.contact).toBe('inner');
    expect(s.speedMs).toBeLessThan(speedBefore);

    // 八字中壓外側板轉彎 → wedgeTurn
    const wedgeTurnInput = {
      ...defaultControlInput('assisted'),
      wedgeTargetDeg: 26,
      edgeInput: 0.55,
    };
    s = runSteps(s, wedgeTurnInput, terrain, 60);
    expect(s.technique).toBe('wedgeTurn');
    expect(Math.abs(s.yawRateDeg)).toBeGreaterThanOrEqual(10);
  });

  it('emerges wedgeChristie with clean_christie good diagnostic when transitioning wedge -> parallel in turn', () => {
    const terrain = makeSlopeTerrain({ slopeDeg: 12, trail: 'blue' });
    let s = createInitialPhysicsState(terrain, 'mid_blue');
    s = runSteps(s, defaultControlInput('assisted'), terrain, 100);

    // 1. 先開八字入彎（建立 recentWedgeMaxDeg >= 14）
    s = runSteps(
      s,
      { ...defaultControlInput('assisted'), wedgeTargetDeg: 24, edgeInput: 0.45 },
      terrain,
      45,
    );
    expect(s.recentWedgeMaxDeg).toBeGreaterThanOrEqual(14);

    // 2. 彎中收板平行（wedgeTargetDeg -> 0）同時持續立刃轉彎
    let sawChristie = false;
    for (let i = 0; i < 60; i++) {
      s = stepPhysics(
        s,
        { ...defaultControlInput('assisted'), wedgeTargetDeg: 0, edgeInput: 0.6 },
        terrain,
        1 / 60,
      );
      if (s.technique === 'wedgeChristie') {
        expect(s.diagnostic.code).toBe('clean_christie');
        expect(s.diagnostic.severity).toBe('good');
        sawChristie = true;
        break;
      }
    }
    expect(sawChristie).toBe(true);
  });

  it('emerges pure carving (low skid, high speed retention) vs parallelTurn (rotary skid)', () => {
    const terrain = makeSlopeTerrain({ slopeDeg: 15, trail: 'blue' });
    let base = createInitialPhysicsState(terrain, 'mid_blue');
    base = runSteps(base, defaultControlInput('assisted'), terrain, 150);

    // 純立刃無推板 → carving
    const carved = runSteps(
      base,
      { ...defaultControlInput('assisted'), edgeInput: 0.78, rotaryInput: 0 },
      terrain,
      70,
    );
    expect(carved.technique).toBe('carving');
    expect(Math.abs(carved.skidDeg)).toBeLessThan(4.5);
    expect(carved.diagnostic.code).toBe('pure_carve');
    expect(carved.diagnostic.severity).toBe('good');

    // 平行帶主動推板滑移 → parallelTurn，且速度流失高於純刻滑
    const skidded = runSteps(
      base,
      { ...defaultControlInput('assisted'), edgeInput: 0.55, rotaryInput: 0.45 },
      terrain,
      40,
    );
    expect(['parallelTurn', 'sideslip', 'hockeyStop']).toContain(skidded.technique);
    expect(Math.abs(skidded.skidDeg)).toBeGreaterThanOrEqual(4.5);
    expect(carved.speedMs).toBeGreaterThan(skidded.speedMs);
  });

  it('emerges hockeyStop and decelerates rapidly to near zero', () => {
    const terrain = makeSlopeTerrain({ slopeDeg: 14, trail: 'blue' });
    let s = createInitialPhysicsState(terrain, 'mid_blue');
    s = runSteps(s, defaultControlInput('assisted'), terrain, 180);
    const speedBefore = s.speedMs;
    expect(speedBefore).toBeGreaterThan(6);

    let sawHockey = false;
    for (let i = 0; i < 120; i++) {
      s = stepPhysics(
        s,
        { ...defaultControlInput('assisted'), hockeyBrakeHeld: true },
        terrain,
        1 / 60,
      );
      if (s.technique === 'hockeyStop') sawHockey = true;
    }
    expect(sawHockey).toBe(true);
    expect(s.speedMs).toBeLessThan(speedBefore * 0.25);
  });

  it('emerges sideslip and sidestep', () => {
    const terrain = makeSlopeTerrain({ slopeDeg: 12, trail: 'blue' });
    const base = createInitialPhysicsState(terrain, 'mid_blue');

    // Sideslip: 平行板、大橫向滑移角、中度立刃無急煞鍵
    const slipState = {
      ...base,
      speedMs: 3.0,
      vx: 0,
      vz: 3.0,
      headingDeg: 55,
      travelDeg: 0,
      skidDeg: 55,
      wedgeDeg: 0,
      leftSki: { ...base.leftSki, rollDeg: 16, contact: 'inner' as const },
      rightSki: { ...base.rightSki, rollDeg: 16, contact: 'outer' as const },
    };
    const slipRes = classifyTechniqueAndDiagnostic(slipState, defaultControlInput('assisted'));
    expect(slipRes.technique).toBe('sideslip');

    // Sidestep: 橫坡朝向 90°、低速、上坡刃、向上跨步
    const sideTerrain = makeSlopeTerrain({ slopeDeg: 12, spawnHeadingDeg: 90 });
    let ss = createInitialPhysicsState(sideTerrain, 'mid_blue');
    const zBefore = ss.z;
    ss = runSteps(
      ss,
      { ...defaultControlInput('assisted'), flexInput: -0.5 },
      sideTerrain,
      30,
    );
    expect(ss.technique).toBe('sidestep');
    expect(ss.z).toBeLessThan(zBefore); // 確實往上坡（-Z）移動
  });
});

// ───────────────────────── 3. 屈伸卸重、輔助/進階模式與教練診斷 ─────────────────────────
describe('Unweighting, assist modes, diagnostics, and fall/recovery', () => {
  it('drops normalG below 0.78 on rapid crouch-to-extension (up-unweighting)', () => {
    const terrain = makeSlopeTerrain({ slopeDeg: 12 });
    let s = createInitialPhysicsState(terrain, 'mid_blue');
    // 先深蹲並滑行加速
    s = runSteps(s, { ...defaultControlInput('assisted'), flexInput: 1.0 }, terrain, 90);
    expect(s.flexionLevel).toBeGreaterThan(0.8);

    // 瞬間放開引伸站起
    let minNormalG = 10;
    let sawTimedUnweight = false;
    for (let i = 0; i < 30; i++) {
      s = stepPhysics(
        s,
        { ...defaultControlInput('assisted'), flexInput: -0.6 },
        terrain,
        1 / 60,
      );
      minNormalG = Math.min(minNormalG, s.normalG);
      if (s.diagnostic.code === 'timed_unweight') sawTimedUnweight = true;
    }
    expect(minNormalG).toBeLessThan(0.75);
    expect(sawTimedUnweight).toBe(true);
  });

  it('assisted mode auto-loads outside ski, while pro mode triggers wrong_foot when loading inside ski', () => {
    const terrain = makeSlopeTerrain({ slopeDeg: 14 });
    let base = createInitialPhysicsState(terrain, 'mid_blue');
    base = runSteps(base, defaultControlInput('assisted'), terrain, 120);

    // Assisted 右轉：左腳（外側）自動承重 > 0.65
    const assistedRight = runSteps(
      base,
      { ...defaultControlInput('assisted'), edgeInput: 0.7 },
      terrain,
      45,
    );
    expect(assistedRight.outsideFoot).toBe('left');
    expect(assistedRight.leftSki.loadShare).toBeGreaterThan(0.65);
    expect(assistedRight.diagnostic.code).not.toBe('wrong_foot');

    // Pro 右轉卻壓右腳（weightBiasInput = +0.8 → 內側承重、外側 < 0.2）→ wrong_foot 警告且轉向大幅減弱
    const proWrongFoot = runSteps(
      base,
      { ...defaultControlInput('pro'), edgeInput: 0.7, weightBiasInput: 0.8 },
      terrain,
      45,
    );
    expect(proWrongFoot.outsideFoot).toBe('left');
    expect(proWrongFoot.leftSki.loadShare).toBeLessThan(0.45);
    expect(proWrongFoot.diagnostic.code).toBe('wrong_foot');
    expect(proWrongFoot.diagnostic.severity).toBe('warn');
    expect(proWrongFoot.diagnostic.highlightPart).toBe('foot');
    expect(Math.abs(proWrongFoot.yawRateDeg)).toBeLessThan(Math.abs(assistedRight.yawRateDeg));
  });

  it('warns on backseat, overspeed_wedge, offpiste_drag, and edge_catch_risk -> fallen -> recover', () => {
    const steep = makeSlopeTerrain({ slopeDeg: 22, trail: 'black' });
    let s = createInitialPhysicsState(steep, 'mid_blue');
    s = runSteps(s, defaultControlInput('assisted'), terrainForSpeed(steep), 150);

    // Backseat 警告
    const back = runSteps(
      s,
      { ...defaultControlInput('assisted'), foreAftInput: -1 },
      steep,
      45,
    );
    expect(back.diagnostic.code).toBe('backseat');
    expect(back.diagnostic.severity).toBe('warn');
    expect(back.diagnostic.highlightPart).toBe('ankle');

    // Overspeed wedge 警告
    const overWedgeState = { ...s, wedgeDeg: 28, speedMs: 18 };
    const overRes = classifyTechniqueAndDiagnostic(overWedgeState, defaultControlInput('assisted'));
    expect(overRes.diagnostic.code).toBe('overspeed_wedge');
    expect(overRes.diagnostic.highlightPart).toBe('knee');

    // Offpiste drag 警告
    const offpiste = makeSlopeTerrain({ slopeDeg: 10, trail: 'offpiste' });
    const offS = runSteps(
      createInitialPhysicsState(offpiste, 'mid_blue'),
      defaultControlInput('assisted'),
      offpiste,
      40,
    );
    expect(offS.diagnostic.code).toBe('offpiste_drag');
    expect(offS.diagnostic.highlightPart).toBe('ski');

    // 高速未卸重反向大推板 → 累積 instability → edge_catch_risk → fallen → recoverSkier
    let highSpeed = {
      ...s,
      speedMs: 16,
      vx: 0,
      vz: 16,
      normalG: 1.05,
      leftSki: { ...s.leftSki, rollDeg: 28 },
      rightSki: { ...s.rightSki, rollDeg: 28 },
    };
    let sawEdgeCatchRisk = false;
    for (let i = 0; i < 90; i++) {
      highSpeed = stepPhysics(
        highSpeed,
        { ...defaultControlInput('pro'), edgeInput: 0.85, rotaryInput: -0.95 },
        steep,
        1 / 60,
      );
      if (highSpeed.diagnostic.code === 'edge_catch_risk') sawEdgeCatchRisk = true;
      if (highSpeed.fallen) break;
    }
    expect(sawEdgeCatchRisk).toBe(true);
    expect(highSpeed.fallen).toBe(true);
    expect(highSpeed.technique).toBe('fallen');
    expect(highSpeed.diagnostic.code).toBe('fallen_recover');

    const recovered = recoverSkier(highSpeed, steep);
    expect(recovered.fallen).toBe(false);
    expect(recovered.instability).toBe(0);
    expect(recovered.speedMs).toBe(0);
    expect(recovered.technique).toBe('stance');
  });

  it('bounces gently off boundary net below 18 m/s and triggers fall above 18 m/s', () => {
    const narrow = makeSlopeTerrain({ slopeDeg: 10, halfWidth: 10 });
    const base = createInitialPhysicsState(narrow, 'mid_blue');

    // 低速撞網彈回
    const gentleHit = stepPhysics(
      { ...base, x: 9.9, vx: 8, vz: 4, speedMs: Math.hypot(8, 4) },
      defaultControlInput('assisted'),
      narrow,
      1 / 60,
    );
    expect(gentleHit.fallen).toBe(false);
    expect(gentleHit.x).toBeLessThanOrEqual(10);
    expect(gentleHit.speedMs).toBeLessThan(Math.hypot(8, 4));

    // 高速 (>18 m/s) 撞網跌倒
    const hardHit = stepPhysics(
      { ...base, x: 9.9, vx: 20, vz: 6, speedMs: Math.hypot(20, 6) },
      defaultControlInput('assisted'),
      narrow,
      1 / 60,
    );
    expect(hardHit.fallen).toBe(true);
    expect(hardHit.technique).toBe('fallen');
  });
});

function terrainForSpeed(t: TerrainQuery): TerrainQuery {
  return t;
}

// ───────────────────────── 4. 生物力學兩段 IK 不變量與連續響應 ─────────────────────────
describe('Continuous biomechanical 2-bone IK solver invariants', () => {
  const THIGH = 0.44;
  const SHANK = 0.43;

  function assertBiomechInvariants(state: SkierPhysicsState) {
    const pose = poseFromPhysics(state);
    expect(allPoseFinite(pose)).toBe(true);

    // 1. 骨長嚴格不變量：|hip - knee| = 0.44m, |knee - ankle| = 0.43m (±1mm)
    for (const leg of [pose.left, pose.right]) {
      expect(Math.abs(dist3(leg.hip, leg.knee) - THIGH)).toBeLessThan(0.001);
      expect(Math.abs(dist3(leg.knee, leg.ankle) - SHANK)).toBeLessThan(0.001);

      // 2. 六區足底壓力加總 === leg.load
      expect(Math.abs(sumPressure(leg.pressure) - leg.load)).toBeLessThan(1e-5);
      expect(leg.pressure.bigToe).toBeGreaterThanOrEqual(0);
      expect(leg.pressure.heelOuter).toBeGreaterThanOrEqual(0);

      // 3. edgeContact 有限且位於雪面附近
      const ec = edgeContact(leg);
      expect(ec.every(Number.isFinite)).toBe(true);
    }

    // 4. ACL 安全：外側腿膝內偏 <= 0.055m
    if (state.outsideFoot === 'left') {
      expect(pose.left.kneeInward).toBeLessThanOrEqual(0.055 + 1e-4);
    } else if (state.outsideFoot === 'right') {
      expect(pose.right.kneeInward).toBeLessThanOrEqual(0.055 + 1e-4);
    }

    // 5. cuesFromPhysics 回傳完整五部位提示
    const cues = cuesFromPhysics(state, pose);
    expect(cues.map((c) => c.part)).toEqual(['foot', 'ankle', 'knee', 'hip', 'upper']);
    for (const c of cues) {
      expect(c.text.length).toBeGreaterThan(4);
    }
    return pose;
  }

  it('preserves exact bone lengths, pressure sum, and ACL safety across stance, carving, wedge, hockeyStop, sidestep, and fallen', () => {
    const terrain = makeSlopeTerrain({ slopeDeg: 15 });
    const base = createInitialPhysicsState(terrain, 'mid_blue');

    // Stance
    assertBiomechInvariants(base);

    // Carving
    const moved = runSteps(base, defaultControlInput('assisted'), terrain, 140);
    const carved = runSteps(moved, { ...defaultControlInput('assisted'), edgeInput: 0.85 }, terrain, 60);
    assertBiomechInvariants(carved);

    // Snowplow / Wedge
    const wedge = runSteps(moved, { ...defaultControlInput('assisted'), wedgeTargetDeg: 36 }, terrain, 60);
    assertBiomechInvariants(wedge);

    // Hockey stop
    const hockey = runSteps(moved, { ...defaultControlInput('assisted'), hockeyBrakeHeld: true }, terrain, 30);
    assertBiomechInvariants(hockey);

    // Sidestep
    const sideT = makeSlopeTerrain({ slopeDeg: 12, spawnHeadingDeg: 90 });
    const sideS = runSteps(
      createInitialPhysicsState(sideT, 'mid_blue'),
      { ...defaultControlInput('assisted'), flexInput: -0.4 },
      sideT,
      25,
    );
    assertBiomechInvariants(sideS);

    // Fallen (bones still exact, all coords finite!)
    const fallenState: SkierPhysicsState = {
      ...carved,
      fallen: true,
      technique: 'fallen',
      fallReason: '測試摔倒',
    };
    const fallenPose = assertBiomechInvariants(fallenState);
    expect(fallenPose.pelvis[1]).toBeLessThan(0.65);
  });

  it('visibly reflects flexionLevel in pelvis height and foreAft in pelvisZ & forefoot pressure', () => {
    const terrain = makeSlopeTerrain({ slopeDeg: 10 });
    const base = createInitialPhysicsState(terrain, 'mid_blue');

    const tallPose = assertBiomechInvariants({ ...base, flexionLevel: -0.9 });
    const neutralPose = assertBiomechInvariants({ ...base, flexionLevel: 0 });
    const crouchPose = assertBiomechInvariants({ ...base, flexionLevel: 0.95 });

    // 深蹲骨盆明顯低於站姿，站姿低於引伸
    expect(crouchPose.pelvis[1]).toBeLessThan(neutralPose.pelvis[1] - 0.08);
    expect(neutralPose.pelvis[1]).toBeLessThan(tallPose.pelvis[1] - 0.05);

    // 前壓靴舌 (foreAft = +0.9) vs 後座 (foreAft = -0.9)
    const forePose = assertBiomechInvariants({ ...base, foreAft: 0.9 });
    const backPose = assertBiomechInvariants({ ...base, foreAft: -0.9 });
    expect(forePose.pelvis[2]).toBeGreaterThan(backPose.pelvis[2] + 0.1);

    const foreFront = forePose.left.pressure.bigToe + forePose.left.pressure.ballInner + forePose.left.pressure.ballOuter;
    const backFront = backPose.left.pressure.bigToe + backPose.left.pressure.ballInner + backPose.left.pressure.ballOuter;
    expect(foreFront).toBeGreaterThan(backFront + 0.1);
  });

  it('reflects polePlantSide and polePlantProgress in poleTouch and pole tip', () => {
    const terrain = makeSlopeTerrain({ slopeDeg: 10 });
    const base = createInitialPhysicsState(terrain, 'mid_blue');

    const idlePose = assertBiomechInvariants({ ...base, polePlantSide: 'none', polePlantProgress: 0 });
    const plantPose = assertBiomechInvariants({ ...base, polePlantSide: 'right', polePlantProgress: 0.7 });

    expect(idlePose.poleTouch).toBe('none');
    expect(plantPose.poleTouch).toBe('right');
    // 點杖時右手杖尖明顯向前移
    expect(plantPose.poleTipR[2]).toBeGreaterThan(idlePose.poleTipR[2] + 0.4);
  });
});
