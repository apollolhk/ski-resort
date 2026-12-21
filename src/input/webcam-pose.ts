/**
 * Phase 3：前鏡頭體感控制（Webcam Pose InputProvider）。
 * 透過 @mediapipe/tasks-vision PoseLandmarker 即時追蹤使用者站姿，
 * 將真實的「左右移重心、前壓靴舌／後座、屈膝壓低→站起卸重、八字開合」映射到 SkierControlInput。
 *
 * 設計重點：
 * 1. Lazy-load MediaPipe（按下開啟才載入），零冷啟動負擔。
 * 2. 相對比例校準（Calibration）：以使用者中立站姿的肩寬與髖線為基準，不受站距與身高影響。
 * 3. 自動支援「全身追蹤」（雙腳張開控八字）與「上半身備援」（雙手展開控八字），客廳或書桌前皆可練。
 */
import type { InputProvider, SkierControlInput } from '../core/types';

export interface PoseLandmarkLike {
  x: number;
  y: number;
  z?: number;
  visibility?: number;
}

export interface PoseCalibration {
  centerX: number;
  shoulderY: number;
  hipY: number;
  shoulderWidth: number;
  ankleWidth: number;
  wristSpan: number;
  fullBody: boolean;
}

export interface PoseTelemetry {
  readonly status: 'idle' | 'loading' | 'calibrating' | 'active' | 'error';
  readonly errorMessage: string;
  readonly fullBody: boolean;
  readonly calibrated: boolean;
  readonly calibrateProgress: number; // 0..1
  readonly edge: number;
  readonly foreAft: number;
  readonly flex: number;
  readonly wedgeDeg: number;
}

export interface ExtractedPoseMetrics {
  centerX: number;
  shoulderY: number;
  hipY: number;
  shoulderWidth: number;
  ankleWidth: number;
  wristSpan: number;
  fullBody: boolean;
  valid: boolean;
}

const LM = {
  NOSE: 0,
  L_SHOULDER: 11,
  R_SHOULDER: 12,
  L_ELBOW: 13,
  R_ELBOW: 14,
  L_WRIST: 15,
  R_WRIST: 16,
  L_HIP: 23,
  R_HIP: 24,
  L_KNEE: 25,
  R_KNEE: 26,
  L_ANKLE: 27,
  R_ANKLE: 28,
} as const;

const SKELETON_EDGES: readonly [number, number][] = [
  [LM.L_SHOULDER, LM.R_SHOULDER],
  [LM.L_SHOULDER, LM.L_ELBOW],
  [LM.L_ELBOW, LM.L_WRIST],
  [LM.R_SHOULDER, LM.R_ELBOW],
  [LM.R_ELBOW, LM.R_WRIST],
  [LM.L_SHOULDER, LM.L_HIP],
  [LM.R_SHOULDER, LM.R_HIP],
  [LM.L_HIP, LM.R_HIP],
  [LM.L_HIP, LM.L_KNEE],
  [LM.L_KNEE, LM.L_ANKLE],
  [LM.R_HIP, LM.R_KNEE],
  [LM.R_KNEE, LM.R_ANKLE],
];

const MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const WASM_ROOT = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/wasm';

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function deadzone(v: number, dz: number): number {
  if (Math.abs(v) <= dz) return 0;
  return (Math.sign(v) * (Math.abs(v) - dz)) / (1 - dz);
}

function vis(lm: PoseLandmarkLike | undefined): number {
  if (!lm) return 0;
  return lm.visibility === undefined ? 1 : lm.visibility;
}

/** 純函式：從 33 個 Pose Landmarks 擷取身體幾何特徵（便於單元測試與校準） */
export function extractPoseMetrics(landmarks: readonly PoseLandmarkLike[]): ExtractedPoseMetrics {
  const ls = landmarks[LM.L_SHOULDER];
  const rs = landmarks[LM.R_SHOULDER];
  const lh = landmarks[LM.L_HIP];
  const rh = landmarks[LM.R_HIP];
  const lw = landmarks[LM.L_WRIST];
  const rw = landmarks[LM.R_WRIST];
  const la = landmarks[LM.L_ANKLE];
  const ra = landmarks[LM.R_ANKLE];

  if (!ls || !rs || vis(ls) < 0.35 || vis(rs) < 0.35) {
    return {
      centerX: 0.5,
      shoulderY: 0.35,
      hipY: 0.6,
      shoulderWidth: 0.2,
      ankleWidth: 0.16,
      wristSpan: 0.3,
      fullBody: false,
      valid: false,
    };
  }

  const shoulderWidth = Math.max(0.05, Math.hypot(ls.x - rs.x, ls.y - rs.y));
  const shoulderX = (ls.x + rs.x) * 0.5;
  const shoulderY = (ls.y + rs.y) * 0.5;

  const hasHips = Boolean(lh && rh && vis(lh) >= 0.35 && vis(rh) >= 0.35);
  const hipX = hasHips ? (lh!.x + rh!.x) * 0.5 : shoulderX;
  const hipY = hasHips ? (lh!.y + rh!.y) * 0.5 : shoulderY + shoulderWidth * 1.45;

  // 重心橫向中心採 60% 髖部 + 40% 肩部，反映真實骨盆橫移
  const centerX = hasHips ? hipX * 0.6 + shoulderX * 0.4 : shoulderX;

  const fullBody = Boolean(la && ra && vis(la) >= 0.45 && vis(ra) >= 0.45);
  const ankleWidth = fullBody ? Math.abs(la!.x - ra!.x) : shoulderWidth * 0.85;

  const hasWrists = Boolean(lw && rw && vis(lw) >= 0.3 && vis(rw) >= 0.3);
  const wristSpan = hasWrists ? Math.abs(lw!.x - rw!.x) : shoulderWidth * 1.2;

  return {
    centerX,
    shoulderY,
    hipY,
    shoulderWidth,
    ankleWidth,
    wristSpan,
    fullBody,
    valid: true,
  };
}

/** 純函式：依基準校準姿勢將即時特徵映射為標準化雙板控制軸 */
export function mapPoseToSkiAxes(
  metrics: ExtractedPoseMetrics,
  cal: PoseCalibration
): {
  edgeTarget: number;
  foreAftTarget: number;
  flexTarget: number;
  wedgeTargetDeg: number;
} {
  const sw = Math.max(0.06, cal.shoulderWidth);

  // 1) 左右重心橫移（鏡像：人往右移 → 鏡頭 x 減小 → deltaX > 0 → 右轉 +edge）
  const shiftNorm = (cal.centerX - metrics.centerX) / (sw * 0.72);
  const edgeTarget = clamp(deadzone(shiftNorm, 0.1) * 1.15, -1, 1);

  // 2) 前後重心（壓靴舌前傾 → 身體靠近鏡頭、肩寬相對放大；後座往後躲 → 肩寬縮小）
  const scaleRatio = metrics.shoulderWidth / sw - 1;
  const foreAftRaw = scaleRatio / 0.14;
  const foreAftTarget = clamp(deadzone(foreAftRaw, 0.08) * 1.1, -0.9, 0.9);

  // 3) 垂直屈伸（蹲低 → shoulderY / hipY 下沉 → +flex）
  const curVertY = metrics.fullBody ? metrics.hipY * 0.5 + metrics.shoulderY * 0.5 : metrics.shoulderY;
  const baseVertY = cal.fullBody ? cal.hipY * 0.5 + cal.shoulderY * 0.5 : cal.shoulderY;
  const dropNorm = (curVertY - baseVertY) / (sw * 0.55);
  const flexTarget = clamp(deadzone(dropNorm, 0.08) * 1.15, -0.7, 0.95);

  // 4) 犁式八字開合
  let wedgeNorm = 0;
  if (metrics.fullBody && cal.fullBody) {
    // 全身模式：雙腳張開比基準更寬時張開八字
    const baseAnkle = Math.max(sw * 0.5, cal.ankleWidth);
    const spreadRatio = (metrics.ankleWidth - baseAnkle) / (sw * 0.75);
    wedgeNorm = clamp((spreadRatio - 0.15) / 0.75, 0, 1);
  } else {
    // 上半身模式：雙手向外展開寬於肩寬 1.6 倍以上時張開八字控速
    const armRatio = metrics.wristSpan / sw;
    wedgeNorm = clamp((armRatio - 1.65) / 1.15, 0, 1);
  }
  const wedgeTargetDeg = wedgeNorm * 36;

  return { edgeTarget, foreAftTarget, flexTarget, wedgeTargetDeg };
}

export interface WebcamPoseController extends InputProvider {
  enable(): Promise<boolean>;
  disable(): void;
  startCalibration(): void;
  setPreviewCanvas(canvas: HTMLCanvasElement | null): void;
  getTelemetry(): PoseTelemetry;
}

type PoseLandmarkerLike = {
  detectForVideo(video: HTMLVideoElement, timestampMs: number): {
    landmarks?: PoseLandmarkLike[][];
  };
  close(): void;
};

export function createWebcamPoseProvider(
  getAssistMode: () => 'assisted' | 'pro'
): WebcamPoseController {
  let active = false;
  let status: PoseTelemetry['status'] = 'idle';
  let errorMessage = '';
  let fullBody = false;

  let videoEl: HTMLVideoElement | null = null;
  let stream: MediaStream | null = null;
  let landmarker: PoseLandmarkerLike | null = null;
  let previewCanvas: HTMLCanvasElement | null = null;
  let lastVideoTime = -1;

  // Calibration state (~1.4s neutral pose sampling)
  const CAL_SAMPLES_NEEDED = 24;
  let calSamples: ExtractedPoseMetrics[] = [];
  let calibration: PoseCalibration | null = null;

  // Smoothed outputs
  let edgeSmooth = 0;
  let foreAftSmooth = 0;
  let flexSmooth = 0;
  let wedgeSmooth = 0;
  let peakFlex = 0;
  let unweightTimer = 0;
  let pendingPolePlant = false;
  let lastLandmarks: PoseLandmarkLike[] | null = null;

  const drawPreview = (): void => {
    const canvas = previewCanvas;
    if (!canvas || !videoEl || videoEl.readyState < 2) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;

    ctx.save();
    ctx.clearRect(0, 0, w, h);
    // Mirror horizontally so user sees themselves like a mirror
    ctx.translate(w, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(videoEl, 0, 0, w, h);

    if (lastLandmarks && lastLandmarks.length > 0) {
      // Draw skeleton lines
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.9)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      for (const [aIdx, bIdx] of SKELETON_EDGES) {
        const a = lastLandmarks[aIdx];
        const b = lastLandmarks[bIdx];
        if (!a || !b || vis(a) < 0.35 || vis(b) < 0.35) continue;
        ctx.moveTo(a.x * w, a.y * h);
        ctx.lineTo(b.x * w, b.y * h);
      }
      ctx.stroke();

      // Highlight center of mass dot (amber when backseat, sky-blue when good)
      const m = extractPoseMetrics(lastLandmarks);
      if (m.valid) {
        ctx.fillStyle = foreAftSmooth < -0.22 ? '#f59e0b' : '#38bdf8';
        ctx.beginPath();
        ctx.arc(m.centerX * w, ((m.shoulderY + m.hipY) * 0.5) * h, 5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Center reference vertical line
    if (calibration) {
      ctx.strokeStyle = 'rgba(244, 248, 252, 0.35)';
      ctx.setLineDash([3, 3]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(calibration.centerX * w, 0);
      ctx.lineTo(calibration.centerX * w, h);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  };

  const stopCamera = (): void => {
    if (stream) {
      for (const track of stream.getTracks()) track.stop();
      stream = null;
    }
    if (videoEl) {
      videoEl.srcObject = null;
      videoEl = null;
    }
    lastLandmarks = null;
    lastVideoTime = -1;
  };

  const startCalibration = (): void => {
    calSamples = [];
    calibration = null;
    if (active) {
      status = 'calibrating';
    }
  };

  const enable = async (): Promise<boolean> => {
    if (active) return true;
    errorMessage = '';
    status = 'loading';

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      status = 'error';
      errorMessage = '此瀏覽器不支援攝影機存取';
      return false;
    }

    try {
      // 1) Request webcam stream (lightweight 320x240 for low CPU & fast inference)
      stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 320 },
          height: { ideal: 240 },
          facingMode: 'user',
          frameRate: { ideal: 30 },
        },
        audio: false,
      });

      videoEl = document.createElement('video');
      videoEl.srcObject = stream;
      videoEl.playsInline = true;
      videoEl.muted = true;
      await videoEl.play();

      // 2) Lazy-load MediaPipe Tasks Vision PoseLandmarker
      if (!landmarker) {
        const vision = await import('@mediapipe/tasks-vision');
        const fileset = await vision.FilesetResolver.forVisionTasks(WASM_ROOT);
        try {
          landmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
            runningMode: 'VIDEO',
            numPoses: 1,
            minPoseDetectionConfidence: 0.45,
            minPosePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
          });
        } catch {
          // Fallback to CPU delegate if WebGL delegate fails
          landmarker = await vision.PoseLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
            runningMode: 'VIDEO',
            numPoses: 1,
          });
        }
      }

      active = true;
      edgeSmooth = 0;
      foreAftSmooth = 0;
      flexSmooth = 0;
      wedgeSmooth = 0;
      peakFlex = 0;
      unweightTimer = 0;
      startCalibration();
      return true;
    } catch (err) {
      stopCamera();
      active = false;
      status = 'error';
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.toLowerCase().includes('permission') || msg.toLowerCase().includes('denied')) {
        errorMessage = '未取得攝影機權限，請在瀏覽器允許相機後再試';
      } else if (msg.toLowerCase().includes('notfound') || msg.toLowerCase().includes('device')) {
        errorMessage = '找不到前鏡頭裝置';
      } else {
        errorMessage = `體感鏡頭啟動失敗：${msg.slice(0, 60)}`;
      }
      return false;
    }
  };

  const disable = (): void => {
    active = false;
    status = 'idle';
    errorMessage = '';
    stopCamera();
    edgeSmooth = 0;
    foreAftSmooth = 0;
    flexSmooth = 0;
    wedgeSmooth = 0;
    peakFlex = 0;
    unweightTimer = 0;
  };

  const poll = (dt: number): Partial<SkierControlInput> => {
    if (!active || !videoEl || !landmarker) return {};
    const safeDt = Math.max(0.001, Math.min(dt, 0.1));

    // Run inference only when a new video frame is available
    if (videoEl.readyState >= 2 && videoEl.currentTime !== lastVideoTime) {
      lastVideoTime = videoEl.currentTime;
      try {
        const res = landmarker.detectForVideo(videoEl, performance.now());
        const lms = res.landmarks?.[0] ?? null;
        lastLandmarks = lms;

        if (lms) {
          const metrics = extractPoseMetrics(lms);
          fullBody = metrics.fullBody;

          if (metrics.valid) {
            if (!calibration) {
              calSamples.push(metrics);
              if (calSamples.length >= CAL_SAMPLES_NEEDED) {
                const n = calSamples.length;
                const avg = (fn: (s: ExtractedPoseMetrics) => number) =>
                  calSamples.reduce((acc, s) => acc + fn(s), 0) / n;
                const fullBodyCount = calSamples.filter((s) => s.fullBody).length;
                calibration = {
                  centerX: avg((s) => s.centerX),
                  shoulderY: avg((s) => s.shoulderY),
                  hipY: avg((s) => s.hipY),
                  shoulderWidth: avg((s) => s.shoulderWidth),
                  ankleWidth: avg((s) => s.ankleWidth),
                  wristSpan: avg((s) => s.wristSpan),
                  fullBody: fullBodyCount >= n * 0.5,
                };
                status = 'active';
              }
            } else {
              const mapped = mapPoseToSkiAxes(metrics, calibration);
              const alpha = 1 - Math.exp(-safeDt / 0.085);
              edgeSmooth += (mapped.edgeTarget - edgeSmooth) * alpha;
              foreAftSmooth += (mapped.foreAftTarget - foreAftSmooth) * alpha;
              const prevFlex = flexSmooth;
              flexSmooth += (mapped.flexTarget - flexSmooth) * alpha;
              wedgeSmooth += (mapped.wedgeTargetDeg - wedgeSmooth) * alpha;

              // Detect crouch -> rapid stand-up unweighting impulse
              if (flexSmooth > peakFlex) peakFlex = flexSmooth;
              if (peakFlex >= 0.32 && prevFlex - flexSmooth > 0.06 && flexSmooth < 0.15) {
                unweightTimer = 0.32;
                peakFlex = 0;
                if (Math.abs(edgeSmooth) > 0.18) {
                  pendingPolePlant = true;
                }
              } else if (flexSmooth < 0.08) {
                peakFlex = Math.max(0, peakFlex - safeDt * 0.6);
              }
            }
          }
        }
      } catch {
        // Ignore single-frame inference hiccup
      }
      drawPreview();
    }

    if (!calibration) {
      return {};
    }

    let finalFlex = flexSmooth;
    if (unweightTimer > 0) {
      unweightTimer = Math.max(0, unweightTimer - safeDt);
      finalFlex = -0.9 * (unweightTimer / 0.32);
    }

    const polePlantTrigger = pendingPolePlant;
    pendingPolePlant = false;

    const out: Partial<SkierControlInput> = {
      edgeInput: edgeSmooth,
      foreAftInput: foreAftSmooth,
      flexInput: finalFlex,
      wedgeTargetDeg: wedgeSmooth,
      polePlantTrigger,
    };

    if (getAssistMode() === 'pro') {
      // In Pro mode, lean right (+edge) transfers weight to left outside ski (-weightBias)
      out.weightBiasInput = clamp(-edgeSmooth * 0.9, -1, 1);
    }

    return out;
  };

  return {
    id: 'webcam-pose',
    label: '前鏡頭體感',
    get active() {
      return active;
    },
    enable,
    disable,
    startCalibration,
    calibrate: () => {
      startCalibration();
    },
    setPreviewCanvas: (c: HTMLCanvasElement | null) => {
      previewCanvas = c;
    },
    getTelemetry: () => ({
      status,
      errorMessage,
      fullBody,
      calibrated: calibration !== null,
      calibrateProgress: calibration ? 1 : Math.min(1, calSamples.length / CAL_SAMPLES_NEEDED),
      edge: edgeSmooth,
      foreAft: foreAftSmooth,
      flex: unweightTimer > 0 ? -0.9 : flexSmooth,
      wedgeDeg: wedgeSmooth,
    }),
    poll,
    dispose: () => {
      disable();
      landmarker?.close();
      landmarker = null;
      previewCanvas = null;
    },
  };
}
