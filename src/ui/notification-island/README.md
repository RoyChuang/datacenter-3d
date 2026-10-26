# 動態島通知元件

Next.js App Router 整合方式見 [NEXTJS.md](./NEXTJS.md)。

原生 JavaScript 與 CSS，不依賴 Three.js 或測試按鈕。使用支援 CSS import 的建置工具時，複製整個資料夾即可使用；純 HTML 專案需另外載入 `style.css`。

```js
import { createNotificationIsland } from './notification-island/index.js';

const notification = createNotificationIsland({ label: '系統通知', duration: 5000 });
notification.show({
  title: '儲存成功',
  message: '你的變更已儲存。',
  tone: 'success', // success | info | warning
  detail: '剛剛',
});

// notification.dismiss(); // 手動收合
// notification.destroy(); // 移除元件及全域事件
```

初始化選項：`label` 預設「通知」、`duration` 預設 5000 毫秒（0 表示不自動關閉）、`parent` 預設 `document.body`。初始化須在 DOM 可用後呼叫。

預設隱藏；顯示時以約 0.32 秒展開。鍵盤焦點在通知內時暫停計時，關閉後還原觸發元素焦點。支援關閉按鈕、Esc 與螢幕閱讀器通知。再次呼叫 `show` 會替換訊息並重新計時。

外觀為淺色透明玻璃與深色文字，桌面置頂、窄螢幕置底。此示範依使用者要求固定保留動畫，不依 `prefers-reduced-motion` 停用。

測試訊息、測試按鈕與其樣式放在同層的 `notificationDemo.js` / `notificationDemo.css`，不屬於元件。
