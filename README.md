# 機房 3D（Three.js + Vite）

從平面圖產生 3D 機房。每個案場只需要維護一份 `site.yaml`，其餘由程式產生。

```bash
npm install
npm run dev        # 開發；存檔 site.yaml 會自動更新畫面
npm run sites      # 只編譯並驗證所有案場
npm run build      # 正式打包（驗證失敗會中止）
```

多個案場時，網址加 `?site=<案場id>` 切換，畫面左上也會出現選單。

## 新增案場

照 [docs/workflow.md](docs/workflow.md) 的流程做，格式說明在 [docs/site-format.md](docs/site-format.md)。
設計理由、驗證狀態、已知限制記錄在 [docs/design-notes.md](docs/design-notes.md)。

## 辦公室 3D（`office.html`）

由手機影片反推格局的辦公室模型，與機房案場的 `site.yaml` 流程無關。

- `src/office/layout.js`：尺寸、家具位置、每個工位的物品（單位公尺）
- `scripts/office/`：產生幾何（JS）、椅子與包包（`models.py`）、電腦與杯子（`desk_items.py`）、清淨機與面紙等小物（`desk_extras.py`）的建模和光影烘焙（Blender）。只改物件外形時加 `-- --only models`；位置有變就重跑 `-- --only arch props models`，窗外沿用上次的結果
- `scripts/office/outside.py`：窗外的大樓、樹和地面，依影片量出來的實際立體模型。只改這裡時加 `-- --only outside`
- `src/office/assets/`：產生的模型與光照貼圖，不要手改
- `src/office/screens/`：從影片剪下來拉正的畫面：亮著的螢幕（1600 × 900）和乖乖的正面（`kuaikuai.webp`，512 × 736）。直接換掉同名圖檔就能更換，不必重新產生

改了 `layout.js` 或 `scripts/office/` 之後，執行 `npm run office` 重新產生。需要 Blender 5.3 以上；沒裝在預設位置時，用環境變數 `BLENDER` 指定執行檔。只看頁面或打包不需要 Blender。

## 進擊的卡克洛奇（`chase.html`）

用辦公室場景做的遊戲：操作一隻披斗篷的小強偷吃零食，別被同事看見。被發現就會被通緝，星星越多，來抓的人越多，還會驚動清潔阿姨、主管和除蟲公司；甩掉視線、躲進桌底，星星才會消失。吃夠了回到柱子下的洞就過關。

- 電腦：WASD 走、Shift 衝刺、滑鼠轉視角、左鍵（或 F）朝畫面中間射網路線（天花板、同事、桌上的東西都能勾）、空白鍵跳（按住會飛）、右鍵（或 K）踢、C 裝死、Esc 暫停
- 手機：左邊拖曳走路、右邊拖曳轉視角，加上「線」「跳」「踢」「裝死」四顆按鈕

規則和程式說明在 [src/chase/README.md](src/chase/README.md)，主角在 [src/rider/README.md](src/rider/README.md)（`rider.html` 可以單獨試玩主角）。

## 結構

```
sites/<id>/
  site.yaml             ← 唯一手動維護的檔案
  plan.webp             原始平面圖（疊圖比對用）
  devices.json          （選用）真實機櫃內容
  notes.md              判讀紀錄（假設與已確認事項）
scripts/
  site-compiler.mjs     site.yaml → JSON，並做驗證（重疊、重複、範圍、編號）
  build-sites.mjs       編譯所有案場，輸出到 src/generated/（不進版控）
src/
  builders/             每種設備一個 builder
  interaction/          hover / 點選
  ui/                   詳情面板
  live/mockLive.js      假的即時資料，之後換成 WebSocket / API
```

## 機櫃高度

`高度 = uHeight × 44.45 mm + 2 × 65 mm`，預設 42U ≈ 1997 mm，可以在 `site.yaml` 的 `types.rack.uHeight` 修改。
