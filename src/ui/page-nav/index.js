import './style.css';

// Every prototype page. Add a page here (and to vite.config.js build inputs) and it shows up in the bar.
export const PAGES = [
  { href: './', label: '3D 機房' },
  { href: './equipment.html', label: '設備管理' },
  { href: './office.html', label: '辦公室' },
  { href: './chase.html', label: '進擊的卡克洛奇' },
];

// Standalone UI: hidden by default and laid over the page, so it never moves anything.
// Hover the top edge (or tap the small grip there) to slide the bar down; leave it or press Esc to hide it.
export function createPageNav({ parent = document.body, brand = 'DCIM 原型', pages = PAGES } = {}) {
  const here = normalize(location.pathname);
  const host = document.createElement('div');
  host.className = 'page-nav-host';
  host.dataset.open = 'false';
  host.innerHTML = `
    <button class="page-nav-grip" type="button" aria-label="顯示頁面清單" aria-expanded="false"></button>
    <nav class="page-nav" aria-label="頁面" inert><span class="page-nav-brand"></span></nav>`;
  const grip = host.querySelector('.page-nav-grip');
  const nav = host.querySelector('.page-nav');
  nav.querySelector('.page-nav-brand').textContent = brand;
  for (const page of pages) {
    const a = document.createElement('a');
    a.href = page.href;
    a.textContent = page.label;
    if (normalize(a.pathname) === here) a.setAttribute('aria-current', 'page');
    nav.append(a);
  }

  const setOpen = (open) => {
    host.dataset.open = String(open);
    grip.setAttribute('aria-expanded', String(open));
    nav.inert = !open;
  };
  host.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') setOpen(true); });
  host.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') setOpen(false); });
  grip.addEventListener('click', () => setOpen(host.dataset.open !== 'true'));
  const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
  const onOutside = (e) => { if (!host.contains(e.target)) setOpen(false); };
  document.addEventListener('keydown', onKey);
  document.addEventListener('pointerdown', onOutside);

  parent.append(host);
  return {
    element: host,
    open: () => setOpen(true),
    close: () => setOpen(false),
    destroy: () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onOutside);
      host.remove();
    },
  };
}

// '/repo/' and '/repo/index.html' are the same page
const normalize = (path) => path.replace(/index\.html$/, '');
