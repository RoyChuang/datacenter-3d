import './style.css';

// Standalone UI: call show({ title, message, tone }) to display a notification.
export function createNotificationIsland({ parent = document.body, label = '通知', duration = 5000 } = {}) {
  const host = document.createElement('div');
  host.className = 'notification-island-host';
  host.innerHTML = `
    <section class="notification-island" aria-label="訊息通知" data-open="false" data-tone="success">
      <div class="island-content" inert>
        <div class="island-icon" aria-hidden="true"></div>
        <div class="island-copy"><div class="island-meta"><span class="island-source"></span><span class="island-detail"></span></div><strong class="island-title"></strong><p class="island-message"></p></div>
        <button class="island-close" type="button" aria-label="關閉通知">×</button>
      </div>
    </section>
    <div class="island-announcer" role="status" aria-live="polite" aria-atomic="true"></div>`;
  parent.append(host);
  host.querySelector('.island-source').textContent = label;
  const island = host.querySelector('.notification-island');
  const content = host.querySelector('.island-content');
  const announcer = host.querySelector('.island-announcer');
  const close = host.querySelector('.island-close');
  let timer;
  let announcementTimer;
  let returnFocus;
  let destroyed = false;
  const pause = () => clearTimeout(timer);
  function dismiss() {
    pause();
    if (content.contains(document.activeElement)) {
      if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true });
      else document.activeElement.blur();
    }
    island.dataset.open = 'false';
    content.inert = true;
  }
  function schedule() {
    pause();
    if (!destroyed && duration > 0 && island.dataset.open === 'true' && !island.contains(document.activeElement)) {
      timer = setTimeout(dismiss, duration);
    }
  }
  function show({ title, message, tone = 'info', detail = '剛剛' }) {
    if (destroyed) return;
    if (!content.contains(document.activeElement)) returnFocus = document.activeElement;
    pause();
    clearTimeout(announcementTimer);
    const safeTone = ['success', 'info', 'warning'].includes(tone) ? tone : 'info';
    island.dataset.tone = safeTone;
    host.querySelector('.island-icon').textContent = { success: '✓', info: 'i', warning: '!' }[safeTone];
    host.querySelector('.island-title').textContent = title;
    host.querySelector('.island-message').textContent = message;
    host.querySelector('.island-detail').textContent = detail;
    island.dataset.open = 'true';
    content.inert = false;
    announcer.textContent = '';
    announcementTimer = setTimeout(() => { announcer.textContent = `${title}。${message}`; }, 80);
    schedule();
  }
  close.addEventListener('click', dismiss);
  island.addEventListener('focusin', pause);
  island.addEventListener('focusout', () => queueMicrotask(schedule));
  const onKey = (event) => { if (event.key === 'Escape') dismiss(); };
  document.addEventListener('keydown', onKey);
  return { element: host, show, dismiss, destroy() {
    dismiss();
    destroyed = true;
    pause();
    clearTimeout(announcementTimer);
    document.removeEventListener('keydown', onKey);
    host.remove();
  } };
}
