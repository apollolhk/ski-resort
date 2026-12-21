/**
 * 初學進階「犁式 → 平行」專屬情境訓練系統（Drill Manager + 3D 門旗 Overlay）。
 * 設計對應初學者的 4 大真實痛點：
 * 1. shin_press      — 靴舌前壓・告別後座
 * 2. weight_shift    — 外腳大姆指球承重轉換
 * 3. wedge_christie  — 半犁式轉平行（八字入彎 → 放開收板）
 * 4. unweight_rhythm — 引伸卸重・壓低站起換刃
 */
import * as THREE from 'three';
import type { SkierPhysicsState, SpawnId, TerrainQuery, WorldOverlay } from '../core/types';
import { getTrailPaths } from '../world/terrain';

export type DrillId =
  | 'free'
  | 'shin_press'
  | 'weight_shift'
  | 'wedge_christie'
  | 'unweight_rhythm';

export interface DrillOption {
  readonly id: DrillId;
  readonly name: string;
  readonly shortLabel: string;
  readonly subtitle: string;
  readonly spawnId: SpawnId;
  readonly tip: string;
}

export const DRILL_OPTIONS: readonly DrillOption[] = [
  {
    id: 'free',
    name: '自由滑行',
    shortLabel: '自由滑行',
    subtitle: '全雪場自由探索，無門旗限制',
    spawnId: 'green_top',
    tip: '移動滑鼠控方向與前後重心；左鍵壓低放開卸重，右鍵開八字。',
  },
  {
    id: 'shin_press',
    name: '情境一：靴舌前壓防後座',
    shortLabel: '1. 靴舌前壓',
    subtitle: '把重心帶到前腳掌，讓雪面投影點留在藍色好區',
    spawnId: 'green_top',
    tip: '滑鼠保持在畫面上半部（或按 W），讓重心投影點維持天藍色通過 5 道寬門。',
  },
  {
    id: 'weight_shift',
    name: '情境二：外腳大姆指球換腳',
    shortLabel: '2. 外腳承重',
    subtitle: '左右轉換前先把體重壓到新外側腳（70%+）再帶彎',
    spawnId: 'green_top',
    tip: '過門前把滑鼠移往彎向、微微往上推，確認外側腳承重達 68% 以上不後座。',
  },
  {
    id: 'wedge_christie',
    name: '情境三：半犁式轉平行',
    shortLabel: '3. 半犁式收平行',
    subtitle: '八字入彎控速，過滾落線放開收成平行',
    spawnId: 'green_top',
    tip: '入彎前按住右鍵（或 V）開八字，板頭對準新方向後放開右鍵自然收成平行。',
  },
  {
    id: 'unweight_rhythm',
    name: '情境四：引伸卸重換刃',
    shortLabel: '4. 引伸卸重',
    subtitle: '先壓低再放開站起變輕，趁 0.3 秒卸重視窗輕鬆換腳',
    spawnId: 'green_top',
    tip: '進門前按住左鍵（或 Space）壓低，換彎瞬間放開（雪面閃白圈）順勢移向下一門。',
  },
];

export type GateStatus = 'pending' | 'perfect' | 'passed' | 'missed';

interface DrillGate {
  index: number;
  x: number;
  z: number;
  halfWidth: number;
  turnDir: -1 | 0 | 1; // -1 = left turn (outside right foot), +1 = right turn (outside left foot), 0 = straight
  status: GateStatus;
  feedback: string;
}

export interface DrillSnapshot {
  readonly id: DrillId;
  readonly name: string;
  readonly active: boolean;
  readonly completed: boolean;
  readonly gateIndex: number;
  readonly totalGates: number;
  readonly perfectCount: number;
  readonly passedCount: number;
  readonly missedCount: number;
  readonly score: number;
  readonly grade: 'S' | 'A' | 'B' | 'C' | '-';
  readonly stepPrompt: string;
  readonly lastGateFeedback: string;
  readonly summaryText: string;
  readonly metrics: {
    foreAftOk: boolean;
    outsideLoadPct: number;
    outsideLoadOk: boolean;
    skillDone: boolean;
    skillLabel: string;
  };
}

interface GateVisual {
  group: THREE.Group;
  leftPoleMat: THREE.MeshStandardMaterial;
  rightPoleMat: THREE.MeshStandardMaterial;
  flagMat: THREE.MeshBasicMaterial;
  lineMat: THREE.MeshBasicMaterial;
  beacon: THREE.Mesh;
}

const COL_NEXT = new THREE.Color('#38bdf8');
const COL_LEFT_TURN = new THREE.Color('#1d4ed8');
const COL_RIGHT_TURN = new THREE.Color('#f59e0b');
const COL_PERFECT = new THREE.Color('#22c55e');
const COL_WARN = new THREE.Color('#f59e0b');
const COL_MISSED = new THREE.Color('#94a3b8');

function buildGates(drillId: DrillId): DrillGate[] {
  if (drillId === 'free') return [];
  const green = getTrailPaths().find((t) => t.id === 'green');
  const centerAt = (z: number) => (green ? green.centerAtZ(z) : 70);

  if (drillId === 'shin_press') {
    const zs = [595, 650, 705, 760, 815];
    const offsets = [0, -3.5, 3.5, -3.5, 0];
    return zs.map((z, i) => ({
      index: i,
      x: centerAt(z) + offsets[i],
      z,
      halfWidth: 5.5,
      turnDir: 0,
      status: 'pending',
      feedback: '',
    }));
  }

  const zs = [590, 642, 694, 746, 798, 850];
  const amp = drillId === 'wedge_christie' ? 8.2 : drillId === 'unweight_rhythm' ? 7.8 : 7.2;
  const halfW = drillId === 'unweight_rhythm' ? 4.6 : 4.9;

  return zs.map((z, i) => {
    // Alternating right turn (-X side) and left turn (+X side) in SPEC §5.1 (+X is skier's left)
    const turnDir: -1 | 1 = i % 2 === 0 ? 1 : -1;
    // Right turn (turnDir = +1) moves toward -X; left turn (turnDir = -1) moves toward +X
    const xOffset = turnDir === 1 ? -amp : amp;
    return {
      index: i,
      x: centerAt(z) + xOffset,
      z,
      halfWidth: halfW,
      turnDir,
      status: 'pending',
      feedback: '',
    };
  });
}

export interface DrillController extends WorldOverlay {
  setDrill(id: DrillId): DrillOption;
  getDrillId(): DrillId;
  resetRun(): void;
  getSnapshot(): DrillSnapshot;
}

export function createDrillController(
  terrain: TerrainQuery,
  worldRoot: THREE.Group,
): DrillController {
  let activeId: DrillId = 'free';
  let gates: DrillGate[] = [];
  let visuals: GateVisual[] = [];
  const rootGroup = new THREE.Group();
  worldRoot.add(rootGroup);

  // Per-segment tracking between gates
  let segForeSamples = 0;
  let segForeGoodSamples = 0;
  let segBackseatSamples = 0;
  let segMaxOutsideLoad = 0;
  let segMaxWedge = 0;
  let segSawChristie = false;
  let segSawParallelClose = false;
  let segSawUnweight = false;
  let prevZ = 535;
  let lastGateFeedback = '';
  let lastState: SkierPhysicsState | null = null;

  const poleGeo = new THREE.CylinderGeometry(0.045, 0.055, 2.35, 10);
  const flagGeo = new THREE.PlaneGeometry(0.68, 0.44);
  const beaconGeo = new THREE.RingGeometry(0.6, 0.85, 24);

  function resetSegmentStats(): void {
    segForeSamples = 0;
    segForeGoodSamples = 0;
    segBackseatSamples = 0;
    segMaxOutsideLoad = 0;
    segMaxWedge = 0;
    segSawChristie = false;
    segSawParallelClose = false;
    segSawUnweight = false;
  }

  function clearVisuals(): void {
    for (const v of visuals) {
      rootGroup.remove(v.group);
      v.leftPoleMat.dispose();
      v.rightPoleMat.dispose();
      v.flagMat.dispose();
      v.lineMat.dispose();
      (v.beacon.material as THREE.Material).dispose();
    }
    visuals = [];
  }

  function rebuildVisuals(): void {
    clearVisuals();
    for (const gate of gates) {
      const g = new THREE.Group();
      const baseCol =
        gate.turnDir === 1 ? COL_RIGHT_TURN : gate.turnDir === -1 ? COL_LEFT_TURN : COL_NEXT;

      const leftPoleMat = new THREE.MeshStandardMaterial({
        color: baseCol,
        roughness: 0.45,
        metalness: 0.1,
      });
      const rightPoleMat = new THREE.MeshStandardMaterial({
        color: baseCol,
        roughness: 0.45,
        metalness: 0.1,
      });
      const flagMat = new THREE.MeshBasicMaterial({
        color: baseCol,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9,
      });

      const leftX = gate.x + gate.halfWidth; // +X = skier left
      const rightX = gate.x - gate.halfWidth; // -X = skier right
      const hL = terrain.sample(leftX, gate.z).height;
      const hR = terrain.sample(rightX, gate.z).height;
      const hC = terrain.sample(gate.x, gate.z).height;

      const poleL = new THREE.Mesh(poleGeo, leftPoleMat);
      poleL.position.set(leftX, hL + 1.15, gate.z);
      const poleR = new THREE.Mesh(poleGeo, rightPoleMat);
      poleR.position.set(rightX, hR + 1.15, gate.z);

      const flagL = new THREE.Mesh(flagGeo, flagMat);
      flagL.position.set(leftX - 0.36, hL + 1.98, gate.z);
      const flagR = new THREE.Mesh(flagGeo, flagMat);
      flagR.position.set(rightX + 0.36, hR + 1.98, gate.z);

      // Ground gate line strip
      const lineGeo = new THREE.PlaneGeometry(gate.halfWidth * 2, 0.45);
      const lineMat = new THREE.MeshBasicMaterial({
        color: baseCol,
        transparent: true,
        opacity: 0.36,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const lineMesh = new THREE.Mesh(lineGeo, lineMat);
      lineMesh.rotation.x = -Math.PI / 2;
      lineMesh.position.set(gate.x, hC + 0.06, gate.z);

      // Target beacon ring on the snow
      const beaconMat = new THREE.MeshBasicMaterial({
        color: COL_NEXT,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide,
      });
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.rotation.x = -Math.PI / 2;
      beacon.position.set(gate.x, hC + 0.08, gate.z);
      beacon.visible = gate.index === 0;

      g.add(poleL, poleR, flagL, flagR, lineMesh, beacon);
      rootGroup.add(g);
      visuals.push({ group: g, leftPoleMat, rightPoleMat, flagMat, lineMat, beacon });
    }
  }

  function updateVisualStates(): void {
    const nextIdx = gates.findIndex((g) => g.status === 'pending');
    for (let i = 0; i < gates.length; i++) {
      const gate = gates[i];
      const v = visuals[i];
      if (!v) continue;

      v.beacon.visible = i === nextIdx;
      if (gate.status === 'perfect') {
        v.leftPoleMat.color.copy(COL_PERFECT);
        v.rightPoleMat.color.copy(COL_PERFECT);
        v.flagMat.color.copy(COL_PERFECT);
        v.lineMat.color.copy(COL_PERFECT);
        v.lineMat.opacity = 0.25;
      } else if (gate.status === 'passed') {
        v.leftPoleMat.color.copy(COL_WARN);
        v.rightPoleMat.color.copy(COL_WARN);
        v.flagMat.color.copy(COL_WARN);
        v.lineMat.color.copy(COL_WARN);
        v.lineMat.opacity = 0.28;
      } else if (gate.status === 'missed') {
        v.leftPoleMat.color.copy(COL_MISSED);
        v.rightPoleMat.color.copy(COL_MISSED);
        v.flagMat.color.copy(COL_MISSED);
        v.lineMat.color.copy(COL_MISSED);
        v.lineMat.opacity = 0.14;
      } else {
        v.lineMat.opacity = i === nextIdx ? 0.52 : 0.24;
      }
    }
  }

  function evaluateGate(gate: DrillGate, state: SkierPhysicsState): void {
    const withinX = Math.abs(state.x - gate.x) <= gate.halfWidth + 0.85;
    if (!withinX) {
      gate.status = 'missed';
      gate.feedback = `第 ${gate.index + 1} 門偏離路線，提早移滑鼠對準下一門`;
      lastGateFeedback = gate.feedback;
      return;
    }

    const foreRatio = segForeSamples > 0 ? segForeGoodSamples / segForeSamples : 0;
    const backseatRatio = segForeSamples > 0 ? segBackseatSamples / segForeSamples : 0;
    const noBackseat = backseatRatio < 0.22 && state.foreAft >= -0.2;

    if (activeId === 'shin_press') {
      if (foreRatio >= 0.55 && noBackseat) {
        gate.status = 'perfect';
        gate.feedback = `第 ${gate.index + 1} 門完美前壓！靴舌支撐穩定`;
      } else {
        gate.status = 'passed';
        gate.feedback = `第 ${gate.index + 1} 門通過，但重心偏後，滑鼠再往上推一點`;
      }
    } else if (activeId === 'weight_shift') {
      const loadOk = segMaxOutsideLoad >= 0.68;
      if (loadOk && noBackseat) {
        gate.status = 'perfect';
        gate.feedback = `第 ${gate.index + 1} 門漂亮！外腳承重達 ${Math.round(segMaxOutsideLoad * 100)}%`;
      } else if (!noBackseat) {
        gate.status = 'passed';
        gate.feedback = `第 ${gate.index + 1} 門過門但有後座，先頂靴舌再換腳`;
      } else {
        gate.status = 'passed';
        gate.feedback = `第 ${gate.index + 1} 門外腳承重 ${Math.round(segMaxOutsideLoad * 100)}%，可以更果斷壓進外腳`;
      }
    } else if (activeId === 'wedge_christie') {
      const christieOk = segSawChristie || (segMaxWedge >= 11 && segSawParallelClose);
      if (christieOk && noBackseat) {
        gate.status = 'perfect';
        gate.feedback = `第 ${gate.index + 1} 門標準半犁式轉平行！收板超順`;
      } else if (segMaxWedge < 11) {
        gate.status = 'passed';
        gate.feedback = `第 ${gate.index + 1} 門過彎成功，試著入彎前按住右鍵開八字再放開收平行`;
      } else {
        gate.status = 'passed';
        gate.feedback = `第 ${gate.index + 1} 門八字開好了，出彎記得放開右鍵讓內腳收攏`;
      }
    } else if (activeId === 'unweight_rhythm') {
      if (segSawUnweight && noBackseat) {
        gate.status = 'perfect';
        gate.feedback = `第 ${gate.index + 1} 門卸重節奏到位！換刃輕鬆無阻力`;
      } else {
        gate.status = 'passed';
        gate.feedback = `第 ${gate.index + 1} 門未觸發卸重，進門前按住左鍵壓低、換彎瞬間放開`;
      }
    }

    lastGateFeedback = gate.feedback;
  }

  function resetRun(): void {
    gates = buildGates(activeId);
    rebuildVisuals();
    resetSegmentStats();
    prevZ = 535;
    lastGateFeedback = '';
    updateVisualStates();
  }

  function setDrill(id: DrillId): DrillOption {
    activeId = id;
    resetRun();
    return DRILL_OPTIONS.find((d) => d.id === id) ?? DRILL_OPTIONS[0];
  }

  function update(state: SkierPhysicsState, _dt: number): void {
    lastState = state;
    if (activeId === 'free' || gates.length === 0) return;

    // Detect respawn back up the hill
    if (state.z < prevZ - 25) {
      resetRun();
    }

    const nextIdx = gates.findIndex((g) => g.status === 'pending');
    if (nextIdx >= 0) {
      // Accumulate segment telemetry
      segForeSamples++;
      if (state.foreAft >= 0.05) segForeGoodSamples++;
      if (state.foreAft < -0.22) segBackseatSamples++;

      const outLoad = Math.max(state.leftSki.loadShare, state.rightSki.loadShare);
      if (outLoad > segMaxOutsideLoad) segMaxOutsideLoad = outLoad;
      if (state.wedgeDeg > segMaxWedge) segMaxWedge = state.wedgeDeg;
      if (state.technique === 'wedgeChristie') segSawChristie = true;
      if (segMaxWedge >= 11 && state.wedgeDeg <= 5.5) segSawParallelClose = true;
      if (state.normalG < 0.80) segSawUnweight = true;

      // Pulse beacon for next gate
      const v = visuals[nextIdx];
      if (v) {
        const pulse = 1 + 0.14 * Math.sin(state.time * 5.2);
        v.beacon.scale.setScalar(pulse);
      }

      // Check crossing Z plane of the current target gate
      const target = gates[nextIdx];
      if (state.z >= target.z) {
        evaluateGate(target, state);
        resetSegmentStats();
        updateVisualStates();
      }
    }

    prevZ = state.z;
  }

  function getSnapshot(): DrillSnapshot {
    const opt = DRILL_OPTIONS.find((d) => d.id === activeId) ?? DRILL_OPTIONS[0];
    const total = gates.length;
    const perfectCount = gates.filter((g) => g.status === 'perfect').length;
    const passedCount = gates.filter((g) => g.status === 'passed').length;
    const missedCount = gates.filter((g) => g.status === 'missed').length;
    const nextIdx = gates.findIndex((g) => g.status === 'pending');
    const completed = total > 0 && nextIdx === -1;

    const rawScore =
      total > 0 ? Math.round(((perfectCount * 100 + passedCount * 62) / (total * 100)) * 100) : 0;
    const grade: DrillSnapshot['grade'] = !completed
      ? '-'
      : rawScore >= 90
        ? 'S'
        : rawScore >= 75
          ? 'A'
          : rawScore >= 55
            ? 'B'
            : 'C';

    let stepPrompt = opt.tip;
    if (activeId !== 'free' && !completed && nextIdx >= 0) {
      const g = gates[nextIdx];
      if (activeId === 'shin_press') {
        stepPrompt = '滑鼠保持在上半畫面（小腿頂住靴舌），讓雪面藍圈穩穩穿過前方寬門';
      } else if (activeId === 'weight_shift') {
        stepPrompt =
          g.turnDir === 1
            ? '下一門右彎：重心壓到「左腳大姆指球」，滑鼠往右上方帶'
            : '下一門左彎：重心壓到「右腳大姆指球」，滑鼠往左上方帶';
      } else if (activeId === 'wedge_christie') {
        const sideText = g.turnDir === 1 ? '右彎（壓左腳）' : '左彎（壓右腳）';
        stepPrompt =
          segMaxWedge < 11
            ? `進門前按住右鍵開八字控速，準備做${sideText}`
            : `外腳已吃到雪！放開右鍵讓內腳自然併攏成平行`;
      } else if (activeId === 'unweight_rhythm') {
        const sideText = g.turnDir === 1 ? '右彎' : '左彎';
        stepPrompt = !segSawUnweight
          ? `進門前按住左鍵壓低，換${sideText}瞬間放開站起變輕`
          : `卸重成功！順勢把滑鼠移向${sideText}門旗`;
      }
    }

    let summaryText = '';
    if (completed) {
      if (grade === 'S') {
        summaryText = '節奏與重心控制非常穩！可以往下一個情境進階，或切到半山藍線實戰。';
      } else if (grade === 'A') {
        summaryText = '整體很流暢！按 Tab 開 10 秒慢動作重播，檢查剛剛差一點的那道門。';
      } else {
        summaryText = '重心還容易掉回腳跟或收板太慢，建議盯著雪面重心投影點再滑一趟。';
      }
    }

    const st = lastState;
    const outLoad = st ? Math.round(Math.max(st.leftSki.loadShare, st.rightSki.loadShare) * 100) : 50;
    const skillLabel =
      activeId === 'wedge_christie'
        ? '半犁式收板'
        : activeId === 'unweight_rhythm'
          ? '引伸卸重'
          : activeId === 'weight_shift'
            ? '外腳 68%+'
            : '前壓靴舌';
    const skillDone =
      activeId === 'wedge_christie'
        ? segSawChristie || (segMaxWedge >= 11 && segSawParallelClose)
        : activeId === 'unweight_rhythm'
          ? segSawUnweight
          : activeId === 'weight_shift'
            ? segMaxOutsideLoad >= 0.68
            : (st ? st.foreAft >= 0.05 : false);

    return {
      id: activeId,
      name: opt.name,
      active: activeId !== 'free',
      completed,
      gateIndex: completed ? total : nextIdx + 1,
      totalGates: total,
      perfectCount,
      passedCount,
      missedCount,
      score: rawScore,
      grade,
      stepPrompt,
      lastGateFeedback,
      summaryText,
      metrics: {
        foreAftOk: st ? st.foreAft >= 0.02 : true,
        outsideLoadPct: outLoad,
        outsideLoadOk: outLoad >= 68,
        skillDone,
        skillLabel,
      },
    };
  }

  function dispose(): void {
    clearVisuals();
    worldRoot.remove(rootGroup);
    poleGeo.dispose();
    flagGeo.dispose();
    beaconGeo.dispose();
  }

  return {
    id: 'beginner-drills',
    setDrill,
    getDrillId: () => activeId,
    resetRun,
    getSnapshot,
    update,
    dispose,
  };
}
