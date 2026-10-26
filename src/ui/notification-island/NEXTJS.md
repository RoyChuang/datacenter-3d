# 移植到 Next.js App Router

目前元件是原生 JavaScript / CSS；此文件為移植準備，尚未在 Next.js 專案實測。Vite 專案仍從 `notificationDemo.js` 啟動測試。

## 複製範圍

把整個 `notification-island/` 放進 Next.js 專案的 `src/components/notification-island/`。實際執行只需 `index.js`、`style.css`；README 與本文件供參考。不必複製測試按鈕、Three.js、案場資料或 Vite 設定。

`index.js` 已匯入同資料夾的 CSS，無須新增套件。若目標專案的樣式規範要求集中載入全域 CSS，可移除該 import，改在 `src/app/layout.tsx` 匯入 `../components/notification-island/style.css`，擇一載入即可。

## 全站 Provider

新增 `src/components/notification-island/NotificationProvider.tsx`：

```tsx
'use client';

import {
  createContext, useCallback, useContext, useEffect, useRef,
  type ReactNode,
} from 'react';
import { createNotificationIsland } from './index.js';

type Notice = {
  title: string;
  message: string;
  tone?: 'success' | 'info' | 'warning';
  detail?: string;
};
type NotificationApi = {
  show: (notice: Notice) => void;
  dismiss: () => void;
};
const NotificationContext = createContext<NotificationApi | null>(null);

export function NotificationProvider({ children }: { children: ReactNode }) {
  const instance = useRef<ReturnType<typeof createNotificationIsland> | null>(null);
  const pending = useRef<Notice | null>(null);

  useEffect(() => {
    const controller = createNotificationIsland({ label: '系統通知', duration: 5000 });
    instance.current = controller;
    // 子元件的 effect 若較早呼叫，保留最新一則，待元件掛載後顯示。
    if (pending.current) {
      controller.show(pending.current);
      pending.current = null;
    }
    return () => {
      instance.current = null;
      controller.destroy();
    };
  }, []);

  const show = useCallback((notice: Notice) => {
    if (instance.current) instance.current.show(notice);
    else pending.current = notice;
  }, []);
  const dismiss = useCallback(() => {
    pending.current = null;
    instance.current?.dismiss();
  }, []);

  return (
    <NotificationContext.Provider value={{ show, dismiss }}>
      {children}
    </NotificationContext.Provider>
  );
}

export function useNotification() {
  const api = useContext(NotificationContext);
  if (!api) throw new Error('useNotification 必須在 NotificationProvider 內使用');
  return api;
}
```

在根 `src/app/layout.tsx` 的 `<body>` 內包住原本內容：

```tsx
import { NotificationProvider } from '@/components/notification-island/NotificationProvider';

// 保留既有 layout、metadata、字型與其他 Provider。
// <body>
//   <NotificationProvider>{children}</NotificationProvider>
// </body>
```

Provider 放在根 layout，換頁時會保留通知；只在需要局部使用的頁面掛載，則離開時會自動清除。整個應用只掛載一個 Provider，避免重複通知與 Esc 監聽。

## 頁面呼叫

```tsx
'use client';

import { useNotification } from '@/components/notification-island/NotificationProvider';

export function SaveButton() {
  const notification = useNotification();
  return (
    <button onClick={() => notification.show({
      title: '測試通知',
      message: '通知元件已連接。',
      tone: 'success',
    })}>
      測試通知
    </button>
  );
}
```

正式儲存流程須在請求成功後才顯示成功通知；Server Component / Server Action 不直接操作 DOM，交由 Client Component 接收結果後呼叫 `show`。

## TypeScript 宣告

若目標專案嚴格檢查 JavaScript 模組型別，在同資料夾新增 `index.d.ts`：

```ts
export type NotificationMessage = {
  title: string;
  message: string;
  tone?: 'success' | 'info' | 'warning';
  detail?: string;
};
export function createNotificationIsland(options?: {
  parent?: HTMLElement;
  label?: string;
  duration?: number;
}): {
  element: HTMLDivElement;
  show(message: NotificationMessage): void;
  dismiss(): void;
  destroy(): void;
};
```

## 移植時檢查

- 必須在 `useEffect` 建立，不能在 render 或模組頂層呼叫工廠；`document` 只在瀏覽器執行，避免 SSR 錯誤。
- effect cleanup 必須呼叫 `destroy()`，讓 Strict Mode 重掛載與換頁時能清除計時器、DOM、全域事件。
- CSS 是全域樣式；保留元件 class 名稱，確認目標專案的全域 button 規則沒有覆蓋它。通知層級預設 `z-index: 100`，依應用的 modal / drawer 規則調整。
- 毛玻璃使用 `backdrop-filter`；平坦背景下效果較不明顯，並非真正的光學折射。保留使用者已選定的淺色玻璃、深色文字。
- 目前依使用者要求固定播放約 0.32 秒動畫，且平常完全隱藏；若正式產品需要遵循減少動態效果偏好，另行加入對應策略。
- 在目標 Next.js 專案執行 build / 型別檢查，再驗證連續觸發、自動關閉、手動關閉、Esc、手機版及換頁後有無重複通知。這些尚未由本 Vite build 證明。
