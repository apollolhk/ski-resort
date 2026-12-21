/**
 * 即時雙板技巧湧現分類器與教練診斷（純函式，不依賴 three 或 DOM）。
 * 不設任何「技巧模式按鈕」，所有技巧皆從雙板張角、立刃、滑移角、承重與屈伸自然湧現。
 */
import {
  TECHNIQUE_LABELS,
  type CoachDiagnostic,
  type DualSkiTechnique,
  type SkierControlInput,
  type SkierPhysicsState,
} from '../core/types';

export { TECHNIQUE_LABELS };

function wrapDeg(deg: number): number {
  let d = ((deg + 180) % 360 + 360) % 360 - 180;
  if (d <= -180) d += 360;
  return d;
}

function effectiveEdgeDeg(state: Omit<SkierPhysicsState, 'technique' | 'diagnostic'>): number {
  const lLoad = Math.max(0, state.leftSki.loadShare);
  const rLoad = Math.max(0, state.rightSki.loadShare);
  const sum = lLoad + rLoad;
  if (sum > 1e-6) {
    return (Math.abs(state.leftSki.rollDeg) * lLoad + Math.abs(state.rightSki.rollDeg) * rLoad) / sum;
  }
  return 0.5 * (Math.abs(state.leftSki.rollDeg) + Math.abs(state.rightSki.rollDeg));
}

function outsideLoadShare(state: Omit<SkierPhysicsState, 'technique' | 'diagnostic'>): number {
  if (state.outsideFoot === 'left') return state.leftSki.loadShare;
  if (state.outsideFoot === 'right') return state.rightSki.loadShare;
  return 0.5;
}

export function classifyTechniqueAndDiagnostic(
  state: Omit<SkierPhysicsState, 'technique' | 'diagnostic'>,
  input: SkierControlInput,
): { technique: DualSkiTechnique; diagnostic: CoachDiagnostic } {
  const absHeading = Math.abs(wrapDeg(state.headingDeg - Math.atan2(-state.terrain.fallLine[0],state.terrain.fallLine[2])*180/Math.PI));
  const absSkid = Math.abs(state.skidDeg);
  const absYawRate = Math.abs(state.yawRateDeg);
  const effEdge = effectiveEdgeDeg(state);
  const outLoad = outsideLoadShare(state);

  // ── 1. 湧現技巧分類 ──
  let technique: DualSkiTechnique;

  const isSidestep =
    !state.fallen &&
    state.speedMs < 1.5 && !input.polePlantTrigger && state.terrain.slopeDeg>1 &&
    Math.abs(absHeading - 90) < 28 &&
    effEdge >= 8 &&
    (input.flexInput < -0.2 || (input.foreAftInput > 0.3 && state.speedMs < 1.2));

  const isPoling =
    !state.fallen &&
    state.speedMs < 5.0 &&
    state.polePlantProgress > 0.2 &&
    state.wedgeDeg < 12 &&
    absSkid < 35 &&
    (state.terrain.slopeDeg < 9 || state.speedMs < 2.2);

  if (state.fallen) {
    technique = 'fallen';
  } else if (isSidestep) {
    technique = 'sidestep';
  } else if (isPoling) {
    technique = 'poling';
  } else if (state.speedMs < 0.35) {
    technique = 'stance';
  } else if (
    state.wedgeDeg < 8 &&
    absSkid >= 38 &&
    state.speedMs > 1.0 &&
    (input.hockeyBrakeHeld || (Math.abs(input.rotaryInput) >= 0.45 && effEdge >= 18))
  ) {
    technique = 'hockeyStop';
  } else if (state.wedgeDeg < 8 && absSkid >= 35) {
    technique = 'sideslip';
  } else if (
    state.recentWedgeMaxDeg >= 14 &&
    state.wedgeDeg <= 6 &&
    (absYawRate > 8 || Math.abs(state.leftSki.rollDeg) > 10 || Math.abs(state.rightSki.rollDeg) > 10)
  ) {
    technique = 'wedgeChristie';
  } else if (state.wedgeDeg >= 10 && absYawRate < 10) {
    technique = 'snowplow';
  } else if (state.wedgeDeg >= 10 && absYawRate >= 10) {
    technique = 'wedgeTurn';
  } else if (
    state.wedgeDeg < 7 &&
    effEdge >= 20 &&
    absSkid < 4.5 &&
    state.speedMs >= 3.5 &&
    (state.turnDir !== 0 || absYawRate >= 4)
  ) {
    technique = 'carving';
  } else if (
    state.wedgeDeg < 10 &&
    (absYawRate >= 6 || (absSkid >= 4.5 && (state.turnDir !== 0 || effEdge >= 8)) || effEdge >= 14)
  ) {
    technique = 'parallelTurn';
  } else {
    technique = 'glide';
  }

  // ── 2. 教練診斷（warn 優先覆蓋 good / info） ──
  let diagnostic: CoachDiagnostic;

  if (state.fallen) {
    const reason = state.fallReason || '重心失衡摔倒';
    diagnostic = {
      code: 'fallen_recover',
      severity: 'warn',
      message: `${reason}，按 R 鍵重新站起恢復滑行。`,
      highlightPart: 'hip',
    };
  } else if (state.instability > 0.55) {
    diagnostic = {
      code: 'edge_catch_risk',
      severity: 'warn',
      message: '卡刃失衡風險高！換刃前請先引伸卸重再放鬆舊刃。',
      highlightPart: 'ski',
    };
  } else if (state.outsideFoot !== 'none' && effEdge > 12 && outLoad < 0.45) {
    const sideLabel = state.outsideFoot === 'left' ? '左腳' : '右腳';
    diagnostic = {
      code: 'wrong_foot',
      severity: 'warn',
      message: `外側板（${sideLabel}）承重不足，請把重心移到外側腳踩穩立刃。`,
      highlightPart: 'foot',
    };
  } else if (state.foreAft < -0.42 && state.speedMs > 3) {
    diagnostic = {
      code: 'backseat',
      severity: 'warn',
      message: '重心過度後座！小腿請前壓靴舌，找回板頭轉向控制。',
      highlightPart: 'ankle',
    };
  } else if (state.wedgeDeg > 22 && state.speedMs > 16) {
    diagnostic = {
      code: 'overspeed_wedge',
      severity: 'warn',
      message: '陡坡高速下純犁式已難以制動，請改以轉彎路線或收平行控速！',
      highlightPart: 'knee',
    };
  } else if (state.terrain.trail === 'offpiste') {
    diagnostic = {
      code: 'offpiste_drag',
      severity: 'warn',
      message: '已偏離壓雪雪道進入深雪區，阻力增加，請轉回雪道內。',
      highlightPart: 'ski',
    };
  } else if (technique === 'wedgeChristie') {
    diagnostic = {
      code: 'clean_christie',
      severity: 'good',
      message: '漂亮的半犁式轉平行！八字入彎後順暢收板平行出彎。',
      highlightPart: 'ski',
    };
  } else if (technique === 'carving') {
    diagnostic = {
      code: 'pure_carve',
      severity: 'good',
      message: '純淨鐵軌刻滑！外側板立刃紮實、滑移極小，出彎速度保留極佳。',
      highlightPart: 'ski',
    };
  } else if (state.normalG < 0.78 && state.speedMs > 2.5) {
    diagnostic = {
      code: 'timed_unweight',
      severity: 'good',
      message: '引伸卸重時機俐落！板刃壓力釋放，換刃與推板阻力大幅降低。',
      highlightPart: 'knee',
    };
  } else {
    const neutralMessages: Record<DualSkiTechnique, string> = {
      stance: '雙腳居中踩穩，小腿輕靠靴舌，準備出發。',
      poling: '雙杖向前推進，平緩地形穩定加速中。',
      sidestep: '上坡板刃卡穩雪面，重心移到支撐腳逐階上移。',
      glide: '雙板平放直滑，保持膝踝微彎與重心居中。',
      snowplow: '八字內刃對稱刮雪減速，兩腳保持均勻承重。',
      wedgeTurn: '犁式轉彎中，把較多承重放在外側板帶動方向。',
      wedgeChristie: '半犁式收板銜接平行，順暢延續彎形。',
      parallelTurn: '平行滑移彎控速平穩，保持上身面向下坡分離。',
      carving: '雙板高立刃走側切軌跡，維持外側腿支撐。',
      sideslip: '橫板受控側滑，透過微調立刃角控制下墜速度。',
      hockeyStop: '雙板橫向強力立刃刮雪，重心沉低穩定急煞。',
      fallen: '按 R 鍵起身恢復滑行。',
    };
    diagnostic = {
      code: 'neutral',
      severity: 'info',
      message: neutralMessages[technique],
      highlightPart: null,
    };
  }

  return { technique, diagnostic };
}
