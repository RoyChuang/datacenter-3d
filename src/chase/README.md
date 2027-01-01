# 通緝追逐

「小強通緝中」（`chase.html`）的程式。這一層是規則：同事怎麼看見小強、怎麼升星、怎麼追、怎麼抓，不含任何畫面；畫面和操作在 `game/`。

- `rules.js`：所有可調的數字（視力、聲音、星級、速度、攻擊、杯子）。調難度只改這裡
- `sight.js`：`notice()` 算一個人多快會注意到小強。地上的視線光點也用它，所以看到的就是實際判定
- `wanted.js`：星級。沒人注意 → 被盯上 → 躲藏中 → 解除
- `guard.js`：一位同事。工作／巡邏 → 起疑「？」→ 追「！」→ 搜索 → 回去。只依「最後看到的位置」行動
- `nav.js`：走道地圖上的尋路
- `chase.js`：把上面組起來，加上攻擊、暈眩、杯子、毒霧、黏蟑紙、裝死、踢
- `assets/`：由腳本產生，不要手改
  - `node scripts/chase/build.mjs`（約 4 秒）：辦公室的手機版模型、走道地圖。`src/office/` 的模型改了要重跑
  - `node scripts/chase/models.mjs`（約 2 分鐘，需要 Blender）：同事（`people.py`）、拖鞋、食物和網路線插頭（`things.py`）

## 畫面與操作（`game/`）

- `main.js`：流程，把下面的東西串起來
- `world.js`：碰撞。用的就是畫出來的辦公室模型，所以看到的東西都擋得住、站得上去
- `crawler.js`：主角的移動：平常站直著走，鍵盤、橡皮筋這種矮的東西直接跨過去；隔板底下這種矮縫會自動趴低鑽過去，出來再站起來；跳向隔板、抬頭看著它往前走，或頂著底下沒有縫的牆，才會往上爬，到頂就站起來，不會黏在桌子底下或天花板；還有跳、踢、遮蔽物判斷。走路和衝刺的速度是 `PACE`
- `aerial.js`：網路線（擺盪、收線、繞過桌角）和翅膀。手感的數值都在檔案最上面
- `bodies.js`：同事和食物的碰撞；`camera.js`：鏡頭；`input.js`：鍵盤滑鼠與觸控
- `person.js`、`rig.js`：把一位 `guard` 畫成人，走路、坐下、彎腰、拍拖鞋都依規則給的狀態算出來
- `tools.js`：電蚊拍、黏蟑紙、水煙罐的模型
- `fx.js`、`cable.js`、`hud.js`、`sound.js`：光點、影子、網路線、介面、聲音
- `lines.js`：同事喊的話，只用頭上的對話框顯示，沒有語音。要加台詞改這裡。發現小強的那一聲有作用：附近的人會看過去（`rules.js` 的 `SHOUT`）
- `den.js`：小強的家。在柱腳挖出洞口，後面是走得進去的房間；每天從這裡出發，吃飽回來過關，被追時也能進來躲
- `place.js`：可以玩的範圍、座位、空桌上補的電腦（`DESKS`，只在遊戲裡有，辦公室頁面照影片）、巡邏路線、放食物的地方，以及每天的人數與食物（`DAYS`）。食物在隨機的地方冒出來，放 35–80 秒沒吃就換地方，吃掉的也會在別處補上（`FRESH`）。巢穴後面那一區每個位子都有人

## 規則

| 星 | 誰來抓 | 怎麼抓 |
|---|---|---|
| ★ | 1 人 | 藍白拖拍、丟。暈眩後蓋杯子，來得及跑 |
| ★★ | 2 人 | 第二個人帶殺蟲劑，躲在桌底也會噴進去 |
| ★★★ | 3 人 | 加上黏蟑紙：丟在前進方向的地上，踩到要連打才能掙脫，留 24 秒 |
| ★★★★ | 4 人 | 加上電蚊拍：範圍大，飛在空中也打得到 |
| ★★★★★ | 5 人 | 加上水煙罐：霧慢慢擴大到半徑 0.9 公尺；開始兩人同時出手 |

每升一顆星，同事也更快、更會預判走位。第 1 天就能到五顆星；一直被看著約 35 秒升滿。誰帶什麼看 `rules.js` 的 `GEAR`，每種武器的時間、範圍和距離看 `STRIKE`。

- 一直被看著、通緝中吃東西、被第二個人看到、踢人、掙脫杯子都會加星；通緝中的食物值 1.5、2、2.5、3、4 倍
- 太陽拳（Q 或畫面上的按鈕）：全辦公室閃瞎 5 秒，看不到、聽不到也打不到。開局就是滿的，用掉後 75 秒充滿，每吃完一份再加 10%。杯子裡不能放。數字看 `rules.js` 的 `SUN`；蓄光的停格和閃光時間看 `game/main.js` 的 `RAY`
- 甩掉視線後要躲 6、8、10、12、14 秒。在桌底、離開搜索圈、沒人看著時裝死會更快
- 血量和護甲各 100（`HERO`）。拖鞋拍 50、丟 40、電蚊拍 60（`STRIKE` 的 `harm`），先扣護甲，不夠的才扣血；毒霧每秒直接扣 8 血（`drain`），護甲擋不住。吃完一份食物補 15 血（`meal`），護甲隔天才補滿。血扣完就出局，杯子沒在時間內掙脫也出局

## 用在別的地方

```js
import { Chase } from './chase/chase.js';
import { Guard } from './chase/guard.js';
import { Nav } from './chase/nav.js';

const guards = people.map((p, id) => new Guard({ id, route: p.route, at: p.at, yaw: p.yaw })); // 坐著的給 seat
const chase = new Chase({ world, nav, guards }); // world.blocked(ax, ay, az, bx, by, bz)：兩點之間有沒有東西擋住；world.ray(同樣的參數)：碰到的第一個東西

// 每一幀
for (const e of chase.step(dt, { x, y, z, n, v, speed, light, hidden, air, fly, dash, swing, kick, lie, home })) { /* 聲音、訊息、特效 */ }
if (chase.stun > 0 || chase.cup || chase.glue) { /* 不能操作；在杯子裡或被黏住時，每按一下呼叫 chase.tap() */ }
```

- 單位是公尺、秒、弧度；yaw 0 朝 +z
- 畫同事只需要讀 `guard` 的 `at`、`yaw`、`speed`、`sit`、`crouch`、`gaze`、`mark`、`action`、`stagger`
- 吃完一份呼叫 `chase.eat()`，會補血，回傳 `{ bonus: 分數倍率, healed: 補了多少血 }`
- 事件：`curious`、`start`、`up`、`found`、`lost`、`free`、`joins`、`wind`（要出手了）、`impact`、`spray`、`bomb`、`trap`（落地）、`glued`、`loose`、`hurt`、`cough`（毒霧正在扣血）、`caught`、`tap`、`escape`、`kicked`、`dead`、`bluff`、`over`
