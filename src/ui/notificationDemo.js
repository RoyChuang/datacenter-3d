import { createNotificationIsland } from './notification-island/index.js';
import './notificationDemo.css';

export function createNotificationDemo() {
  const notification = createNotificationIsland({ label: '機房監控' });
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'island-test';
  button.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9Z"/><path d="M10 21h4"/></svg>測試通知<span aria-hidden="true">↗</span>';
  const samples = [
    { title: '所有系統運作正常', message: '環境監控已更新，機房設備狀態良好。', tone: 'success' },
    { title: '收到一則維護訊息', message: '例行巡檢即將開始，請留意設備狀態。', tone: 'info' },
    { title: '溫度提醒', message: '這是模擬告警，請確認機房冷卻設備。', tone: 'warning' },
  ];
  let index = 0;
  button.addEventListener('click', () => notification.show({ ...samples[index++ % samples.length], detail: '剛剛 · 測試' }));
  notification.element.append(button);
  return notification;
}
