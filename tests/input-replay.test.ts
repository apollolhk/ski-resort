import { describe, expect, it, vi } from 'vitest';
import type {
  BodyPose,
  InputProvider,
  LegPose,
  ReplaySnapshot,
  SkierControlInput,
  SkierPhysicsState,
} from '../src/core/types';
import { createInputManager, type HotkeyCallbacks } from '../src/input/input-manager';
import { ReplayController } from '../src/replay/replay-buffer';

function makeMockCanvas(): HTMLElement & {
  emit: (type: string, event: Record<string, unknown>) => void;
} {
  const listeners = new Map<string, Set<(e: Event) => void>>();
  const target = {
    addEventListener(type: string, fn: (e: Event) => void) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type: string, fn: (e: Event) => void) {
      listeners.get(type)?.delete(fn);
    },
    getBoundingClientRect() {
      return { left: 0, top: 0, width: 1000, height: 600 };
    },
    emit(type: string, event: Record<string, unknown>) {
      const set = listeners.get(type);
      if (!set) return;
      for (const fn of set) fn(event as unknown as Event);
    },
  };
  return target as unknown as HTMLElement & {
    emit: (type: string, event: Record<string, unknown>) => void;
  };
}

function makeCallbacks(): HotkeyCallbacks {
  return {
    onCycleCamera: vi.fn(),
    onSelectCamera: vi.fn(),
    onToggleXray: vi.fn(),
    onToggleReplay: vi.fn(),
    onRecover: vi.fn(),
    onSelectSpawn: vi.fn(),
    onToggleAssist: vi.fn(),
    onToggleHelp: vi.fn(),
  };
}

function makeDummyLeg(): LegPose {
  return {
    hip: [0, 0.9, 0],
    knee: [0, 0.45, 0],
    ankle: [0, 0.08, 0],
    toe: [0, 0.04, 0.2],
    heel: [0, 0.04, -0.1],
    skiCenter: [0, 0, 0],
    skiRoll: 0,
    skiYaw: 0,
    hipFlexion: 20,
    hipAbduction: 0,
    femurRotation: 0,
    kneeFlexion: 30,
    kneeInward: 0,
    ankleFlexion: 15,
    ankleTilt: 0,
    shinPressure: 0.4,
    legLength: 0.87,
    load: 0.5,
    edge: 'flat',
    pressure: {
      bigToe: 0.1,
      ballInner: 0.1,
      ballOuter: 0.1,
      archOuter: 0.05,
      heelInner: 0.08,
      heelOuter: 0.07,
    },
  };
}

function makeSnapshot(frameIdx: number, sampleHz = 60): ReplaySnapshot {
  const t = frameIdx / sampleHz;
  const leg = makeDummyLeg();
  const physics: SkierPhysicsState = {
    time: t,
    x: frameIdx * 0.1,
    z: frameIdx * 0.25,
    vx: 0,
    vz: 10,
    speedMs: 10,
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
    leftSki: { rollDeg: 0, yawDeg: 0, contact: 'flat', loadShare: 0.5, skidDeg: 0, carving: false },
    rightSki: { rollDeg: 0, yawDeg: 0, contact: 'flat', loadShare: 0.5, skidDeg: 0, carving: false },
    terrain: {
      height: 100 - frameIdx * 0.05,
      normal: [0, 0.98, 0.2],
      slopeDeg: 11.5,
      fallLine: [0, -0.2, 0.98],
      trail: 'blue',
      groomed: 1,
      boundaryMargin: 15,
    },
    instability: 0,
    fallen: false,
    fallReason: '',
    technique: 'glide',
    diagnostic: { code: 'neutral', severity: 'info', message: '穩定滑行', highlightPart: null },
  };
  const pose: BodyPose = {
    t,
    mode: 'glide',
    pelvis: [0, 0.9, 0],
    pelvisTilt: [0, 0, 0],
    chest: [0, 1.3, 0],
    neck: [0, 1.48, 0],
    head: [0, 1.65, 0],
    torsoYaw: 0,
    spineLean: 10,
    inclination: 0,
    angulation: 0,
    shoulderL: [-0.2, 1.35, 0],
    shoulderR: [0.2, 1.35, 0],
    elbowL: [-0.25, 1.1, 0.1],
    elbowR: [0.25, 1.1, 0.1],
    handL: [-0.22, 1.0, 0.28],
    handR: [0.22, 1.0, 0.28],
    poleTipL: [-0.35, 0.1, -0.2],
    poleTipR: [0.35, 0.1, -0.2],
    poleTouch: 'none',
    com: [0, 0.95, 0],
    cop: [0, 0, 0],
    left: leg,
    right: { ...leg },
  };
  const input: SkierControlInput = {
    edgeInput: 0,
    rotaryInput: 0,
    wedgeTargetDeg: 0,
    flexInput: 0,
    foreAftInput: 0,
    weightBiasInput: 0,
    torsoCounterInput: 0,
    polePlantTrigger: false,
    hockeyBrakeHeld: false,
    assistMode: 'assisted',
  };
  return { time: t, physics, pose, input };
}

function stepPoll(mgr: ReturnType<typeof createInputManager>, seconds: number, step = 1 / 60) {
  const steps = Math.max(1, Math.round(seconds / step));
  let last = mgr.poll(step);
  for (let i = 1; i < steps; i++) {
    last = mgr.poll(step);
  }
  return last;
}

describe('InputManager (Dual-Ski Controls & Phase 3 Provider Slot)', () => {
  it('ramps edgeInput smoothly over ~0.18s on A/D and returns smoothly on release', () => {
    const canvas = makeMockCanvas();
    const callbacks = makeCallbacks();
    const mgr = createInputManager(canvas, callbacks);

    // Press D (right turn -> +1)
    canvas.emit('keydown', { code: 'KeyD', repeat: false, target: canvas });

    const step1 = stepPoll(mgr, 0.06); // ~1/3 of 0.18s
    expect(step1.edgeInput).toBeGreaterThan(0.2);
    expect(step1.edgeInput).toBeLessThan(0.5);

    const step2 = stepPoll(mgr, 0.06);
    expect(step2.edgeInput).toBeGreaterThan(step1.edgeInput);
    expect(step2.edgeInput).toBeLessThan(0.95);

    const step3 = stepPoll(mgr, 0.1);
    expect(step3.edgeInput).toBeCloseTo(1, 2);

    // Release D -> smooth decay toward 0
    canvas.emit('keyup', { code: 'KeyD', target: canvas });
    const rel1 = stepPoll(mgr, 0.05);
    expect(rel1.edgeInput).toBeGreaterThan(0.2);
    expect(rel1.edgeInput).toBeLessThan(0.9);

    const rel2 = stepPoll(mgr, 0.2);
    expect(rel2.edgeInput).toBeCloseTo(0, 3);

    mgr.dispose();
  });

  it('crouches on Space hold and fires a 0.32s up-unweighting pulse + assisted pole plant on release', () => {
    const canvas = makeMockCanvas();
    const callbacks = makeCallbacks();
    const mgr = createInputManager(canvas, callbacks);

    // Hold D (turning) + Space (crouch)
    canvas.emit('keydown', { code: 'KeyD', repeat: false, target: canvas });
    canvas.emit('keydown', { code: 'Space', repeat: false, target: canvas, preventDefault: vi.fn() });

    const crouched = stepPoll(mgr, 0.25);
    expect(crouched.flexInput).toBeCloseTo(0.85, 2);

    // Release Space -> negative unweighting pulse & assisted polePlantTrigger
    canvas.emit('keyup', { code: 'Space', target: canvas });
    const pulseStart = mgr.poll(1 / 60);
    expect(pulseStart.flexInput).toBeLessThan(-0.75);
    expect(pulseStart.polePlantTrigger).toBe(true);

    // Subsequent frame should not re-fire polePlantTrigger and should decay smoothly
    const pulseMid = stepPoll(mgr, 0.15);
    expect(pulseMid.polePlantTrigger).toBe(false);
    expect(pulseMid.flexInput).toBeLessThan(-0.2);
    expect(pulseMid.flexInput).toBeGreaterThan(pulseStart.flexInput);

    // After 0.32s total, flexInput returns to 0
    const pulseEnd = stepPoll(mgr, 0.22);
    expect(pulseEnd.flexInput).toBeCloseTo(0, 2);

    mgr.dispose();
  });

  it('smoothly opens snowplow wedge on V hold and closes on release', () => {
    const canvas = makeMockCanvas();
    const callbacks = makeCallbacks();
    const mgr = createInputManager(canvas, callbacks);

    canvas.emit('keydown', { code: 'KeyV', repeat: false, target: canvas });
    const mid = stepPoll(mgr, 0.1);
    expect(mid.wedgeTargetDeg).toBeGreaterThan(5);
    expect(mid.wedgeTargetDeg).toBeLessThan(30);

    const full = stepPoll(mgr, 0.25);
    expect(full.wedgeTargetDeg).toBeCloseTo(36, 1);

    // Release V -> smoothly returns to 0 (Wedge Christie)
    canvas.emit('keyup', { code: 'KeyV', target: canvas });
    const closing = stepPoll(mgr, 0.1);
    expect(closing.wedgeTargetDeg).toBeLessThan(36);
    expect(closing.wedgeTargetDeg).toBeGreaterThan(10);

    const closed = stepPoll(mgr, 0.25);
    expect(closed.wedgeTargetDeg).toBeCloseTo(0, 2);

    mgr.dispose();
  });

  it('supports Pro-mode mouse weight transfer, hockey brake, and base wedge dial', () => {
    const canvas = makeMockCanvas();
    const callbacks = makeCallbacks();
    const mgr = createInputManager(canvas, callbacks);

    mgr.setAssistMode('pro');
    expect(mgr.getAssistMode()).toBe('pro');

    // Move mouse to right edge (clientX = 1000 on 1000px canvas -> +1)
    canvas.emit('mousemove', { clientX: 1000 });
    const proRight = stepPoll(mgr, 0.2);
    expect(proRight.weightBiasInput).toBeCloseTo(1, 2);

    // Press M to recenter
    canvas.emit('keydown', { code: 'KeyM', repeat: false, target: canvas });
    const centered = stepPoll(mgr, 0.2);
    expect(centered.weightBiasInput).toBeCloseTo(0, 2);

    // BracketRight increases base wedge by 4 deg per tap
    canvas.emit('keydown', { code: 'BracketRight', repeat: false, target: canvas });
    canvas.emit('keyup', { code: 'BracketRight', target: canvas });
    canvas.emit('keydown', { code: 'BracketRight', repeat: false, target: canvas });
    canvas.emit('keyup', { code: 'BracketRight', target: canvas });
    const dialed = stepPoll(mgr, 0.15);
    expect(dialed.wedgeTargetDeg).toBeCloseTo(8, 1);

    // KeyB engages hockey brake
    canvas.emit('keydown', { code: 'KeyB', repeat: false, target: canvas });
    const braking = stepPoll(mgr, 0.25);
    expect(braking.hockeyBrakeHeld).toBe(true);
    expect(Math.abs(braking.rotaryInput)).toBeGreaterThan(0.8);

    mgr.dispose();
  });

  it('supports Phase 3 external InputProvider registration and unregistration', () => {
    const canvas = makeMockCanvas();
    const callbacks = makeCallbacks();
    const mgr = createInputManager(canvas, callbacks);

    const webcamProvider: InputProvider = {
      id: 'mediapipe-webcam',
      label: '前鏡頭體感',
      active: true,
      poll: () => ({
        edgeInput: -0.72,
        wedgeTargetDeg: 18,
        weightBiasInput: 0.65,
        polePlantTrigger: true,
      }),
      dispose: vi.fn(),
    };

    mgr.registerProvider(webcamProvider);
    expect(mgr.getProviders().some((p) => p.id === 'mediapipe-webcam')).toBe(true);

    const out = mgr.poll(1 / 60);
    expect(out.edgeInput).toBeCloseTo(-0.72, 2);
    expect(out.wedgeTargetDeg).toBeCloseTo(18, 2);
    expect(out.weightBiasInput).toBeCloseTo(0.65, 2);
    expect(out.polePlantTrigger).toBe(true);

    mgr.unregisterProvider('mediapipe-webcam');
    expect(mgr.getProviders().some((p) => p.id === 'mediapipe-webcam')).toBe(false);

    const outAfter = mgr.poll(1 / 60);
    expect(outAfter.edgeInput).toBe(0);
    expect(outAfter.wedgeTargetDeg).toBe(0);

    mgr.dispose();
  });

  it('triggers hotkeys and ignores keys when focus is inside an input/select', () => {
    const canvas = makeMockCanvas();
    const callbacks = makeCallbacks();
    const mgr = createInputManager(canvas, callbacks);

    const preventDefault = vi.fn();
    canvas.emit('keydown', { code: 'KeyC', repeat: false, target: canvas });
    canvas.emit('keydown', { code: 'Digit1', repeat: false, target: canvas });
    canvas.emit('keydown', { code: 'Digit4', repeat: false, target: canvas });
    canvas.emit('keydown', { code: 'KeyX', repeat: false, target: canvas });
    canvas.emit('keydown', { code: 'Tab', repeat: false, target: canvas, preventDefault });
    canvas.emit('keydown', { code: 'KeyR', repeat: false, target: canvas });
    canvas.emit('keydown', { code: 'KeyP', repeat: false, target: canvas });
    canvas.emit('keydown', { code: 'KeyH', repeat: false, target: canvas });

    expect(callbacks.onCycleCamera).toHaveBeenCalledTimes(1);
    expect(callbacks.onSelectSpawn).toHaveBeenCalledWith('green_top');
    expect(callbacks.onSelectSpawn).toHaveBeenCalledWith('summit');
    expect(callbacks.onToggleXray).toHaveBeenCalledTimes(1);
    expect(callbacks.onToggleReplay).toHaveBeenCalledTimes(1);
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(callbacks.onRecover).toHaveBeenCalledTimes(1);
    expect(callbacks.onToggleAssist).toHaveBeenCalledTimes(1);
    expect(callbacks.onToggleHelp).toHaveBeenCalledTimes(1);

    // Ignored when target is <select>
    canvas.emit('keydown', { code: 'KeyX', repeat: false, target: { tagName: 'SELECT' } });
    expect(callbacks.onToggleXray).toHaveBeenCalledTimes(1);

    mgr.dispose();
  });
});

describe('ReplayController (10-second 60Hz Ring Buffer)', () => {
  it('wraps around cleanly at 600 frames and deep-clones recorded snapshots', () => {
    const replay = new ReplayController(10, 60);
    const live = makeSnapshot(0);

    for (let i = 0; i < 650; i++) {
      live.time = i / 60;
      live.physics.time = i / 60;
      live.physics.x = i;
      replay.record(live);
    }

    expect(replay.frameCount).toBe(600);
    expect(replay.enterReplay()).toBe(true);
    expect(replay.isReplaying).toBe(true);

    // Oldest frame should be frame #50 (650 - 600)
    const first = replay.seekNormalized(0);
    expect(first?.physics.x).toBe(50);

    // Newest frame should be frame #649
    const last = replay.seekNormalized(1);
    expect(last?.physics.x).toBe(649);
    expect(replay.duration).toBeCloseTo(599 / 60, 3);
  });

  it('plays at 1x, 0.5x, and 0.25x rates and supports exact frame stepping', () => {
    const replay = new ReplayController(10, 60);
    for (let i = 0; i < 600; i++) {
      replay.record(makeSnapshot(i, 60));
    }

    expect(replay.enterReplay()).toBe(true);

    // 1x: 1.0s advances ~60 frames
    replay.rate = 1;
    replay.seekNormalized(0);
    replay.playing = true;
    const f1x = replay.stepPlayback(1.0);
    expect(f1x).not.toBeNull();
    expect(replay.currentIndex).toBe(60);

    // 0.5x: 1.0s advances ~30 frames
    replay.rate = 0.5;
    replay.seekNormalized(0);
    replay.playing = true;
    replay.stepPlayback(1.0);
    expect(replay.currentIndex).toBe(30);

    // 0.25x: 1.0s advances ~15 frames
    replay.rate = 0.25;
    replay.seekNormalized(0);
    replay.playing = true;
    replay.stepPlayback(1.0);
    expect(replay.currentIndex).toBe(15);

    // Frame stepping pauses playback and steps by exact delta
    const steppedFwd = replay.stepFrames(1);
    expect(replay.playing).toBe(false);
    expect(replay.currentIndex).toBe(16);
    expect(steppedFwd?.physics.x).toBeCloseTo(16 * 0.1, 4);

    const steppedBack = replay.stepFrames(-1);
    expect(replay.currentIndex).toBe(15);
    expect(steppedBack?.physics.x).toBeCloseTo(15 * 0.1, 4);

    // Exit replay resumes recording
    replay.exitReplay();
    expect(replay.isReplaying).toBe(false);
  });
});
