import './styles.css';
import { drills, type Drill } from '../input/lab-drills';
import { createTrailMap } from './trail-map';
import type { TerrainQuery } from '../core/types';
import {
  TECHNIQUE_LABELS,
  type BodyPose,
  type CameraPreset,
  type ControlCue,
  type SkierControlInput,
  type SkierPhysicsState,
  type SpawnId,
  type SpawnPoint,
  type TrailId,
} from '../core/types';
import { drawFootMap, topZone, ZONE_LABEL } from '../render/foot-map';
import type { PlaybackRate, ReplayController } from '../replay/replay-buffer';
import { DRILL_OPTIONS, type DrillId, type DrillSnapshot } from '../drills/drill-manager';
import type { PoseTelemetry } from '../input/webcam-pose';

export interface HudCallbacks {
  onResort(id:'classic'|'naeba'):Promise<void>;
  onDrill(mode:Drill):void;
  onSelectSpawn(id: SpawnId): void;
  onSelectCamera(preset: CameraPreset): void;
  onToggleXray(): void;
  onToggleAssist(): void;
  onRecover(): void;
  onToggleReplay(): void;
  onReplayPlayPause(): void;
  onReplayRate(rate: PlaybackRate): void;
  onReplaySeek(u: number): void;
  onReplayStep(delta: number): void;
  onQualityChange(q: 'high' | 'low'): void;
  onSelectDrill?(id: DrillId): void;
  onResetDrill?(): void;
  onToggleMouseControl?(): void;
  onToggleComGuide?(): void;
  onToggleWebcam?(): void;
  onCalibrateWebcam?(): void;
}

export interface GameHud {
  update(
    state: SkierPhysicsState,
    pose: BodyPose,
    input: SkierControlInput,
    cues: ControlCue[],
    meta: {
      camera: CameraPreset;
      xray: boolean;
      fps: number;
      replay: ReplayController;
      mouseControl?: boolean;
      comGuide?: boolean;
      drill?: DrillSnapshot;
      webcam?: PoseTelemetry;
    }
  ): void;
  setTerrain(terrain:TerrainQuery):void;
  setDrill(mode:Drill):void;
  setDrillFrame(frame:number):void;
  setSpawns(spawns: readonly SpawnPoint[], activeId: SpawnId): void;
  getWebcamCanvas(): HTMLCanvasElement;
  toggleHelp(): void;
  dispose(): void;
}

const DEFAULT_SPAWNS: readonly { id: SpawnId; name: string }[] = [
  { id: 'green_top', name: '翡翠綠線' },
  { id: 'mid_blue', name: '半山藍線' },
  { id: 'black_top', name: '銀峰陡坡' },
  { id: 'summit', name: '山頂出發' },
];

const CAMERA_OPTIONS: readonly { id: CameraPreset; label: string }[] = [
  { id: 'chase', label: '跟拍' },
  { id: 'action', label: '低角' },
  { id: 'pov', label: '雪鏡 POV' },
  { id: 'side', label: '側面' },
  { id: 'boot', label: '雪靴' },
  { id: 'top', label: '俯瞰' },
  { id: 'orbit', label: '環繞' },
];

const TRAIL_LABEL: Record<TrailId, string> = {
  green: '綠線',
  blue: '藍線',
  black: '黑線',
  offpiste: '道外',
};

const EDGE_LABEL: Record<'flat' | 'inner' | 'outer', string> = {
  flat: '平放',
  inner: '內刃',
  outer: '外刃',
};

function drawSkiAttitude(
  canvas: HTMLCanvasElement,
  state: SkierPhysicsState
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const w = canvas.width;
  const h = canvas.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);

  const cx = w * 0.5;
  const cy = h * 0.52;

  // Subtle reference crosshair
  ctx.strokeStyle = 'rgba(203, 221, 242, 0.16)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx, 6);
  ctx.lineTo(cx, h - 6);
  ctx.moveTo(12, cy);
  ctx.lineTo(w - 12, cy);
  ctx.stroke();

  // Travel vector relative to heading (shows skid angle)
  const skidRad = (-state.skidDeg * Math.PI) / 180;
  const arrowLen = 24;
  const ax = cx + Math.sin(skidRad) * arrowLen;
  const ay = cy - Math.cos(skidRad) * arrowLen;
  ctx.strokeStyle = Math.abs(state.skidDeg) > 12 ? '#f59e0b' : '#38bdf8';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(ax, ay);
  ctx.stroke();

  // Draw left & right skis (top-down, tip pointing UP)
  const drawOneSki = (
    offsetX: number,
    yawDeg: number,
    rollDeg: number,
    carving: boolean
  ) => {
    ctx.save();
    ctx.translate(cx + offsetX, cy);
    // Positive yawDeg turns ski tip toward +X (skier's right = screen right)
    ctx.rotate((yawDeg * Math.PI) / 180);

    const skiW = 7;
    const skiH = 44;
    ctx.fillStyle = '#e2edf8';
    ctx.strokeStyle = '#0f2137';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-skiW / 2, -skiH / 2, skiW, skiH, 3);
    ctx.fill();
    ctx.stroke();

    // Edge highlight bar proportional to rollDeg
    const rollNorm = Math.min(1, Math.abs(rollDeg) / 42);
    if (rollNorm > 0.08) {
      const edgeX = rollDeg > 0 ? skiW / 2 - 2 : -skiW / 2;
      ctx.fillStyle = carving ? '#f59e0b' : 'rgba(245, 158, 11, 0.72)';
      ctx.fillRect(edgeX, -skiH / 2 + 4, 2.2, (skiH - 8) * Math.max(0.35, rollNorm));
    }

    ctx.restore();
  };

  drawOneSki(-16, state.leftSki.yawDeg, state.leftSki.rollDeg, state.leftSki.carving);
  drawOneSki(16, state.rightSki.yawDeg, state.rightSki.rollDeg, state.rightSki.carving);
}

export function createHud(root: HTMLElement, callbacks: HudCallbacks): GameHud {
  const cleanups: Array<() => void> = [];
  const on = <K extends keyof HTMLElementEventMap>(
    el: HTMLElement,
    type: K,
    fn: (ev: HTMLElementEventMap[K]) => void
  ) => {
    el.addEventListener(type, fn);
    cleanups.push(() => el.removeEventListener(type, fn));
  };

  let quality: 'high' | 'low' = 'high';
  let cuesExpanded = false;
  let helpVisible = window.innerWidth >= 1100;
  let frameTick = 0;

  root.innerHTML = '';

  // ─── 1. Top-Left: Spawns + Trail Badge + Slope ───
  const topLeft = document.createElement('div');
  topLeft.className = 'hud-top-left';

  const spawnBar = document.createElement('div');
  spawnBar.className = 'hud-panel hud-spawn-bar';

  const trailStatus = document.createElement('div');
  trailStatus.className = 'hud-panel hud-trail-status';

  const trailBadge = document.createElement('span');
  trailBadge.className = 'hud-trail-badge trail-green';
  const trailDot = document.createElement('span');
  trailDot.className = 'hud-trail-dot';
  const trailText = document.createElement('span');
  trailText.textContent = '綠線';
  trailBadge.append(trailDot, trailText);

  const slopeVal = document.createElement('span');
  slopeVal.className = 'hud-slope-val';
  slopeVal.textContent = '坡度 0°';

  trailStatus.append(trailBadge, slopeVal);
  const resortBar = document.createElement('div');
  resortBar.className = 'hud-panel hud-spawn-bar';
  const map = createTrailMap();
  const notice = document.createElement('span');
  notice.setAttribute('role','status');
  const switches = (['classic','naeba'] as const).map(id => {
    const btn = document.createElement('button');
    btn.className = 'hud-btn';
    btn.textContent = id === 'classic' ? '經典雪場' : '苗場王子';
    on(btn,'click',async () => {
      switches.forEach(b => b.disabled = true);
      notice.textContent = '載入中…';
      try {
        await callbacks.onResort(id);
        notice.textContent = '';
      } catch {
        notice.textContent = '載入失敗，請重試';
      } finally {
        switches.forEach(b => b.disabled = false);
      }
    });
    return btn;
  });
  const demoSelect = document.createElement('select');
  demoSelect.className = 'hud-select';
  const demo = document.createElement('div');
  demo.className = 'hud-panel drill-progress';
  demo.hidden = true;
  const countdown = document.createElement('progress');
  countdown.max = 480;
  demo.append('示範中 · 操作即可接手',countdown);
  demoSelect.setAttribute('aria-label','Ski Lab 動作示範');
  for (const [id,label] of Object.entries(drills))
    demoSelect.add(new Option(id === 'free' ? '自由滑行' : '示範 · '+label,id));
  on(demoSelect,'change',() => {
    callbacks.onDrill(demoSelect.value as Drill);
    demoSelect.blur();
  });
  const winter = document.createElement('button');
  winter.className = 'hud-btn';
  winter.textContent = '苗場 360';
  on(winter, 'click', () => location.assign('./'));
  resortBar.append(winter, ...switches, demoSelect, notice);
  topLeft.append(resortBar,spawnBar,trailStatus,demo);
  root.append(map.panel);
  const setTerrain = (terrain:TerrainQuery) => {
    map.setTerrain(terrain);
    // Beginner gates follow the classic green trail.
    drillSelect.disabled = terrain.resortId === 'naeba';
    drillSelect.title = drillSelect.disabled ? '初學練習情境請切換到經典雪場' : '';
    switches.forEach((btn,i) => {
      const active = i === (terrain.resortId==='naeba'?1:0);
      btn.classList.toggle('is-active',active);
      btn.setAttribute('aria-pressed',String(active));
    });
  };

  // Beginner Drill Card (shown when a training scenario is active)
  const drillCard = document.createElement('div');
  drillCard.className = 'hud-panel hud-drill-card is-hidden';

  const drillHeader = document.createElement('div');
  drillHeader.className = 'hud-drill-header';
  const drillTitleEl = document.createElement('span');
  drillTitleEl.className = 'hud-drill-title';
  const drillProgEl = document.createElement('span');
  drillProgEl.className = 'hud-drill-prog';
  drillHeader.append(drillTitleEl, drillProgEl);

  const drillPromptEl = document.createElement('div');
  drillPromptEl.className = 'hud-drill-prompt';

  const drillMetricsRow = document.createElement('div');
  drillMetricsRow.className = 'hud-drill-metrics';
  const mForeEl = document.createElement('span');
  mForeEl.className = 'hud-drill-pill';
  const mLoadEl = document.createElement('span');
  mLoadEl.className = 'hud-drill-pill';
  const mSkillEl = document.createElement('span');
  mSkillEl.className = 'hud-drill-pill';
  drillMetricsRow.append(mForeEl, mLoadEl, mSkillEl);

  const drillFeedbackEl = document.createElement('div');
  drillFeedbackEl.className = 'hud-drill-feedback is-hidden';

  const drillActionsRow = document.createElement('div');
  drillActionsRow.className = 'hud-drill-actions is-hidden';
  const drillRetryBtn = document.createElement('button');
  drillRetryBtn.type = 'button';
  drillRetryBtn.className = 'hud-btn';
  drillRetryBtn.textContent = '再滑一趟';
  on(drillRetryBtn, 'click', () => callbacks.onResetDrill?.());

  const drillNextBtn = document.createElement('button');
  drillNextBtn.type = 'button';
  drillNextBtn.className = 'hud-btn is-active';
  drillNextBtn.textContent = '下一情境';
  let currentDrillId: DrillId = 'free';
  on(drillNextBtn, 'click', () => {
    const idx = DRILL_OPTIONS.findIndex((d) => d.id === currentDrillId);
    const next = DRILL_OPTIONS[(idx + 1) % DRILL_OPTIONS.length];
    callbacks.onSelectDrill?.(next.id === 'free' ? 'shin_press' : next.id);
  });
  drillActionsRow.append(drillRetryBtn, drillNextBtn);

  drillCard.append(drillHeader, drillPromptEl, drillMetricsRow, drillFeedbackEl, drillActionsRow);
  topLeft.append(drillCard);

  // ─── 2. Top-Right Toolbar ───
  const topRight = document.createElement('div');
  topRight.className = 'hud-panel hud-top-right';

  const drillSelect = document.createElement('select');
  drillSelect.className = 'hud-select hud-drill-select';
  drillSelect.setAttribute('aria-label', '初學練習情境');
  for (const opt of DRILL_OPTIONS) {
    const o = document.createElement('option');
    o.value = opt.id;
    o.textContent = opt.shortLabel;
    drillSelect.appendChild(o);
  }
  on(drillSelect, 'change', () => {
    callbacks.onSelectDrill?.(drillSelect.value as DrillId);
    drillSelect.blur();
  });

  const webcamBtn = document.createElement('button');
  webcamBtn.type = 'button';
  webcamBtn.className = 'hud-btn';
  webcamBtn.textContent = '體感鏡頭';
  webcamBtn.title = '開啟筆電前鏡頭姿勢體感控制（Phase 3）';
  on(webcamBtn, 'click', () => callbacks.onToggleWebcam?.());

  const mouseBtn = document.createElement('button');
  mouseBtn.type = 'button';
  mouseBtn.className = 'hud-btn is-active';
  mouseBtn.textContent = '滑鼠操控';
  mouseBtn.title = '切換滑鼠單手操控或鍵盤操控 (G)';
  on(mouseBtn, 'click', () => callbacks.onToggleMouseControl?.());

  const comBtn = document.createElement('button');
  comBtn.type = 'button';
  comBtn.className = 'hud-btn is-active';
  comBtn.textContent = '重心投影';
  comBtn.title = '顯示或隱藏雪面重心投影點 (L)';
  on(comBtn, 'click', () => callbacks.onToggleComGuide?.());

  const assistBtn = document.createElement('button');
  assistBtn.type = 'button';
  assistBtn.className = 'hud-btn';
  assistBtn.textContent = '教練輔助';
  on(assistBtn, 'click', () => callbacks.onToggleAssist());

  const cameraSelect = document.createElement('select');
  cameraSelect.className = 'hud-select';
  cameraSelect.setAttribute('aria-label', '鏡頭視角');
  for (const opt of CAMERA_OPTIONS) {
    const o = document.createElement('option');
    o.value = opt.id;
    o.textContent = opt.label;
    cameraSelect.appendChild(o);
  }
  on(cameraSelect, 'change', () => {
    callbacks.onSelectCamera(cameraSelect.value as CameraPreset);
    cameraSelect.blur();
  });

  const xrayBtn = document.createElement('button');
  xrayBtn.type = 'button';
  xrayBtn.className = 'hud-btn';
  xrayBtn.textContent = 'X 光骨骼';
  on(xrayBtn, 'click', () => callbacks.onToggleXray());

  const replayBtn = document.createElement('button');
  replayBtn.type = 'button';
  replayBtn.className = 'hud-btn';
  replayBtn.textContent = '10秒重播';
  on(replayBtn, 'click', () => callbacks.onToggleReplay());

  const qualityBtn = document.createElement('button');
  qualityBtn.type = 'button';
  qualityBtn.className = 'hud-btn';
  qualityBtn.textContent = '高畫質';
  on(qualityBtn, 'click', () => {
    quality = quality === 'high' ? 'low' : 'high';
    qualityBtn.textContent = quality === 'high' ? '高畫質' : '流暢';
    callbacks.onQualityChange(quality);
  });

  const helpBtn = document.createElement('button');
  helpBtn.type = 'button';
  helpBtn.className = 'hud-btn is-active';
  helpBtn.textContent = '?';
  helpBtn.title = '顯示或隱藏操作按鍵 (H)';

  const fpsEl = document.createElement('span');
  fpsEl.className = 'hud-fps';
  fpsEl.textContent = '60 FPS';

  topRight.append(
    drillSelect,
    webcamBtn,
    mouseBtn,
    comBtn,
    assistBtn,
    cameraSelect,
    xrayBtn,
    replayBtn,
    qualityBtn,
    helpBtn,
    fpsEl
  );

  // ─── 3. Collapsible Compact Keybind Strip ───
  const keybindStrip = document.createElement('div');
  keybindStrip.className = 'hud-panel hud-keybind-strip';
  const webcamHints: readonly [string, string][] = [
    ['身體左右移', '轉向立刃'],
    ['前壓 / 後躲', '靴舌前壓 / 後座'],
    ['下蹲→站起', '引伸卸重換刃'],
    ['張開雙腳/手', '犁式八字（收回平行）'],
    ['K', '重新校準站姿'],
    ['X', 'X光'],
    ['Tab', '重播'],
  ];
  const mouseHints: readonly [string, string][] = [
    ['滑鼠左右', '轉向立刃'],
    ['滑鼠上下', '上壓靴舌 / 下後座'],
    ['左鍵壓→放', '下蹲 / 站起卸重'],
    ['按住右鍵', '犁式八字（放開收平行）'],
    ['滾輪', '基礎八字'],
    ['G', '切鍵盤'],
    ['L', '重心投影'],
    ['X', 'X光'],
    ['Tab', '重播'],
  ];
  const keyHints: readonly [string, string][] = [
    ['A / D', '立刃'],
    ['Q / E', '推板'],
    ['按住 V', '犁式八字'],
    ['[ / ]', '基礎八字'],
    ['Space', '下蹲/放開換刃'],
    ['W / S', '前後重心'],
    ['F', '點杖'],
    ['Shift+S', '急煞'],
    ['G', '切滑鼠'],
    ['L', '重心投影'],
    ['C', '鏡頭'],
    ['X', 'X光'],
    ['Tab', '重播'],
  ];
  let renderedStripMode: 'webcam' | 'mouse' | 'keyboard' | null = null;
  const renderKeybindStrip = (mode: 'webcam' | 'mouse' | 'keyboard') => {
    if (renderedStripMode === mode) return;
    renderedStripMode = mode;
    keybindStrip.innerHTML = '';
    const list = mode === 'webcam' ? webcamHints : mode === 'mouse' ? mouseHints : keyHints;
    for (const [key, desc] of list) {
      const item = document.createElement('span');
      item.className = 'hud-key-item';
      const cap = document.createElement('span');
      cap.className = 'hud-keycap';
      cap.textContent = key;
      const label = document.createElement('span');
      label.textContent = desc;
      item.append(cap, label);
      keybindStrip.appendChild(item);
    }
  };
  renderKeybindStrip('mouse');

  const toggleHelp = () => {
    helpVisible = !helpVisible;
    keybindStrip.classList.toggle('is-hidden', !helpVisible);
    helpBtn.classList.toggle('is-active', helpVisible);
  };
  keybindStrip.classList.toggle('is-hidden', !helpVisible);
  helpBtn.classList.toggle('is-active', helpVisible);
  on(helpBtn, 'click', toggleHelp);

  // ─── 4. Bottom-Left Biomechanics & Foot-Map Panel ───
  const bottomLeft = document.createElement('div');
  bottomLeft.className = 'hud-panel hud-bottom-left';

  const bioHeader = document.createElement('div');
  bioHeader.className = 'hud-bio-header';
  const bioTitle = document.createElement('span');
  bioTitle.textContent = '雙腳足底壓力與立刃';
  const bioNormalG = document.createElement('span');
  bioNormalG.className = 'hud-bio-sub';
  bioNormalG.textContent = '1.00 G';
  bioHeader.append(bioTitle, bioNormalG);

  const feetGrid = document.createElement('div');
  feetGrid.className = 'hud-feet-grid';

  const makeFootCol = (sideLabel: string) => {
    const col = document.createElement('div');
    col.className = 'hud-foot-col';

    const title = document.createElement('div');
    title.className = 'hud-foot-title';
    const nameEl = document.createElement('span');
    nameEl.textContent = sideLabel;
    const loadEl = document.createElement('span');
    loadEl.className = 'hud-foot-load';
    loadEl.textContent = '50%';
    title.append(nameEl, loadEl);

    const canvas = document.createElement('canvas');
    canvas.className = 'hud-foot-canvas';
    canvas.width = 100;
    canvas.height = 240;

    const meta = document.createElement('div');
    meta.className = 'hud-foot-meta';
    const edgeEl = document.createElement('span');
    edgeEl.textContent = '平放';
    const zoneEl = document.createElement('span');
    zoneEl.textContent = '腳掌';
    meta.append(edgeEl, zoneEl);

    const shinRow = document.createElement('div');
    shinRow.className = 'hud-shin-row';
    const shinLabel = document.createElement('div');
    shinLabel.className = 'hud-shin-label';
    const shinName = document.createElement('span');
    shinName.textContent = '靴舌壓';
    const shinPct = document.createElement('span');
    shinPct.textContent = '0%';
    shinLabel.append(shinName, shinPct);
    const shinTrack = document.createElement('div');
    shinTrack.className = 'hud-shin-track';
    const shinFill = document.createElement('div');
    shinFill.className = 'hud-shin-fill';
    shinTrack.appendChild(shinFill);
    shinRow.append(shinLabel, shinTrack);

    col.append(title, canvas, meta, shinRow);
    return { col, loadEl, canvas, edgeEl, zoneEl, shinPct, shinFill };
  };

  const leftFootUI = makeFootCol('左腳');
  const rightFootUI = makeFootCol('右腳');
  feetGrid.append(leftFootUI.col, rightFootUI.col);

  const attitudeBox = document.createElement('div');
  attitudeBox.className = 'hud-attitude-box';
  const attitudeCanvas = document.createElement('canvas');
  attitudeCanvas.className = 'hud-attitude-canvas';
  attitudeCanvas.width = 116;
  attitudeCanvas.height = 68;

  const attitudeStats = document.createElement('div');
  attitudeStats.className = 'hud-attitude-stats';
  const wedgeStat = document.createElement('div');
  wedgeStat.innerHTML = '八字 <strong>0°</strong>';
  const rollStat = document.createElement('div');
  rollStat.innerHTML = '立刃 <strong>0° / 0°</strong>';
  const skidStat = document.createElement('div');
  skidStat.innerHTML = '滑移 <strong>0°</strong>';
  attitudeStats.append(wedgeStat, rollStat, skidStat);
  attitudeBox.append(attitudeCanvas, attitudeStats);

  bottomLeft.append(bioHeader, feetGrid, attitudeBox);

  // ─── 5. Bottom-Center Telemetry, Cues & Replay Bar ───
  const bottomCenter = document.createElement('div');
  bottomCenter.className = 'hud-bottom-center';

  // Replay Bar (hidden unless replaying)
  const replayBar = document.createElement('div');
  replayBar.className = 'hud-panel hud-replay-bar is-hidden';

  const replayControls = document.createElement('div');
  replayControls.className = 'hud-replay-controls';

  const replayPlayGroup = document.createElement('div');
  replayPlayGroup.className = 'hud-replay-group';

  const replayPlayBtn = document.createElement('button');
  replayPlayBtn.type = 'button';
  replayPlayBtn.className = 'hud-btn';
  replayPlayBtn.textContent = '暫停';
  on(replayPlayBtn, 'click', () => callbacks.onReplayPlayPause());

  const stepBackBtn = document.createElement('button');
  stepBackBtn.type = 'button';
  stepBackBtn.className = 'hud-btn';
  stepBackBtn.textContent = '-1格';
  on(stepBackBtn, 'click', () => callbacks.onReplayStep(-1));

  const stepFwdBtn = document.createElement('button');
  stepFwdBtn.type = 'button';
  stepFwdBtn.className = 'hud-btn';
  stepFwdBtn.textContent = '+1格';
  on(stepFwdBtn, 'click', () => callbacks.onReplayStep(1));

  replayPlayGroup.append(replayPlayBtn, stepBackBtn, stepFwdBtn);

  const replayRateGroup = document.createElement('div');
  replayRateGroup.className = 'hud-replay-group';
  const rateButtons = new Map<PlaybackRate, HTMLButtonElement>();
  const rates: readonly [PlaybackRate, string][] = [
    [1, '1×'],
    [0.5, '½×'],
    [0.25, '¼×'],
  ];
  for (const [r, label] of rates) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'hud-btn';
    b.textContent = label;
    on(b, 'click', () => callbacks.onReplayRate(r));
    rateButtons.set(r, b);
    replayRateGroup.appendChild(b);
  }

  const exitReplayBtn = document.createElement('button');
  exitReplayBtn.type = 'button';
  exitReplayBtn.className = 'hud-btn is-active';
  exitReplayBtn.textContent = '返回即時滑雪 (Tab)';
  on(exitReplayBtn, 'click', () => callbacks.onToggleReplay());

  replayControls.append(replayPlayGroup, replayRateGroup, exitReplayBtn);

  const scrubberRow = document.createElement('div');
  scrubberRow.className = 'hud-replay-scrubber-row';
  const scrubber = document.createElement('input');
  scrubber.type = 'range';
  scrubber.className = 'hud-replay-range';
  scrubber.min = '0';
  scrubber.max = '1000';
  scrubber.step = '1';
  scrubber.value = '0';
  on(scrubber, 'input', () => {
    callbacks.onReplaySeek(Number(scrubber.value) / 1000);
  });

  const replayTimeEl = document.createElement('span');
  replayTimeEl.className = 'hud-replay-time';
  replayTimeEl.textContent = '0.0s / 0.0s';
  scrubberRow.append(scrubber, replayTimeEl);

  replayBar.append(replayControls, scrubberRow);

  // Expandable 5-part Body Cues Panel
  const cuesPanel = document.createElement('div');
  cuesPanel.className = 'hud-panel hud-cues-panel is-hidden';

  // Telemetry & Technique Banner
  const telemetryCard = document.createElement('div');
  telemetryCard.className = 'hud-panel hud-telemetry-card';

  const telemetryTop = document.createElement('div');
  telemetryTop.className = 'hud-telemetry-top';

  const speedBlock = document.createElement('div');
  speedBlock.className = 'hud-speed-block';
  const speedVal = document.createElement('span');
  speedVal.className = 'hud-speed-val';
  speedVal.textContent = '0';
  const speedUnit = document.createElement('span');
  speedUnit.className = 'hud-speed-unit';
  speedUnit.textContent = 'km/h';
  speedBlock.append(speedVal, speedUnit);

  const techName = document.createElement('span');
  techName.className = 'hud-technique-name';
  techName.textContent = TECHNIQUE_LABELS.stance;

  const cuesToggleBtn = document.createElement('button');
  cuesToggleBtn.type = 'button';
  cuesToggleBtn.className = 'hud-btn hud-cues-toggle';
  cuesToggleBtn.textContent = '動作細節';
  on(cuesToggleBtn, 'click', () => {
    cuesExpanded = !cuesExpanded;
    cuesPanel.classList.toggle('is-hidden', !cuesExpanded);
    cuesToggleBtn.classList.toggle('is-active', cuesExpanded);
  });

  telemetryTop.append(speedBlock, techName, cuesToggleBtn);

  const diagnosticEl = document.createElement('div');
  diagnosticEl.className = 'hud-diagnostic';
  diagnosticEl.textContent = '雙板平放，按 A / D 立刃轉彎或按住 V 犁式控速';

  const recoverBtn = document.createElement('button');
  recoverBtn.type = 'button';
  recoverBtn.className = 'hud-btn hud-recover-btn is-hidden';
  recoverBtn.textContent = '按 R 原地起身';
  on(recoverBtn, 'click', () => callbacks.onRecover());

  telemetryCard.append(telemetryTop, diagnosticEl, recoverBtn);
  bottomCenter.append(replayBar, cuesPanel, telemetryCard);

  // ─── 6. Bottom-Right Webcam Pose PiP Panel (Phase 3) ───
  const webcamPanel = document.createElement('div');
  webcamPanel.className = 'hud-panel hud-webcam-panel is-hidden';

  const webcamHeader = document.createElement('div');
  webcamHeader.className = 'hud-webcam-header';
  const webcamStatusEl = document.createElement('span');
  webcamStatusEl.className = 'hud-webcam-status';
  webcamStatusEl.textContent = '體感鏡頭待機';
  const webcamHeaderBtns = document.createElement('div');
  webcamHeaderBtns.className = 'hud-webcam-btns';

  const webcamCalBtn = document.createElement('button');
  webcamCalBtn.type = 'button';
  webcamCalBtn.className = 'hud-btn';
  webcamCalBtn.textContent = '重校 (K)';
  on(webcamCalBtn, 'click', () => callbacks.onCalibrateWebcam?.());

  const webcamCloseBtn = document.createElement('button');
  webcamCloseBtn.type = 'button';
  webcamCloseBtn.className = 'hud-btn';
  webcamCloseBtn.textContent = '關閉';
  on(webcamCloseBtn, 'click', () => callbacks.onToggleWebcam?.());

  webcamHeaderBtns.append(webcamCalBtn, webcamCloseBtn);
  webcamHeader.append(webcamStatusEl, webcamHeaderBtns);

  const webcamCanvas = document.createElement('canvas');
  webcamCanvas.className = 'hud-webcam-canvas';
  webcamCanvas.width = 224;
  webcamCanvas.height = 140;

  const webcamMsgEl = document.createElement('div');
  webcamMsgEl.className = 'hud-webcam-msg is-hidden';

  const webcamMetersEl = document.createElement('div');
  webcamMetersEl.className = 'hud-webcam-meters';
  const wmEdge = document.createElement('span');
  const wmFore = document.createElement('span');
  const wmFlex = document.createElement('span');
  const wmWedge = document.createElement('span');
  webcamMetersEl.append(wmEdge, wmFore, wmFlex, wmWedge);

  webcamPanel.append(webcamHeader, webcamCanvas, webcamMsgEl, webcamMetersEl);

  const topRightStack = document.createElement('div');
  topRightStack.className = 'hud-top-right-stack';
  topRightStack.append(topRight, keybindStrip);

  root.append(topLeft, topRightStack, bottomLeft, bottomCenter, webcamPanel);

  // Spawn buttons management
  const spawnButtons = new Map<SpawnId, HTMLButtonElement>();
  const renderSpawnButtons = (
    spawns: readonly { id: SpawnId; name: string }[],
    activeId?: SpawnId
  ) => {
    spawnBar.innerHTML = '';
    spawnButtons.clear();
    for (const sp of spawns) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hud-btn';
      btn.textContent = sp.name;
      if (sp.id === activeId) btn.classList.add('is-active');
      btn.addEventListener('click', () => {
        for (const [id, b] of spawnButtons) {
          b.classList.toggle('is-active', id === sp.id);
        }
        callbacks.onSelectSpawn(sp.id);
      });
      spawnButtons.set(sp.id, btn);
      spawnBar.appendChild(btn);
    }
  };
  renderSpawnButtons(DEFAULT_SPAWNS, 'mid_blue');

  const setSpawns = (spawns: readonly SpawnPoint[], activeId: SpawnId): void => {
    renderSpawnButtons(spawns, activeId);
  };

  const update = (
    state: SkierPhysicsState,
    pose: BodyPose,
    input: SkierControlInput,
    cues: ControlCue[],
    meta: {
      camera: CameraPreset;
      xray: boolean;
      fps: number;
      replay: ReplayController;
      mouseControl?: boolean;
      comGuide?: boolean;
      drill?: DrillSnapshot;
      webcam?: PoseTelemetry;
    }
  ): void => {
    frameTick++;

    // Top-left trail & slope
    const trail = state.terrain.trail;
    trailBadge.className = `hud-trail-badge trail-${trail}`;
    trailText.textContent = state.terrain.route ?? TRAIL_LABEL[trail];
    map.update(state);
    demoSelect.disabled = meta.replay.isReplaying;
    demo.hidden = demoSelect.value === 'free' || meta.replay.isReplaying;
    slopeVal.textContent = `坡度 ${Math.round(state.terrain.slopeDeg)}°`;

    // Top-right states
    const wc = meta.webcam;
    const wcOn = Boolean(wc && wc.status !== 'idle');
    webcamBtn.classList.toggle('is-active', wcOn);
    webcamBtn.textContent =
      wc?.status === 'loading'
        ? '載入模型…'
        : wc?.status === 'calibrating'
          ? '校準中…'
          : wc?.status === 'active'
            ? '體感 ON'
            : '體感鏡頭';

    const isMouse = meta.mouseControl ?? true;
    const isCom = meta.comGuide ?? true;
    mouseBtn.textContent = isMouse ? '滑鼠操控' : '鍵盤操控';
    mouseBtn.classList.toggle('is-active', isMouse);
    comBtn.classList.toggle('is-active', isCom);
    renderKeybindStrip(wc?.status === 'active' || wc?.status === 'calibrating' ? 'webcam' : isMouse ? 'mouse' : 'keyboard');

    // Bottom-right webcam PiP panel
    if (wc) {
      webcamPanel.classList.toggle('is-hidden', wc.status === 'idle');
      if (wc.status === 'loading') {
        webcamStatusEl.textContent = '載入 MediaPipe 姿勢模型…';
        webcamMsgEl.classList.remove('is-hidden');
        webcamMsgEl.textContent = '首次開啟需下載約 5MB 模型，請允許瀏覽器使用攝影機。';
      } else if (wc.status === 'calibrating') {
        const pct = Math.round(wc.calibrateProgress * 100);
        webcamStatusEl.textContent = `站姿校準中 ${pct}%`;
        webcamMsgEl.classList.remove('is-hidden');
        webcamMsgEl.textContent = '請自然站直面對鏡頭 1.5 秒，雙腳與肩同寬…';
      } else if (wc.status === 'error') {
        webcamStatusEl.textContent = '體感鏡頭無法使用';
        webcamMsgEl.classList.remove('is-hidden');
        webcamMsgEl.textContent = wc.errorMessage || '攝影機啟動失敗';
      } else if (wc.status === 'active') {
        webcamStatusEl.textContent = wc.fullBody ? '全身追蹤 ON' : '上半身追蹤 ON';
        webcamMsgEl.classList.add('is-hidden');
        wmEdge.textContent = `左右 ${wc.edge >= 0 ? '+' : ''}${Math.round(wc.edge * 100)}%`;
        wmFore.textContent = `前後 ${wc.foreAft >= 0 ? '前壓' : '後座'} ${Math.round(Math.abs(wc.foreAft) * 100)}%`;
        wmFlex.textContent = wc.flex < -0.2 ? '引伸卸重' : `屈膝 ${Math.round(Math.max(0, wc.flex) * 100)}%`;
        wmWedge.textContent = `八字 ${Math.round(wc.wedgeDeg)}°`;
      }
    }

    assistBtn.textContent = input.assistMode === 'pro' ? 'Pro 全手動' : '教練輔助';
    assistBtn.classList.toggle('is-active', input.assistMode === 'pro');
    if (cameraSelect.value !== meta.camera) {
      cameraSelect.value = meta.camera;
    }
    xrayBtn.classList.toggle('is-active', meta.xray);
    replayBtn.classList.toggle('is-active', meta.replay.isReplaying);
    fpsEl.textContent = `${Math.round(meta.fps)} FPS`;

    // Drill card update
    const drill = meta.drill;
    if (drill) {
      currentDrillId = drill.id;
      if (drillSelect.value !== drill.id) {
        drillSelect.value = drill.id;
      }
      drillCard.classList.toggle('is-hidden', !drill.active);
      if (drill.active) {
        drillTitleEl.textContent = drill.name;
        drillProgEl.textContent = drill.completed
          ? `完成・評級 ${drill.grade} (${drill.score}分)`
          : `第 ${drill.gateIndex} / ${drill.totalGates} 門`;
        drillPromptEl.textContent = drill.completed ? drill.summaryText : drill.stepPrompt;

        mForeEl.textContent = drill.metrics.foreAftOk ? '靴舌前壓 OK' : '注意後座';
        mForeEl.className = `hud-drill-pill ${drill.metrics.foreAftOk ? 'is-ok' : 'is-warn'}`;

        mLoadEl.textContent = `外腳 ${drill.metrics.outsideLoadPct}%`;
        mLoadEl.className = `hud-drill-pill ${drill.metrics.outsideLoadOk ? 'is-ok' : ''}`;

        mSkillEl.textContent = drill.metrics.skillDone
          ? `${drill.metrics.skillLabel} 達標`
          : drill.metrics.skillLabel;
        mSkillEl.className = `hud-drill-pill ${drill.metrics.skillDone ? 'is-ok' : ''}`;

        const hasFb = Boolean(drill.lastGateFeedback);
        drillFeedbackEl.classList.toggle('is-hidden', !hasFb);
        if (hasFb) drillFeedbackEl.textContent = drill.lastGateFeedback;

        drillActionsRow.classList.toggle('is-hidden', !drill.completed);
      }
    }

    // Bottom-center telemetry & diagnostic
    speedVal.textContent = `${Math.round(state.speedMs * 3.6)}`;
    techName.textContent = TECHNIQUE_LABELS[state.technique] ?? state.technique;

    diagnosticEl.textContent = state.diagnostic.message;
    diagnosticEl.className =
      state.diagnostic.severity === 'warn'
        ? 'hud-diagnostic sev-warn'
        : state.diagnostic.severity === 'good'
          ? 'hud-diagnostic sev-good'
          : 'hud-diagnostic';

    recoverBtn.classList.toggle('is-hidden', !state.fallen);

    // 5-part body cues (only update DOM when visible)
    if (cuesExpanded && frameTick % 4 === 0) {
      cuesPanel.innerHTML = '';
      for (const cue of cues) {
        const row = document.createElement('div');
        row.className = 'hud-cue-row';
        const lbl = document.createElement('span');
        lbl.className = 'hud-cue-label';
        lbl.textContent = cue.label;
        const txt = document.createElement('span');
        txt.className = 'hud-cue-text';
        txt.textContent = cue.text;
        row.append(lbl, txt);
        cuesPanel.appendChild(row);
      }
    }

    // Replay bar
    const replaying = meta.replay.isReplaying;
    replayBar.classList.toggle('is-hidden', !replaying);
    if (replaying) {
      replayPlayBtn.textContent = meta.replay.playing ? '暫停' : '播放';
      for (const [r, btn] of rateButtons) {
        btn.classList.toggle('is-active', meta.replay.rate === r);
      }
      const dur = meta.replay.duration;
      const u = dur > 0 ? meta.replay.currentTime / dur : 0;
      scrubber.value = String(Math.round(Math.max(0, Math.min(1, u)) * 1000));
      replayTimeEl.textContent = `${meta.replay.currentTime.toFixed(1)}s / ${dur.toFixed(1)}s`;
    }

    // Bottom-left biomechanics & foot-map (redraw at ~30Hz for crisp performance)
    if (frameTick % 2 === 1) {
      bioNormalG.textContent = `${state.normalG.toFixed(2)} G`;

      const totalLoad = Math.max(0.001, pose.left.load + pose.right.load);
      const leftPct = Math.round((pose.left.load / totalLoad) * 100);
      const rightPct = 100 - leftPct;

      leftFootUI.loadEl.textContent = `${leftPct}%`;
      rightFootUI.loadEl.textContent = `${rightPct}%`;
      leftFootUI.edgeEl.textContent = EDGE_LABEL[pose.left.edge];
      rightFootUI.edgeEl.textContent = EDGE_LABEL[pose.right.edge];
      leftFootUI.zoneEl.textContent = ZONE_LABEL[topZone(pose.left.pressure)];
      rightFootUI.zoneEl.textContent = ZONE_LABEL[topZone(pose.right.pressure)];

      const lShin = Math.round(Math.max(0, Math.min(1, pose.left.shinPressure)) * 100);
      const rShin = Math.round(Math.max(0, Math.min(1, pose.right.shinPressure)) * 100);
      leftFootUI.shinPct.textContent = `${lShin}%`;
      rightFootUI.shinPct.textContent = `${rShin}%`;
      leftFootUI.shinFill.style.width = `${lShin}%`;
      rightFootUI.shinFill.style.width = `${rShin}%`;

      drawFootMap(leftFootUI.canvas, pose.left.pressure, {
        side: 'left',
        load: pose.left.load,
      });
      drawFootMap(rightFootUI.canvas, pose.right.pressure, {
        side: 'right',
        load: pose.right.load,
      });

      drawSkiAttitude(attitudeCanvas, state);
      wedgeStat.innerHTML = `八字 <strong>${Math.round(state.wedgeDeg)}°</strong>`;
      rollStat.innerHTML = `立刃 <strong>${Math.round(state.leftSki.rollDeg)}° / ${Math.round(state.rightSki.rollDeg)}°</strong>`;
      skidStat.innerHTML = `滑移 <strong>${Math.round(Math.abs(state.skidDeg))}°</strong>`;
    }
  };

  const dispose = (): void => {
    for (const fn of cleanups) fn();
    cleanups.length = 0;
    root.innerHTML = '';
  };

  return {
    update,
    setSpawns,
    setTerrain,
    setDrillFrame(frame) { countdown.value = Math.max(0,frame); },
    setDrill(mode) {
      demoSelect.value = mode;
      demo.hidden = mode === 'free';
      countdown.value = 0;
    },
    getWebcamCanvas: () => webcamCanvas,
    toggleHelp,
    dispose,
  };
}
