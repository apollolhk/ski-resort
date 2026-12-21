/**
 * Ski Resort 3D — Phase 1 共用介面合約（Contract-First）。
 *
 * 座標慣例：
 * 1. 世界座標（World Space，單位：公尺）：
 *    - X：雪場東西向（面向下坡時 +X 為右側，或與坡面局部座標對齊）
 *    - Y：鉛直向上（海拔高度 H(x, z)，單位公尺）
 *    - Z：雪場南北下坡主軸（0 = 山頂出發區，+Z = 往山腳木屋方向，總長約 1,200 m）
 * 2. 滑雪者局部座標（BodyPose Space，單位：公尺，與 ski-lab v2 完全相容）：
 *    - x：本人右側為正（注意：Three.js 渲染端轉換為 -x）
 *    - y：垂直當前雪面法線向上
 *    - z：雙板基準朝向（板尖方向為正）
 */

export type V3 = [number, number, number];
export type Foot = 'left' | 'right';

/* ───────────────────────── 1. 輸入控制層（含 Phase 3 前鏡頭插槽） ───────────────────────── */

export type AssistMode = 'assisted' | 'pro';

/**
 * 標準化雙板控制訊號（60 Hz 物理引擎唯一消費的輸入格式）。
 * 鍵盤滑鼠、藍牙手把、以及未來的 Phase 3 MediaPipe 前鏡頭都實作 InputProvider 產出此結構。
 */
export interface SkierControlInput {
  /** 腳踝／膝傾倒立刃意圖：-1（左傾立左彎刃）.. +1（右傾立右彎刃） */
  edgeInput: number;
  /** 大腿主動旋轉推板意圖（Leg Rotary / Pivot）：-1（向左轉板）.. +1（向右轉板） */
  rotaryInput: number;
  /** 目標犁式八字總張角（度）：0（雙板平行）.. 40（最大八字 Snowplow） */
  wedgeTargetDeg: number;
  /** 屈伸意圖：-1（站起引伸卸重 Up-unweight）.. 0（基準站姿）.. +1（深蹲蓄力壓板 Flex） */
  flexInput: number;
  /** 前後重心意圖：-1（重心後移／後座）.. 0（腳掌中央）.. +1（小腿前壓靴舌 Fore） */
  foreAftInput: number;
  /**
   * 左右承重偏移意圖：-1（全壓左腳）.. 0（均衡／交由教練輔助分配）.. +1（全壓右腳）。
   * 在 'assisted' 模式下若為 0，物理引擎自動依彎向提供合理外側板承重；在 'pro' 模式下完全由玩家手動決定。
   */
  weightBiasInput: number;
  /** 上身穩定／反扭修正：-1 .. +1（0 = 自然面向落線分離） */
  torsoCounterInput: number;
  /** 當幀觸發點杖（Pole Plant）或平地雙杖推進脈衝 */
  polePlantTrigger: boolean;
  /** 按住橫向急煞組合鍵（輔助快速進入 Hockey Stop 推板減速） */
  hockeyBrakeHeld: boolean;
  /** 輔助模式檔位 */
  assistMode: AssistMode;
}

/** 可插拔輸入來源（KeyboardMouse / Gamepad / 未來 Phase 3 WebcamPose） */
export interface InputProvider {
  readonly id: string;
  readonly label: string;
  readonly active: boolean;
  /** 每幀輪詢最新控制意圖（dt 秒） */
  poll(dt: number): Partial<SkierControlInput>;
  /** 供未來前鏡頭或手把執行中立姿勢校準 */
  calibrate?(): Promise<void> | void;
  dispose(): void;
}

/* ───────────────────────── 2. 三維雪場地形層（World & Terrain） ───────────────────────── */

export type TrailId = 'green' | 'blue' | 'black' | 'offpiste';
export type SpawnId = 'summit' | 'mid_blue' | 'green_top' | 'black_top';

export interface SpawnPoint {
  id: SpawnId;
  name: string;
  trail: Exclude<TrailId, 'offpiste'>;
  subtitle: string;
  x: number;
  z: number;
  headingDeg: number;
}

export interface TerrainSample {
  route?: string;
  /** 世界海拔高度 Y（公尺） */
  height: number;
  /** 單位法線向量 [nx, ny, nz]（ny > 0） */
  normal: V3;
  /** 局部坡度角（度，0 = 平地，正值 = 斜坡陡度） */
  slopeDeg: number;
  /** 沿坡面最陡下降方向（Fall line 單位向量，世界座標） */
  fallLine: V3;
  /** 所在雪道分級（雪道外為 'offpiste'，深雪阻力較大） */
  trail: TrailId;
  /** 壓雪平整度 0..1（1 = 壓雪大道 Corduroy，0 = 道外未壓雪） */
  groomed: number;
  /** 距離最近防撞安全網的帶號距離（公尺，< 0 表示撞網彈回） */
  boundaryMargin: number;
}

export type MapPoint = { x: number; z: number };
export interface TrailLine {
  code: string;
  name: string;
  trail: Exclude<TrailId, 'offpiste'>;
  halfWidthM: number;
  groomedFactor?: number;
  points: readonly MapPoint[];
}
export interface TerrainQuery {
  readonly resortId?: 'classic' | 'naeba';
  readonly resortName?: string;
  readonly baseElevationM?: number;
  readonly polylines?: readonly TrailLine[];
  readonly lifts?: readonly {code:string; name:string; base:MapPoint; top:MapPoint}[];
  sample(x: number, z: number): TerrainSample;
  readonly spawns: readonly SpawnPoint[];
  readonly bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
}

/* ───────────────────────── 3. 即時雙板物理與技巧辨識層 ───────────────────────── */

export type DualSkiTechnique =
  | 'stance'          // 靜止站姿
  | 'poling'          // 平地雙杖推進
  | 'sidestep'        // 橫板側步上坡
  | 'glide'           // 直滑
  | 'snowplow'        // 犁式控速／煞停
  | 'wedgeTurn'       // 犁式轉彎
  | 'wedgeChristie'   // 半犁式轉平行
  | 'parallelTurn'    // 平行滑移彎
  | 'carving'         // 純刻滑鐵軌彎
  | 'sideslip'        // 橫板側滑
  | 'hockeyStop'      // 冰球急煞
  | 'fallen';         // 失衡跌倒（按 R 起身）

export type DiagnosticSeverity = 'good' | 'info' | 'warn';

export interface CoachDiagnostic {
  code:
    | 'pure_carve'
    | 'clean_christie'
    | 'timed_unweight'
    | 'backseat'
    | 'wrong_foot'
    | 'edge_catch_risk'
    | 'overspeed_wedge'
    | 'offpiste_drag'
    | 'fallen_recover'
    | 'neutral';
  severity: DiagnosticSeverity;
  message: string;
  highlightPart: 'foot' | 'ankle' | 'knee' | 'hip' | 'upper' | 'ski' | null;
}

export interface SkiEdgeState {
  /** 雪板滾轉立刃角（度，與 v2 相同：>0 為壓向本人 +x 側；左板 >0 = 內刃，右板 <0 = 內刃） */
  rollDeg: number;
  /** 雪板相對身體基準朝向的偏角（度，犁式左板 +wedge/2、右板 -wedge/2） */
  yawDeg: number;
  /** 實際接觸雪面的板刃 */
  contact: 'flat' | 'inner' | 'outer';
  /** 該腳承重比例（0..1，雙腳和在平地靜止為 1，引伸卸重時瞬間 < 1，壓彎離心力下可 > 1 經正規化顯示） */
  loadShare: number;
  /** 該板瞬時滑移角（度，板頭方向與該腳速度方向夾角） */
  skidDeg: number;
  /** 是否正刻出乾淨窄軌（低滑移＋高立刃） */
  carving: boolean;
}

export interface SkierPhysicsState {
  /** 累積模擬秒數 */
  time: number;
  /** 世界平面座標（公尺），高度由 terrain.sample(x, z).height 決定 */
  x: number;
  z: number;
  /** 世界速度向量（公尺／秒，沿坡面切平面） */
  vx: number;
  vz: number;
  /** 瞬時速率（公尺／秒；乘 3.6 即 km/h） */
  speedMs: number;
  /** 雙板基準朝向角（度，0 = 朝 +Z 下坡，+ 為向本人右轉／順時針，與輸入正負一致） */
  headingDeg: number;
  /** 實際滑行軌跡方向角（度） */
  travelDeg: number;
  /** 轉向角速度（度／秒） */
  yawRateDeg: number;
  /** 整體滑移角 headingDeg - travelDeg（度） */
  skidDeg: number;
  /** 當前八字總張角（度，0..42） */
  wedgeDeg: number;
  /** 前段時間記憶的八字角（用於偵測 Wedge Christie 由八字收平行） */
  recentWedgeMaxDeg: number;
  /** 垂直屈伸狀態：-1（最高引伸）.. +1（最深蹲） */
  flexionLevel: number;
  /** 垂直卸重有效地面正向力倍率（約 0.35..1.65，1.0 = 常態 1G；< 0.78 代表有效引伸卸重） */
  normalG: number;
  /** 前後重心狀態：-1（嚴重後座）.. 0（居中）.. +1（前壓靴舌） */
  foreAft: number;
  /** 左右橫向質心偏移（相對雙腳中心，公尺相當量 -1..+1） */
  lateralCom: number;
  /** 上身相對雪板水平分離角（度） */
  torsoRelDeg: number;
  /** 點杖動畫權重與側別 */
  polePlantSide: 'left' | 'right' | 'none';
  polePlantProgress: number; // 0..1
  /** 當前彎道方向：+1 右彎（左腳為外側板）、-1 左彎（右腳為外側板）、0 直行 */
  turnDir: -1 | 0 | 1;
  outsideFoot: 'left' | 'right' | 'none';
  leftSki: SkiEdgeState;
  rightSki: SkiEdgeState;
  /** 當前所在地形取樣快取 */
  terrain: TerrainSample;
  /** 失衡累積值 0..1（達 1.0 觸發跌倒 'fallen'） */
  instability: number;
  fallen: boolean;
  fallReason: string;
  /** 即時湧現技巧與教練診斷 */
  technique: DualSkiTechnique;
  diagnostic: CoachDiagnostic;
}

/* ───────────────────────── 4. 人體生物力學與渲染層（與 v2 完全相容） ───────────────────────── */

/** 足底六區壓力，六區加總＝該腳承重比例（load） */
export interface FootPressure {
  bigToe: number;
  ballInner: number;
  ballOuter: number;
  archOuter: number;
  heelInner: number;
  heelOuter: number;
}

export interface LegPose {
  hip: V3;
  knee: V3;
  ankle: V3;
  toe: V3;
  heel: V3;
  skiCenter: V3;
  skiRoll: number;
  skiYaw: number;
  hipFlexion: number;
  hipAbduction: number;
  femurRotation: number;
  kneeFlexion: number;
  kneeInward: number;
  ankleFlexion: number;
  ankleTilt: number;
  shinPressure: number;
  legLength: number;
  load: number;
  edge: 'flat' | 'inner' | 'outer';
  pressure: FootPressure;
}

export interface BodyPose {
  t: number;
  mode: string;
  pelvis: V3;
  pelvisTilt: V3;
  chest: V3;
  neck: V3;
  head: V3;
  torsoYaw: number;
  spineLean: number;
  inclination: number;
  angulation: number;
  shoulderL: V3;
  shoulderR: V3;
  elbowL: V3;
  elbowR: V3;
  handL: V3;
  handR: V3;
  poleTipL: V3;
  poleTipR: V3;
  poleTouch: 'left' | 'right' | 'none';
  com: V3;
  cop: V3;
  left: LegPose;
  right: LegPose;
}

export interface ControlCue {
  part: 'foot' | 'ankle' | 'knee' | 'hip' | 'upper';
  label: string;
  text: string;
}

/* ───────────────────────── 5. 鏡頭與 10 秒慢動作重播層 ───────────────────────── */

export type CameraPreset = 'chase' | 'action' | 'pov' | 'side' | 'boot' | 'top' | 'orbit';

export interface ReplaySnapshot {
  time: number;
  physics: SkierPhysicsState;
  pose: BodyPose;
  input: SkierControlInput;
}

/** 預留給未來 Phase 2 關卡物件（門旗／煞停區）掛載至場景的擴充介面 */
export interface WorldOverlay {
  readonly id: string;
  update(state: SkierPhysicsState, dt: number): void;
  dispose(): void;
}


/* ───────────────────────── 6. 共用純工具函式與常數（供三路平行獨立編譯） ───────────────────────── */

export const TECHNIQUE_LABELS: Record<DualSkiTechnique, string> = {
  stance: '靜止站姿',
  poling: '雙杖推進',
  sidestep: '橫板側步',
  glide: '直滑',
  snowplow: '犁式控速',
  wedgeTurn: '犁式轉彎',
  wedgeChristie: '半犁式轉平行',
  parallelTurn: '平行滑移彎',
  carving: '純刻滑鐵軌彎',
  sideslip: '橫板側滑',
  hockeyStop: '冰球急煞',
  fallen: '失衡跌倒',
};

/**
 * 計算雪板壓在雪面上的實際板刃接觸點（局部 BodyPose 座標：x=本人右, y=法線向上, z=板尖）。
 * 平放時在板底中心；立刃時在壓雪側鋼邊。供物理、IK 與 3D 雪痕絲帶共用。
 */
export function edgeContact(leg: LegPose): V3 {
  const DEG = Math.PI / 180;
  const BINDING_STACK = 0.04;
  const SKI_HALF_WIDTH = 0.05;
  const r = leg.skiRoll * DEG;
  const y = leg.skiYaw * DEG;
  const lx = Math.cos(y);
  const lz = -Math.sin(y);
  const sr = Math.sin(r);
  const cr = Math.cos(r);
  const nx = lx * sr;
  const ny = cr;
  const nz = lz * sr;
  const ax = lx * cr;
  const ay = -sr;
  const az = lz * cr;
  const s = Math.abs(leg.skiRoll) < 1e-6 ? 0 : Math.sign(r);
  return [
    leg.skiCenter[0] - nx * BINDING_STACK + ax * s * SKI_HALF_WIDTH,
    leg.skiCenter[1] - ny * BINDING_STACK + ay * s * SKI_HALF_WIDTH,
    leg.skiCenter[2] - nz * BINDING_STACK + az * s * SKI_HALF_WIDTH,
  ];
}
