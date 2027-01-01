# 通緝追逐

「小強通緝中」（`chase.html`）的程式。這一層是規則：同事怎麼看見小強、怎麼升星、怎麼追、怎麼抓，不含任何畫面；畫面和操作在 `game/`。

- `rules.js`：所有可調的數字（視力、聲音、星級、速度、攻擊、杯子）。調難度只改這裡
- `sight.js`：`notice()` 算一個人多快會注意到小強。地上的視線光點也用它，所以看到的就是實際判定
- `wanted.js`：星級。沒人注意 → 被盯上 → 躲藏中 → 解除
- `guard.js`：一位同事。工作／巡邏 → 起疑「？」→ 追「！」→ 搜索 → 回去。只依「最後看到的位置」行動
- `nav.js`：走道地圖上的尋路
- `chase.js`：把上面組起來，加上攻擊、暈眩、杯子、殺蟲劑、裝死、踢
- `assets/`：由腳本產生，不要手改
  - `node scripts/chase/build.mjs`（約 4 秒）：辦公室的手機版模型、走道地圖。`src/office/` 的模型改了要重跑
  - `node scripts/chase/models.mjs`（約 2 分鐘，需要 Blender）：同事（`people.py`）、拖鞋、食物和網路線插頭（`things.py`）

## 畫面與操作（`game/`）

- `main.js`：流程，把下面的東西串起來
- `world.js`：碰撞。用的就是畫出來的辦公室模型，所以看到的東西都擋得住、站得上去
- `crawler.js`：主角的移動：一直站直著走，鍵盤、橡皮筋這種矮的東西直接跨過去；頂著隔板或牆走才會往上爬，到頂就站起來，不會黏在桌子底下或天花板；還有跳、踢、遮蔽物判斷。走路和衝刺的速度是 `PACE`
- `aerial.js`：網路線（擺盪、收線、繞過桌角）和翅膀。手感的數值都在檔案最上面
- `bodies.js`：同事和食物的碰撞；`camera.js`：鏡頭；`input.js`：鍵盤滑鼠與觸控
- `person.js`、`rig.js`：把一位 `guard` 畫成人，走路、坐下、彎腰、拍拖鞋都依規則給的狀態算出來
- `fx.js`、`cable.js`、`hud.js`、`sound.js`：光點、影子、網路線、介面、聲音
- `den.js`：小強的家。在柱腳挖出洞口，後面是走得進去的房間；每天從這裡出發，吃飽回來過關，被追時也能進來躲
- `place.js`：可以玩的範圍、座位、巡邏路線、放食物的地方，以及每天的人數與食物（`DAYS`）。巢穴後面那一區每個位子都有人

## 規則

| 星 | 誰來抓 | 怎麼抓 |
|---|---|---|
| ★ | 1 人 | 藍白拖拍、丟。暈眩後蓋杯子，來得及跑 |
| ★★ | 2 人 | 更快，會預判走位 |
| ★★★ | 4 人 | 加上殺蟲劑；被打中幾乎一定被蓋杯子。第 1 天不會出現 |

- 一直被看著、通緝中吃東西、被第二個人看到、踢人、掙脫杯子都會加星；通緝中的食物值 1.5、2、3 倍
- 甩掉視線後要躲 6、9、13 秒。在桌底、離開搜索圈、沒人看著時裝死會更快
- 被打中掉一片護甲，共三片；沒護甲再中一次就出局。杯子沒在時間內掙脫也出局

## 用在別的地方

```js
import { Chase } from './chase/chase.js';
import { Guard } from './chase/guard.js';
import { Nav } from './chase/nav.js';

const guards = people.map((p, id) => new Guard({ id, route: p.route, at: p.at, yaw: p.yaw })); // 坐著的給 seat
const chase = new Chase({ world, nav, guards, day }); // world.blocked(ax, ay, az, bx, by, bz)：兩點之間有沒有東西擋住

// 每一幀
for (const e of chase.step(dt, { x, y, z, n, v, speed, light, hidden, air, fly, dash, swing, kick, lie })) { /* 聲音、訊息、特效 */ }
if (chase.stun > 0 || chase.cup) { /* 不能操作；杯子裡每按一下呼叫 chase.tap() */ }
```

- 單位是公尺、秒、弧度；yaw 0 朝 +z
- 畫同事只需要讀 `guard` 的 `at`、`yaw`、`speed`、`sit`、`crouch`、`gaze`、`mark`、`action`、`stagger`
- 吃完一份呼叫 `chase.eat()`，回傳分數倍率
- 事件：`curious`、`start`、`up`、`found`、`lost`、`free`、`joins`、`wind`（要出手了）、`impact`、`spray`、`hurt`、`caught`、`tap`、`escape`、`kicked`、`dead`、`bluff`、`over`
