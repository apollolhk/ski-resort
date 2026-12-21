/**
 * Ski Resort 3D — Phase 1 主程式入口。
 * 串接三維雪場地形、60 Hz 雙板生物力學物理、Three.js 場景渲染、
 * 鍵鼠／手把輸入（預留 Phase 3 前鏡頭插槽）、10 秒慢動作重播與即時教練 HUD。
 */
import type {
  CameraPreset,
  ReplaySnapshot,
  SkierControlInput,
  SkierPhysicsState,
  SpawnId,
} from './core/types';
import { balanceAtGate, labInput, type Drill } from './input/lab-drills';
import { loadNaebaTerrain } from './world/naeba-terrain';
import { createResortTerrain } from './world/terrain';
import { createResortScene, type SceneQuality } from './render/resort-scene';
import {
  createInitialPhysicsState,
  defaultControlInput,
  recoverSkier,
  stepPhysics,
} from './physics/engine';
import { cuesFromPhysics, poseFromPhysics } from './biomech/solver';
import { createInputManager } from './input/input-manager';
import { ReplayController, type PlaybackRate } from './replay/replay-buffer';
import { createHud } from './ui/hud';

const CAMERA_ORDER: readonly CameraPreset[] = [
  'chase',
  'action',
  'pov',
  'side',
  'boot',
  'top',
  'orbit',
];

const FIXED_DT = 1 / 60;

async function boot(): Promise<void> {
  const canvas = document.getElementById('resort-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root') as HTMLElement | null;
  if (!canvas || !hudRoot) {
    throw new Error('Missing #resort-canvas or #hud-root in index.html');
  }

  const url = new URL(location.href);
  let terrain = createResortTerrain();
  if (url.searchParams.get('resort') === 'naeba') {
    try {
      terrain = await loadNaebaTerrain();
    } catch {
      window.alert('苗場地形載入失敗，已切回經典雪場。');
      url.searchParams.delete('resort');
      history.replaceState(null, '', url);
    }
  }
  let drill: Drill = 'free';
  let drillFrame = 0;
  let quality: SceneQuality = 'high';
  let scene = createResortScene(canvas, terrain);
  const replay = new ReplayController(10, 60);

  let activeSpawn: SpawnId = 'mid_blue';
  let physicsState: SkierPhysicsState = createInitialPhysicsState(terrain, activeSpawn);
  let currentInput: SkierControlInput = defaultControlInput('assisted');
  let currentPose = poseFromPhysics(physicsState);
  let activeReplaySnap: ReplaySnapshot | null = null;

  const selectSpawn = (id: SpawnId): void => {
    activeSpawn = id;
    drill = 'free';
    drillFrame = 0;
    hud.setDrill(drill);
    currentInput = defaultControlInput(inputManager.getAssistMode());
    if (replay.isReplaying) {
      replay.exitReplay();
      activeReplaySnap = null;
    }
    replay.clear();
    inputManager.resetState();
    physicsState = createInitialPhysicsState(terrain, id);
    currentPose = poseFromPhysics(physicsState);
    scene.clearTracks();
    hud.setSpawns(terrain.spawns, activeSpawn);
  };

  const selectCamera = (preset: CameraPreset): void => {
    scene.setCamera(preset);
  };

  const cycleCamera = (): void => {
    const idx = CAMERA_ORDER.indexOf(scene.getCamera());
    const next = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
    scene.setCamera(next);
  };

  const toggleXray = (): void => {
    scene.setXray(!scene.getXray());
  };

  const toggleAssist = (): void => {
    const next = inputManager.getAssistMode() === 'assisted' ? 'pro' : 'assisted';
    inputManager.setAssistMode(next);
  };

  const doRecover = (): void => {
    if (replay.isReplaying) return;
    physicsState = recoverSkier(physicsState, terrain);
    currentPose = poseFromPhysics(physicsState);
  };

  const toggleReplay = (): void => {
    if (replay.isReplaying) {
      replay.exitReplay();
      activeReplaySnap = null;
    } else if (replay.enterReplay()) {
      activeReplaySnap = replay.seekNormalized(0);
    }
  };

  const hud = createHud(hudRoot, {
    async onResort(id) {
      if (id === terrain.resortId) return;
      const next = id === 'naeba' ? await loadNaebaTerrain() : createResortTerrain();
      const camera = scene.getCamera(), xray = scene.getXray();
      scene.dispose();
      terrain = next;
      scene = createResortScene(canvas, terrain);
      scene.setCamera(camera);
      scene.setXray(xray);
      scene.setQuality(quality);
      hud.setTerrain(terrain);
      selectSpawn('mid_blue');
      url.searchParams.set('resort',id);
      history.replaceState(null, '', url);
      accumulator = 0;
      lastNow = performance.now();
    },
    onDrill(mode) {
      if (mode !== 'free') selectSpawn(activeSpawn);
      if (mode === 'sidestep') {
        physicsState = {...physicsState, headingDeg:90, travelDeg:90};
      }
      drillFrame = ['sidestep','stance','glide'].includes(mode) ? 0 : -90;
      drill = mode;
      hud.setDrill(mode);
    },
    onSelectSpawn: selectSpawn,
    onSelectCamera: selectCamera,
    onToggleXray: toggleXray,
    onToggleAssist: toggleAssist,
    onRecover: doRecover,
    onToggleReplay: toggleReplay,
    onReplayPlayPause: () => {
      if (replay.isReplaying) replay.playing = !replay.playing;
    },
    onReplayRate: (rate: PlaybackRate) => {
      replay.rate = rate;
    },
    onReplaySeek: (u: number) => {
      if (!replay.isReplaying) return;
      replay.playing = false;
      activeReplaySnap = replay.seekNormalized(u);
    },
    onReplayStep: (delta: number) => {
      if (!replay.isReplaying) return;
      replay.playing = false;
      activeReplaySnap = replay.stepFrames(delta);
    },
    onQualityChange: (q: SceneQuality) => {
      quality = q;
      scene.setQuality(q);
    },
  });

  const inputManager = createInputManager(canvas, {
    onCycleCamera: cycleCamera,
    onSelectCamera: selectCamera,
    onToggleXray: toggleXray,
    onToggleReplay: toggleReplay,
    onRecover: doRecover,
    onSelectSpawn: selectSpawn,
    onToggleAssist: toggleAssist,
    onToggleHelp: () => hud.toggleHelp(),
  });

  hud.setSpawns(terrain.spawns, activeSpawn);

  hud.setTerrain(terrain);

  // Initial pose & frame sync
  scene.resize();
  scene.update(physicsState, currentPose, FIXED_DT);

  const onResize = (): void => scene.resize();
  window.addEventListener('resize', onResize);

  let rafId = 0;
  let lastNow = performance.now();
  let accumulator = 0;
  let fpsSmooth = 60;

  const tick = (now: number): void => {
    rafId = requestAnimationFrame(tick);
    const rawDt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
    lastNow = now;
    fpsSmooth = fpsSmooth * 0.9 + (1 / rawDt) * 0.1;

    if (replay.isReplaying) {
      if (replay.playing) {
        const stepped = replay.stepPlayback(rawDt);
        if (stepped) activeReplaySnap = stepped;
      }
      const snap = activeReplaySnap;
      if (snap) {
        const cues = cuesFromPhysics(snap.physics, snap.pose);
        scene.setHighlight(snap.physics.diagnostic.highlightPart);
        scene.update(snap.physics, snap.pose, rawDt, { replay: true });
        scene.render();
        hud.update(snap.physics, snap.pose, snap.input, cues, {
          camera: scene.getCamera(),
          xray: scene.getXray(),
          fps: Math.round(fpsSmooth),
          replay,
        });
      }
      return;
    }

    accumulator = Math.min(accumulator + rawDt, FIXED_DT * 4);
    while (accumulator >= FIXED_DT) {
      currentInput = inputManager.poll(FIXED_DT);
      if (drill !== 'free') {
        const manual = Object.entries(currentInput).some(([key,value]) =>
          key !== 'assistMode' && (value === true || Math.abs(Number(value)) > 0.02));
        if (manual || physicsState.fallen || drillFrame >= 480) {
          drill = 'free';
          hud.setDrill(drill);
        } else {
          if (drillFrame >= 0) currentInput = labInput(currentInput, drill, drillFrame);
          hud.setDrillFrame(++drillFrame);
        }
      }
      physicsState = drill === 'stance'
        ? balanceAtGate(physicsState, currentInput, FIXED_DT)
        : stepPhysics(physicsState, currentInput, terrain, FIXED_DT);
      currentPose = poseFromPhysics(physicsState);
      replay.record({
        time: physicsState.time,
        physics: physicsState,
        pose: currentPose,
        input: currentInput,
      });
      accumulator -= FIXED_DT;
    }

    const cues = cuesFromPhysics(physicsState, currentPose);
    scene.setHighlight(physicsState.diagnostic.highlightPart);
    scene.update(physicsState, currentPose, rawDt, { replay: false });
    scene.render();

    hud.update(physicsState, currentPose, currentInput, cues, {
      camera: scene.getCamera(),
      xray: scene.getXray(),
      fps: Math.round(fpsSmooth),
      replay,
    });
  };

  rafId = requestAnimationFrame(tick);

  // Read-only telemetry hook for automated E2E verification & future Phase 3 debugging
  (window as unknown as Record<string, unknown>).__skiResort = {
    getState: () => physicsState,
    getResort: () => terrain.resortId,
    getDrill: () => drill,
    getPose: () => currentPose,
    getInput: () => currentInput,
    getCamera: () => scene.getCamera(),
    getXray: () => scene.getXray(),
    isReplaying: () => replay.isReplaying,
    getReplayCount: () => replay.frameCount,
    selectSpawn,
    selectCamera,
    toggleXray,
    toggleReplay,
    inputManager,
  };

  window.addEventListener('beforeunload', () => {
    cancelAnimationFrame(rafId);
    window.removeEventListener('resize', onResize);
    inputManager.dispose();
    hud.dispose();
    scene.dispose();
  });
}

boot();
