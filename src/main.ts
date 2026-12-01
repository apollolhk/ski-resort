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
import { createDrillController, type DrillId } from './drills/drill-manager';
import { createWebcamPoseProvider } from './input/webcam-pose';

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

function boot(): void {
  const canvas = document.getElementById('resort-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root') as HTMLElement | null;
  if (!canvas || !hudRoot) {
    throw new Error('Missing #resort-canvas or #hud-root in index.html');
  }

  const terrain = createResortTerrain();
  const scene = createResortScene(canvas, terrain);
  const drill = createDrillController(terrain, scene.getWorldRoot());
  scene.addOverlay(drill);
  const replay = new ReplayController(10, 60);

  let activeSpawn: SpawnId = 'green_top';
  let physicsState: SkierPhysicsState = createInitialPhysicsState(terrain, activeSpawn);
  let currentInput: SkierControlInput = defaultControlInput('assisted');
  let currentPose = poseFromPhysics(physicsState);
  let activeReplaySnap: ReplaySnapshot | null = null;

  const selectSpawn = (id: SpawnId): void => {
    activeSpawn = id;
    if (replay.isReplaying) {
      replay.exitReplay();
      activeReplaySnap = null;
    }
    replay.clear();
    inputManager.resetState();
    physicsState = createInitialPhysicsState(terrain, id);
    currentPose = poseFromPhysics(physicsState);
    scene.clearTracks();
    if (drill.getDrillId() !== 'free') {
      drill.resetRun();
    }
    hud.setSpawns(terrain.spawns, activeSpawn);
  };

  const selectDrill = (id: DrillId): void => {
    const opt = drill.setDrill(id);
    if (id !== 'free') {
      selectSpawn(opt.spawnId);
    }
  };

  const resetDrill = (): void => {
    const id = drill.getDrillId();
    if (id === 'free') return;
    const opt = drill.setDrill(id);
    selectSpawn(opt.spawnId);
  };

  const toggleMouseControl = (): void => {
    const next = !inputManager.getMouseControlEnabled();
    inputManager.setMouseControlEnabled(next);
    scene.setCameraDragEnabled(!next);
  };

  const toggleComGuide = (): void => {
    scene.setComGuide(!scene.getComGuide());
  };

  let mouseBeforeWebcam = true;
  const toggleWebcam = (): void => {
    const tel = webcamPose.getTelemetry();
    if (tel.status !== 'idle') {
      webcamPose.disable();
      inputManager.setMouseControlEnabled(mouseBeforeWebcam);
      scene.setCameraDragEnabled(!mouseBeforeWebcam);
      return;
    }
    mouseBeforeWebcam = inputManager.getMouseControlEnabled();
    inputManager.setMouseControlEnabled(false);
    scene.setCameraDragEnabled(false);
    void webcamPose.enable().then((ok) => {
      if (!ok) {
        inputManager.setMouseControlEnabled(mouseBeforeWebcam);
        scene.setCameraDragEnabled(!mouseBeforeWebcam);
      }
    });
  };

  const calibrateWebcam = (): void => {
    if (webcamPose.active) {
      webcamPose.startCalibration();
    }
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
      scene.setQuality(q);
    },
    onSelectDrill: selectDrill,
    onResetDrill: resetDrill,
    onToggleMouseControl: toggleMouseControl,
    onToggleComGuide: toggleComGuide,
    onToggleWebcam: toggleWebcam,
    onCalibrateWebcam: calibrateWebcam,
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
    onToggleMouseControl: toggleMouseControl,
    onToggleComGuide: toggleComGuide,
    onCalibratePose: calibrateWebcam,
  });

  const webcamPose = createWebcamPoseProvider(() => inputManager.getAssistMode());
  webcamPose.setPreviewCanvas(hud.getWebcamCanvas());
  inputManager.registerProvider(webcamPose);

  scene.setCameraDragEnabled(!inputManager.getMouseControlEnabled());
  hud.setSpawns(terrain.spawns, activeSpawn);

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
          mouseControl: inputManager.getMouseControlEnabled(),
          comGuide: scene.getComGuide(),
          drill: drill.getSnapshot(),
          webcam: webcamPose.getTelemetry(),
        });
      }
      return;
    }

    accumulator = Math.min(accumulator + rawDt, FIXED_DT * 4);
    while (accumulator >= FIXED_DT) {
      currentInput = inputManager.poll(FIXED_DT);
      physicsState = stepPhysics(physicsState, currentInput, terrain, FIXED_DT);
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
      mouseControl: inputManager.getMouseControlEnabled(),
      comGuide: scene.getComGuide(),
      drill: drill.getSnapshot(),
      webcam: webcamPose.getTelemetry(),
    });
  };

  rafId = requestAnimationFrame(tick);

  // Read-only telemetry hook for automated E2E verification & future Phase 3 debugging
  (window as unknown as Record<string, unknown>).__skiResort = {
    getState: () => physicsState,
    getPose: () => currentPose,
    getInput: () => currentInput,
    getCamera: () => scene.getCamera(),
    getXray: () => scene.getXray(),
    getComGuide: () => scene.getComGuide(),
    getMouseControl: () => inputManager.getMouseControlEnabled(),
    getDrillSnapshot: () => drill.getSnapshot(),
    getWebcamTelemetry: () => webcamPose.getTelemetry(),
    isReplaying: () => replay.isReplaying,
    getReplayCount: () => replay.frameCount,
    selectSpawn,
    selectDrill,
    resetDrill,
    selectCamera,
    toggleXray,
    toggleComGuide,
    toggleMouseControl,
    toggleWebcam,
    calibrateWebcam,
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
