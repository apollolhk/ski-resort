# SKI RESORT 3D — Phase 1 架構與平行開發規格書

本文件由架構階段凍結，供所有開發模組（Swarm Workers）共同遵守。

## 1. 模組邊界與檔案所有權（零衝突切分）

| 模組／Worker | 專屬目錄與檔案 | 匯出責任 | 禁止觸碰 |
|---|---|---|---|
| **基礎合約（已凍結）** | `src/core/types.ts`、`src/render/figure.ts`、`src/render/ski-model.ts`、`src/render/foot-map.ts` | 共用型別、3D 雪衣人物＋X 光骨骼、雪板雪靴、足底六區熱區圖 | 各 Worker 只讀取匯入，不擅自破壞既有簽名 |
| **Worker 1：`physics-biomech`** | `src/physics/engine.ts`、`src/physics/technique.ts`、`src/biomech/solver.ts`、`tests/physics-biomech.test.ts` | `createInitialPhysicsState(terrain, spawnId)`、`stepPhysics(state, input, terrain, dt)`、`poseFromPhysics(state): BodyPose`、`edgeContact(leg): V3`、`cuesFromPhysics(state, pose): ControlCue[]` | 不 import `three`、不碰 DOM |
| **Worker 2：`world-scene`** | `src/world/terrain.ts`、`src/world/props.ts`、`src/render/resort-scene.ts`、`tests/terrain.test.ts` | `createResortTerrain(): TerrainQuery`、`createResortScene(canvas, terrain): ResortScene`（含三維高度場貼合、綠/藍/黑三雪道、纜車起點、路牌、防撞網、山腳木屋、環形緩衝無限雪痕、雪霧粒子、7 種預設鏡頭） | 不改 `physics` 內部公式 |
| **Worker 3：`controls-hud-replay`** | `src/input/keyboard-mouse.ts`、`src/input/gamepad.ts`、`src/input/input-manager.ts`、`src/replay/replay-buffer.ts`、`src/ui/hud.ts`、`src/ui/styles.css`、`index.html` | `createInputManager(targetEl)`（支援 `assisted` / `pro` 切換與未來 Phase 3 `registerProvider`）、`ReplayBuffer`（10 秒 60Hz 環形緩衝，支援 `1x / 0.5x / 0.25x` 與逐格拉桿）、`createHud(...)` | 嚴守第 4 節 UI 視覺禁令 |
| **Coordinator 整合** | `src/main.ts`、`playwright.config.ts`、`tests/e2e/game.spec.ts` | 串接 60Hz 固定步長物理迴圈與渲染迴圈、執行 `tsc` + `vitest` + `playwright` 實機驗證 | 不動 `/Users/sofialiang/AgentWork/滑雪遊戲/ski-lab` |

---

## 2. 物理與生物力學核心設計要點（Worker 1）

1. **三維坡面運動學**：
   - 取 `terrain.sample(x, z)` 得海拔 `height`、法線 `normal`、坡度 `slopeDeg` 與落線方向 `fallLine`。
   - 沿坡重力加速度分量：$a_g = g \cdot \sin(\text{slope}) \cdot \text{fallLine}$（壓雪道滾動摩擦係數低 $\mu_0 \approx 0.035$，道外 `offpiste` 阻力較高）。
2. **雙板獨立用刃與轉向湧現（不設技能切換按鈕）**：
   - **八字張角 `wedgeDeg`**：平滑追蹤 `input.wedgeTargetDeg`（`0°..40°`），左板偏角 `+wedge/2`、右板 `-wedge/2`；維護過去 1.4 秒滑動視窗最大八字角 `recentWedgeMaxDeg`，當由 `>=14°` 收斂至 `<=5°` 且正在轉彎時，自然辨識為 **`wedgeChristie`（半犁式轉平行）**！
   - **立刃角 `rollDeg`**：
     - 平行狀態（`wedgeDeg < 6°`）：兩板同向滾轉隨 `edgeInput`（上限 `±48°`）。
     - 犁式狀態：兩板維持基礎內刃（左 `+`、右 `-`），並依轉向與承重偏置加深外側板內刃。
   - **刻滑 vs. 推板滑移**：
     - 側切自然轉向率（Carve Turn Rate）：隨有效立刃角 `tan(roll)` 與外側板支撐提升，滑移角 `|skidDeg| < 4.5°` 且 `|roll| >= 22°`、`wedge < 6°`、`speedMs > 4` 時判定為 **`carving`（純刻滑鐵軌彎）**，橫向刮雪阻力極低、保留出彎速度！
     - 雙腿旋轉推板（`rotaryInput`）：主動對 `headingDeg` 施加偏轉力矩，使板向與行進方向拉開產生 `skidDeg`：
       - 一般彎中帶受控滑移（`4.5° <= |skidDeg| < 38°`）→ **`parallelTurn`（平行滑移彎）**。
       - 大角度橫板（`38° <= |skidDeg| <= 105°`）：低速持續橫滑為 **`sideslip`（橫板側滑）**；搭配高立刃＋大推板急減速（或 `hockeyBrakeHeld`）則湧現 **`hockeyStop`（冰球急煞）**，激發大量噴雪並快速煞停！
3. **屈伸卸重（Unweighting）與前後／左右重心懲罰**：
   - `flexInput` 變化率產生垂直慣性卸重：`flexInput` 由正（深蹲）快速放開至負／零（引伸站起）的 0.35 秒視窗內，`normalG` 短暫降至 `0.55..0.78`，此時換刃阻力與卡刃風險大幅下降！
   - 反之，高速（`>10 m/s`）未卸重（`normalG >= 1.0`）卻瞬間反向大推板且立錯迎坡刃 → 累積 `instability`（顯示 `edge_catch_risk` 警告，嚴重時觸發 `fallen`）。
   - **前後重心 `foreAft`**：入彎微前壓靴舌（`foreAft > 0.1`）提升板尖入彎響應；嚴重後座（`foreAft < -0.45`）時轉向權限衰減 45% 並顯示 `backseat` 警告。
   - **左右承重**：`assisted` 模式下彎中自動給外側板 `68%..80%` 承重（除非玩家主動反向偏置）；`pro` 模式下完全取決於 `weightBiasInput`，外側板承重 `< 45%` 時轉向抓地力急遽流失（外拋打滑）並顯示 `wrong_foot` 警告。
4. **即時版 `poseFromPhysics`（改造自 `ski-lab/v2/src/biomech.ts`）**：
   - 保留 `THIGH = 0.44`、`SHANK = 0.43` 解析式兩段 IK（`|hip-knee|` 與 `|knee-ankle|` 誤差必須 `< 1 mm`）。
   - 膝屈曲由 `state.flexionLevel` 與彎中離心壓縮直接驅動；骨盆前後位置由 `state.foreAft` 驅動；點杖由 `state.polePlantSide` 與 `polePlantProgress` 驅動。

---

## 3. 三線 3D 雪場地形與渲染規格（Worker 2）

1. **連續可微高度場 `H(x, z)`（範圍：`z ∈ [-40, 1240]` 公尺，`x ∈ [-180, 180]` 公尺）**：
   - 基礎山形由山頂（`z = 0, H ≈ 310m`）一路下降至山腳木屋平緩緩衝廣場（`z = 1120..1220, H ≈ 0m`）。
   - **三條具明確中心線 $X_{\text{center}}(z)$ 與路寬的壓雪雪道**：
     - 🟢 **翡翠綠線（`green`）**：位於東側／下半山緩坡帶（`z = 520..1150`，坡度 `5°..9°`，寬度 `44m`），平滑好控。
     - 🔵 **全景藍線（`blue`）**：由半山蜿蜒至山腳（`z = 220..1150`，坡度 `10°..16°`，寬度 `34m`），帶 3 段自然緩丘起伏（Rollers）。
     - ⚫ **銀峰黑線（`black`）**：由山頂直瀉而下匯入中下段（`z = 0..680`，坡度 `17°..23°`，寬度 `26m`），高落差陡坡。
   - **4 個纜車／傳送起點（`SpawnPoint`）**：`summit`（山頂黑線出發台）、`black_top`（黑線陡坡口）、`mid_blue`（半山藍線觀景台）、`green_top`（翡翠綠線初學台）。
2. **`ResortScene` 介面**：
   - `update(state: SkierPhysicsState, pose: BodyPose, dt: number, isReplay?: boolean): void`
   - 滑雪者群組依 `terrain.sample(x, z)` 的 `height` 與 `normal` 對齊坡面法線，再繞坡面法線轉 `headingDeg`，確保上下坡與橫越時雪板永遠貼合雪面不懸空、不穿模！
   - **環形緩衝無限雪痕（Ring-Buffer Ski Tracks）**：左右板各維護至少 1,800 個頂點節點的動態絲帶網格，依 `edgeContact(leg)` 貼地繪製（`carving` 為深窄利落切痕、高 `skid` 為寬刷痕）。

---

## 4. 視覺與 UI 強制規範（Worker 3 — 驗收卡 C4 必查）

- **全螢幕 3D 雪場為主體**：Canvas `100vw × 100vh`，HUD 採精簡半透明深色毛玻璃／冷白面板貼邊配置，絕不遮擋中央滑雪者與前方雪道視線。
- **配色**：冷雪白（`#f4f8fc`）、深海軍藍（`#0f2137` / `rgba(12, 24, 42, 0.78)`），唯一強調色為滑雪場琥珀橘（`#f59e0b`，僅用於當前技巧焦點、警告與重點狀態）。
- **字體與樣式絕對禁令（違反即 FAIL）**：
  1. 只用系統無襯線字體（`-apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang TC", "Microsoft JhengHei", sans-serif`），**禁止等寬字體（monospace）tag**。
  2. **禁止米白／暖黃底色**。
  3. **禁止任何斜體字（`font-style: italic` / `<em>`）**。
  4. **禁止 `01 / 02` 裝飾性編號**。
  5. **禁止膠囊圓角按鈕（`border-radius: 999px` / pill shape）**——按鈕統一使用俐落小圓角（`4px–8px`）。
  6. **禁止免責聲明彈窗、登入框或大段說明文字牆**（按鍵說明做成可收合的精簡操作條，按 `H` 隨時隱藏／展開）。


---

## 5. 精確座標基底與模組匯出簽名（整合零誤差保證）

### 5.1 世界右手座標系 `(X, Y, Z)` 強制約定（Worker 1 & Worker 2 必讀）
- `+Y = [0, 1, 0]` 鉛直向上；`+Z = [0, 0, 1]` 下坡主方向（`z = 0` 山頂 → `z = 1200` 山腳）。
- 當滑雪者朝 `+Z` 下坡站立時，依右手定則：**`+X` 為滑雪者本人左側（東）**，**`-X` 為滑雪者本人右側（西）**（這與 `figure.ts` 內 `toT([x,y,z]) = [-x, y, z]` 完全一致）。
- **`headingDeg` 定義**：`0°` 朝 `+Z`；**`headingDeg > 0` 代表往本人右方轉彎**（俯視順時針）。因此水平朝向單位向量為：
  ```ts
  const h = headingDeg * Math.PI / 180;
  const fwdHoriz: V3 = [-Math.sin(h), 0, Math.cos(h)];
  const rightHoriz: V3 = [-Math.cos(h), 0, -Math.sin(h)]; // 本人右側
  ```
- 物理水平速度與 `travelDeg` 換算必須一致：`travelDeg = Math.atan2(-vx, vz) * 180 / Math.PI`（即 `vx = -speedHoriz * Math.sin(travelRad)`、`vz = speedHoriz * Math.cos(travelRad)`）。
- 渲染端 `skier` Group 對齊坡面法線 `N = terrain.normal` 的正交右手基底：
  ```ts
  yAxis.set(N[0], N[1], N[2]).normalize();
  zAxis.set(-Math.sin(h), 0, Math.cos(h)).addScaledVector(yAxis, -/*dot*/).normalize(); // 板尖沿坡面朝前
  xAxis.crossVectors(yAxis, zAxis).normalize(); // 本人左側（Three.js +x），det = +1
  ```

### 5.2 各模組必須匯出的精確介面（供 `src/main.ts` 串接）

#### Worker 1 (`physics-biomech`)
- `src/physics/engine.ts`:
  - `export function defaultControlInput(assistMode?: AssistMode): SkierControlInput`
  - `export function createInitialPhysicsState(terrain: TerrainQuery, spawnId?: SpawnId): SkierPhysicsState`
  - `export function recoverSkier(state: SkierPhysicsState, terrain: TerrainQuery): SkierPhysicsState`
  - `export function stepPhysics(state: SkierPhysicsState, input: SkierControlInput, terrain: TerrainQuery, dt: number): SkierPhysicsState`
- `src/physics/technique.ts`:
  - `export const TECHNIQUE_LABELS: Record<DualSkiTechnique, string>`
  - `export function classifyTechniqueAndDiagnostic(state: Omit<SkierPhysicsState, 'technique' | 'diagnostic'>, input: SkierControlInput): { technique: DualSkiTechnique; diagnostic: CoachDiagnostic }`
- `src/biomech/solver.ts`:
  - `export function poseFromPhysics(state: SkierPhysicsState): BodyPose`
  - `export function edgeContact(leg: LegPose): V3`
  - `export function cuesFromPhysics(state: SkierPhysicsState, pose: BodyPose): ControlCue[]`

#### Worker 2 (`world-scene`)
- `src/world/terrain.ts`:
  - `export interface TrailPathInfo { id: Exclude<TrailId, 'offpiste'>; name: string; difficultyLabel: string; color: string; zStart: number; zEnd: number; centerAtZ(z: number): number; halfWidthAtZ(z: number): number }`
  - `export function createResortTerrain(): TerrainQuery`
  - `export function getTrailPaths(): readonly TrailPathInfo[]`
- `src/render/resort-scene.ts`:
  - `export type SceneQuality = 'high' | 'low';`
  - `export type HighlightPart = 'foot' | 'ankle' | 'knee' | 'hip' | 'upper' | 'ski' | null;`
  - `export interface ResortScene { update(state: SkierPhysicsState, pose: BodyPose, dt: number, opts?: { replay?: boolean }): void; render(): void; setCamera(preset: CameraPreset): void; getCamera(): CameraPreset; setXray(on: boolean): void; getXray(): boolean; setQuality(q: SceneQuality): void; setHighlight(part: HighlightPart): void; clearTracks(): void; addOverlay(overlay: WorldOverlay): void; resize(): void; dispose(): void; readonly stats: { triangles: number; calls: number }; }`
  - `export function createResortScene(canvas: HTMLCanvasElement, terrain: TerrainQuery): ResortScene`

#### Worker 3 (`controls-hud-replay`)
- `src/input/input-manager.ts`:
  - `export interface HotkeyCallbacks { onCycleCamera(): void; onSelectCamera(preset: CameraPreset): void; onToggleXray(): void; onToggleReplay(): void; onRecover(): void; onSelectSpawn(id: SpawnId): void; onToggleAssist(): void; onToggleHelp(): void; }`
  - `export interface InputManager { poll(dt: number): SkierControlInput; getAssistMode(): AssistMode; setAssistMode(m: AssistMode): void; registerProvider(provider: InputProvider): void; unregisterProvider(id: string): void; getProviders(): readonly InputProvider[]; resetState(): void; dispose(): void; }`
  - `export function createInputManager(canvas: HTMLElement, callbacks: HotkeyCallbacks): InputManager`
- `src/replay/replay-buffer.ts`:
  - `export type PlaybackRate = 1 | 0.5 | 0.25;`
  - `export class ReplayController { constructor(maxSeconds?: number, sampleHz?: number); record(snapshot: ReplaySnapshot): void; clear(): void; enterReplay(): boolean; exitReplay(): void; readonly isReplaying: boolean; playing: boolean; rate: PlaybackRate; readonly duration: number; currentTime: number; stepPlayback(dt: number): ReplaySnapshot | null; seekNormalized(u: number): ReplaySnapshot | null; stepFrames(delta: number): ReplaySnapshot | null; readonly frameCount: number; readonly currentIndex: number; }`
- `src/ui/hud.ts`:
  - `export interface HudCallbacks { onSelectSpawn(id: SpawnId): void; onSelectCamera(preset: CameraPreset): void; onToggleXray(): void; onToggleAssist(): void; onRecover(): void; onToggleReplay(): void; onReplayPlayPause(): void; onReplayRate(rate: PlaybackRate): void; onReplaySeek(u: number): void; onReplayStep(delta: number): void; onQualityChange(q: 'high' | 'low'): void; }`
  - `export interface GameHud { update(state: SkierPhysicsState, pose: BodyPose, input: SkierControlInput, cues: ControlCue[], meta: { camera: CameraPreset; xray: boolean; fps: number; replay: ReplayController }): void; setSpawns(spawns: readonly SpawnPoint[], activeId: SpawnId): void; dispose(): void; }`
  - `export function createHud(root: HTMLElement, callbacks: HudCallbacks): GameHud`
- `index.html`:
  - 包含全螢幕 `<canvas id="resort-canvas"></canvas>`、`<div id="hud-root"></div>`，以及 `<script type="module" src="/src/main.ts"></script>`。
