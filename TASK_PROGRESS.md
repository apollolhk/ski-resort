## 驗收卡：3D 互動雙板滑雪遊戲 Phase 1 自由滑雪與技巧練習（2026-11-30）（已結案）
- [x] C1 雙板六維操控與湧現物理｜證據：`vitest run tests/physics-biomech.test.ts` 17/17 通過（涵蓋直滑、犁式控速、犁式轉彎、半犁式轉平行、平行滑移彎、純刻滑鐵軌彎、橫板側滑、冰球急煞、屈伸卸重 `normalG`、後座與踩錯腳診斷、兩段 IK 骨長誤差 < 1 mm）；瀏覽器實測按 `D` 湧現 `純刻滑鐵軌彎`（立刃 45°、滑移 0°、左腳 74%）、按 `V` 展開 `八字 36°`
- [x] C2 立體三線雪場環境｜證據：`vitest run tests/terrain.test.ts` 6/6 通過（綠／藍／黑線坡度與 C^2 連續法線）；瀏覽器實測 `半山全景台`（藍線 13°）與 `山頂出發台`（黑線 19°）切換正常，3D 人物貼合坡面且刻滑留下雙軌與雪霧；已依實測調整纜車高度與側移避開出發台視角、擴大犁式張角腳距避免板尖交疊
- [x] C3 教練 HUD、X 光與 10 秒慢動作重播｜證據：`vitest run tests/input-replay.test.ts` 8/8 通過；瀏覽器實測雙腳六區足底壓力圖即時更新、`X` 鍵切換 X 光骨骼、`C` 鍵循環 7 種視角（含 `雪鏡 POV`）、`Tab` 鍵進出 10 秒慢動作重播條（`1× / ½× / ¼×`、逐格步進與拉桿）皆正常；已補上 `white-space: nowrap` 防止負立刃角換行
- [x] C4 視覺與介面規範｜證據：`grep` 檢查 `styles.css` 與 `hud.ts` 零違反（無 monospace、無斜體、無 `999px` 膠囊按鈕、無米白底、無 01/02 編號）；實機截圖 `final_step_17.png` 確認 3D 雪場佔滿全視窗、HUD 貼邊清晰不重疊
- [x] C5 實機建置與自動化驗證｜證據：`npm --prefix ski-resort run build`（`tsc --noEmit` + `vite build`）零錯誤、`npm --prefix ski-resort test` 3/3 檔 **31/31** 全過、瀏覽器實測 `http://127.0.0.1:5174/` Console **0 錯誤**（60 FPS）
- [x] C6 你去哪裡看：`http://127.0.0.1:5174/`（專案路徑 `/Users/sofialiang/AgentWork/滑雪遊戲/ski-resort`；本機開發伺服器已啟動待命）
不准做：不動 `/Users/sofialiang/AgentWork/滑雪遊戲/ski-lab` 任何檔案（已確認原封未動）；不做 Phase 2 門旗闖關計分與 Phase 3 前鏡頭推論（已在 `src/core/types.ts` 預留 `InputProvider` 與 `WorldOverlay` 插槽）；不加免責聲明彈窗、登入或文字牆
