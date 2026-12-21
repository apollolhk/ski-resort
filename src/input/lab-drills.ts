import type { SkierControlInput, SkierPhysicsState } from '../core/types';

// ski-lab a727fc0 curriculum presets, projected onto the resort's 46° edge
// and ±45% load controls. Only send intentions, never replace the live pose.
export const drills = {
  free: '自由滑行',
  stance: '站姿與重心',
  sidestep: '側步上坡',
  glide: '直滑',
  wedge: '犁式控速',
  wedgeTurn: '犁式單彎',
  linked: '犁式 S 彎',
  christie: '半犁式轉平行',
  parallel: '平行轉彎',
  carve: '刻滑',
  hockey: '橫向急煞',
};
export type Drill = keyof typeof drills;
const presets = {
  linked: [24, 13, 26],
  christie: [21, 16, 24],
  parallel: [0, 20, 25],
  carve: [0, 31, 10],
};
function smooth(t: number) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}
export function labInput(input: SkierControlInput, mode: Drill, frame: number): SkierControlInput {
  if (mode === 'free' || mode === 'glide') return input;
  if (mode === 'stance')
    return { ...input, weightBiasInput: 0.36 * Math.sin((2 * Math.PI * frame) / 480) };
  if (mode === 'sidestep') return { ...input, foreAftInput: 0.38 };
  if (mode === 'wedgeTurn') {
    const amount = Math.sin(Math.PI * Math.min(1, frame / 150));
    return {
      ...input,
      wedgeTargetDeg: 26,
      edgeInput: (10 / 46) * amount,
      rotaryInput: (28 / 45) * 0.08 * amount,
      weightBiasInput: (-15 / 45) * amount,
    };
  }
  // Allow the skis to gather speed before initiating a turn. Compress
  // ski-lab's normalized phases to the shorter arcs of the live simulation.
  const cycle = mode === 'christie' ? 180 : mode === 'wedge' || mode === 'hockey' ? 480 : 240;
  const t = Math.min(1, frame / cycle);
  if (mode === 'wedge')
    return {
      ...input,
      wedgeTargetDeg: 32 * (0.16 + 0.84 * smooth(t / 0.28)) * (1 - 0.62 * smooth((t - 0.72) / 0.26)),
    };
  if (mode === 'hockey') return { ...input, hockeyBrakeHeld: t >= 0.18, rotaryInput: smooth(t / 0.5) };
  const [wedge, edge, steer] = presets[mode];
  const single = mode === 'christie';
  const phase = single ? Math.sin(Math.PI * t) : Math.cos((2 * Math.PI * frame) / cycle);
  const intensity = Math.abs(phase);
  const loadShift = phase * (12 + edge * 0.22) * (single ? 0.34 : mode === 'linked' ? 0.65 : 1);
  const plant = mode === 'carve' || mode === 'parallel';
  return {
    ...input,
    wedgeTargetDeg: single ? wedge * (1 - smooth((t - 0.24) / 0.46)) : wedge,
    weightBiasInput: -loadShift / 45,
    edgeInput: (phase * edge) / 46,
    rotaryInput: ((phase * steer) / 45) * (mode === 'carve' ? 0.03 : mode === 'parallel' ? 0.33 : 0.12),
    flexInput:
      (16 * (0.5 + (0.5 * edge) / 35) * intensity -
        (single ? 0 : 12 * (1 - intensity)) +
        (mode === 'carve' ? 8 : 0)) /
      26,
    polePlantTrigger: plant && frame % 120 === 49,
  };
}

// Stationary balance exercise at the starting gate, before releasing the skis.
export function balanceAtGate(
  state: SkierPhysicsState,
  input: SkierControlInput,
  dt: number,
): SkierPhysicsState {
  const shift = input.weightBiasInput * 0.45;
  return {
    ...state,
    time: state.time + dt,
    leftSki: { ...state.leftSki, loadShare: 0.5 - shift },
    rightSki: { ...state.rightSki, loadShare: 0.5 + shift },
  };
}
