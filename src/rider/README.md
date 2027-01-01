# 斗篷小強

遊戲主角的模型與動作。位置由遊戲決定，這裡只負責「怎麼動」。

- `assets/`：模型和貼圖，由 `node scripts/rider/build.mjs` 產生，不要手改（約 2 分鐘，要先安裝 Blender）。造型在 `scripts/rider/model.py`，材質在 `surface.py`，貼圖和斗篷的破洞在 `bake.py`；只改斗篷的圖案或破洞時加 `cloak`，幾秒就好
- `body.js`：身體比例、骨頭、IK。模型和動作共用；改了要重新產生模型
- `poses.js`：所有姿勢與走、跑、爬的循環。只改動作時不必重新產生模型。手套有兩個模型：預設是拳頭，姿勢寫 `curl: 0` 就換成張開的手（爬牆、太陽拳、被打扁）
- `rider.js`：依狀態混合姿勢，加上重心、落地緩衝、視線、翻身
- `chain.js`：觸角的物理
- `cloak.js`：斗篷的物理。一張 19×15 個點的網，會被風吹、被身體和地面擋住
- `demo/` 與 `/rider.html`：試玩頁，`npm run dev` 後打開。裡面的移動方式只給試玩用

## 接進遊戲

```js
import { loadRider } from './rider/rider.js';

const rider = await loadRider({ renderer, height: 0.053 }); // 頭頂的高度，和場景同單位（公尺）
scene.add(rider.object); // 原點在兩腳之間的地面，+y 是離開表面的方向，+z 是前方

// 每一幀：先放好 rider.object 的 position / quaternion，再呼叫
rider.update(dt, { on: 'floor', speed: 0.45 });
```

| 欄位 | 說明 |
|---|---|
| `on` | `floor` 直立走跑、`wall` 貼著任何表面爬、`air` 空中、`line` 盪網路線 |
| `speed` | 沿表面的速度，場景單位／秒。步伐會自動配合，不會滑步 |
| `turn` | 轉彎速度，弧度／秒，向左為正。身體會傾斜，頭會先轉 |
| `rise` | 空中的垂直速度。決定上升或下墜姿勢，也決定落地蹲多深 |
| `fly`、`kick`、`eat`、`hit`、`dead` | 展翅、翻身飛踢（空中才有效）、吃、被打扁、四腳朝天裝死 |
| `sun`、`glow` | 太陽拳：先 `'sunGather'` 再 `'sun'`，雙手在臉旁張開手指；`glow` 0..1 是眼睛和身體發亮的程度 |
| `line` | 網路線固定點的世界座標；沒有盪線時為 `null`。線從腰兩側的捲線器出去，雙臂張開 |
| `glide` | 剛放開網路線還在空中：速度夠快時保持雙臂張開 |
| `wind` | 吹動斗篷的風，世界座標的 `Vector3`，場景單位／秒 |
| `look` | `[左右, 上下]` 弧度，指定看哪裡；不給就自己東張西望 |

`rider.play('henshin')` 播一次變身；`rider.armour = 3` 到 `0` 是斗篷的狀態：完整、撕裂、剩碎布、整件掉光；`rider.waist(side, target, towards)` 取得捲線器出線口的世界座標，`side` 是 1 左、-1 右、0 背後的氣瓶，`towards` 是線要去的地方，捲線器會轉過去。

腳步頻率上限是每秒 5.5 個循環：主角只有 5 公分，以 0.45 公尺／秒以上移動時，再快就看不清楚，這時允許滑步。
