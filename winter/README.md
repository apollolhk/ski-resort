# 苗場 360 雪季體驗

在專案根目錄執行 `npm run dev` 後開啟 [苗場 360](http://127.0.0.1:5174/)。建議用支援 WebGL 2 的 Chrome 或 Safari，並啟用硬體加速。

## 第一趟建議路線

1. 由 H1 第 4 雪道南側按「開始滑行」，先看帶滑示範。按 C 切到第一人稱，在前方找到王子飯店與纜車站。
2. 按 A 或 D 隨時接手。想回到帶滑時按 G。初次嘗試也可以直接從起點按 W 推杖出發。
3. 抵達下方後，選 4 號館或按 O 到門前。按「進入飯店」，沿途可轉頭看雪具架和自動門。大廳可走到寄物櫃、服務台、休息區或電梯。
4. 到電梯前選「前往客房」進入 4 號館 Twin A。選「窗邊看雪」，按 Y 改到黃昏、夜滑或大雪。暖色房燈和窗外雪場會同時變化。
5. 回大廳，走出飯店，前往 H 站搭雙人纜車，選 H2 換一側滑回來。想看更高的景色，可由「纜車」選 B 王子第 1 箱型纜車，或搭 K 上筍山。各路線可直接進入，搭車時可拖動進度或直接到站。

## 操作

| 動作 | 鍵盤與滑鼠 |
| --- | --- |
| 前進、減速、煞停 | W、S、B |
| 左右立刃轉彎 | A、D，也可用方向鍵 |
| 推板轉向、犁式 | Q／E、V |
| 下蹲、點杖 | 空白鍵、F |
| 暫停、重來、自動帶滑 | P、R、G |
| 滑雪與步行切換 | Z |
| 步行移動 | W／S 前後，A／D 轉向，Q／E 側移，按住 Shift 快走 |
| 搭車、進出飯店、直接抵達 | T |
| 跟拍、第一人稱、遠景、鳥瞰 | C 循環切換，步行時為轉身 |
| 環視、縮放、回正 | 拖曳、滾輪、按兩下 |
| 雪場圖、飯店、時間與天氣 | M、O、Y |
| 足壓與雙腳承重、骨架透視 | L、X |
| 環境音、隱藏介面、說明 | N、H、／ |

右上角可以設定 06:00 至 20:30 的苗場當地模擬時間，選晴天、飄雪、大雪或山霧。時間可固定或以 1、60、600 倍流動。下方倍速鍵獨立調整帶滑、步行及纜車行進速度。若轉頭不順，可在「操作與設定」中的「偏好設定」改選「流暢」或開啟「減少鏡頭晃動」。聲音預設關閉。

## 用手機玩

用手機瀏覽器開啟頁面後，左側搖桿控制方向，右側前進或煞車。滑動畫面可環視，兩指縮放。橫放時能看見更寬的雪場。

## 比例與適用範圍

- [雪道與纜車檢核表](ROUTES.md)列出所有編號、模型長度、落差及模擬時間。依[苗場官方雪道圖](https://www.princehotels.co.jp/file.jsp?id=205769)與[英文版](https://www.princehotels.com/en/ski/naeba/naeba_map.pdf)核對 2026–27 雪季 24 條雪道、12 條索道。雪道長度包含部分轉接路段，會與公告滑行距離不同。纜車按公尺建置，逐線校準空間曲線總長，車廂、站址、塔架、垂度及速度採近似值。
- 龍纜車 DG 模擬到田代站，可原車折返。滑行範圍限苗場。本頁可自由試乘雙向和夜間路線，現場開放方向、夜滑區域及雪況請查[官方公告](https://www.princehotels.co.jp/ski/naeba/winter/coursemap/)。人流、氣溫和天氣皆為模擬。請勿用本頁導航。
- 依[王子飯店配置圖](https://www.princehotels.co.jp/naeba/files/2526floormap.pdf)和 [4 號館 Twin A](https://www.princehotels.com/naeba/guest-rooms/bldg4-4rtan/)重建 2、3、4、6 號館的雪場入口、公共空間及一間示範客房。各館共享部分大廳模型，進入電梯後會轉場至 4 號館。室內、樓層和窗景為示意。

## 資料及製作

使用 [日本國土地理院標高圖磚與空中照片](https://maps.gsi.go.jp/development/ichiran.html)加工地形及植被遮罩。主要區域採 DEM5A，缺值以 10 m 級資料補足。局部路面、站台與門口有整平。路網與建物參考 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，衍生路線資料適用 [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)，可從遊戲的「操作與設定 → 模擬資料」下載。

用 Blender 5.3.1 的 bpy 建模，Cycles 預先渲染室內光照與樹形。網頁使用 Three.js、fflate 和 Barlow Condensed，沿用先前滑雪模擬器的雙板物理、關節姿態、足壓與裝備模型。天空使用 Poly Haven 的 [Kloofendal](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) 和 [Qwantani](https://polyhaven.com/a/qwantani_sunset_puresky)，雪面取自 [Snow 02](https://polyhaven.com/a/snow_02)，均為 CC0。[第三方授權](../public/winter-licenses.txt)。

## 高畫質素材包

頁面先用原本約 20 MB 的基本包開始，能滑之後才在背景下載 `winter/hd/`（約 73 MB），右上角顯示進度，依天空、雪地與遠山、樹林、建物的順序換上。任一批下載失敗就保留基本畫面。手機、平板、省流量模式、記憶體不到 8 GB、顯示卡貼圖上限不到 8192，以及畫質選「流暢」時不下載；下載途中改選「流暢」會停下，切回後從沒完成的那批接著抓。畫質選擇會記在瀏覽器裡。網址加 `#basic` 可以強制只用基本畫面。

| 檔案 | 內容 | 製作 |
| --- | --- | --- |
| `ground-*.jpg` | 1 m 與 5 m 光達地形的法線、遮蔽與植被 | `scripts/hd/terrain.py` |
| `snow-*.ktx2`、`rock.ktx2` | 壓雪紋、自然雪面、岩壁 | `scripts/hd/surfaces.py` |
| `sky-*.jpg` | 晴天、黃昏、陰天、星空的 8K 上半球 | `scripts/hd/surfaces.py` |
| `tree-*`、`twig.ktx2` | 7 種積雪樹的 8 方位圖集與近景網格 | `scripts/hd/trees_hd.py` |
| `models.zip`、`light-*.jpg` | 飯店、纜車、人物模型與室內光影 | `scripts/hd/model/build.py`、`irradiance.py` |

原始素材與母檔放在 `$HD_WORK`（預設 `~/AgentWork/滑雪遊戲/naeba-hd`），不進版本控制。重做後執行 `bash scripts/hd/encode.sh all` 壓縮並放進 `winter/hd/`；網格由 `scripts/hd/squeeze.py` 無損重排，載入時由 `winter/pack.ts` 還原。Cloudflare Pages 單檔上限為 25 MiB，新增素材時要留意。`node scripts/hd/shots.mjs <輸出資料夾>` 會拍 10 個固定機位並量測每秒張數。

## 開發

首頁由根目錄的 `index.html` 載入 `winter/main.ts`。兩種模式共用 `src/` 的雙板物理、姿態、人物、雪具與足壓圖。`resort.zip` 是從 Naeba360-Winter.html 取出的原始資源包，包含地形、模型、路網和貼圖，無須連回旅行專案。修改資源時保留 ZIP 根目錄下的檔名與二進位格式。

`npm run build` 會分別檢查主專案及冬季場景的型別，再由 Vite 建置兩個入口。部署時需透過 HTTP 提供完整的 `dist/`。開發伺服器啟動後，執行 `npm run test:e2e -- e2e --workers=1` 可用本機 Chrome 驗證兩種模式。
