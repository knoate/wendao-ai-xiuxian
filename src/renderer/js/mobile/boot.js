import { installMobileApi } from './api.js';

const VIEWS = [
  { id: 'body', label: '正文', icon: '卷' },
  { id: 'char', label: '角色', icon: '身' },
  { id: 'world', label: '世界', icon: '界' },
  { id: 'menu', label: '更多', icon: '⋯' }
];

const MENU_GROUPS = [
  {
    title: '存档',
    items: [
      { id: 'newgame', label: '新游戏' },
      { id: 'saves', label: '存档' },
      { id: 'lore', label: '世界书' }
    ]
  },
  {
    title: '设定',
    items: [
      { id: 'gallery', label: '图库' },
      { id: 'presets', label: '提示词' },
      { id: 'settings', label: '设置' }
    ]
  }
];

let sheetNodes = null;

function isNative() {
  return Boolean(globalThis.Capacitor?.isNativePlatform?.());
}

function showFatal(message) {
  const box = document.createElement('div');
  box.style.cssText =
    'position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:24px;background:#12100d;color:#e8dcc0;font-size:15px;line-height:1.7;text-align:center;';
  box.textContent = message;
  document.body.append(box);
}

function buildNav() {
  if (document.querySelector('.mobile-nav')) return;
  const nav = document.createElement('nav');
  nav.className = 'mobile-nav';
  nav.id = 'mobile-nav';
  for (const view of VIEWS) {
    const button = document.createElement('button');
    button.dataset.view = view.id;
    button.innerHTML = `<span class="nav-icon">${view.icon}</span><span class="nav-label">${view.label}</span>`;
    button.addEventListener('click', () => {
      if (view.id === 'menu') openSheet();
      else setView(view.id);
    });
    nav.append(button);
  }
  document.body.append(nav);
  document.body.dataset.mobileView = 'body';
  nav.querySelector('[data-view="body"]')?.classList.add('active');
}

/** 底部「更多」：把新游戏、存档、世界书、图库、提示词、设置收进一张抽屉。 */
function buildSheet() {
  if (sheetNodes) return sheetNodes;
  const backdrop = document.createElement('div');
  backdrop.className = 'mobile-sheet-backdrop hidden';
  backdrop.addEventListener('click', closeSheet);

  const sheet = document.createElement('div');
  sheet.className = 'mobile-sheet hidden';

  const grip = document.createElement('div');
  grip.className = 'mobile-sheet-grip';

  const body = document.createElement('div');
  body.className = 'mobile-sheet-body';
  for (const group of MENU_GROUPS) {
    const section = document.createElement('section');
    section.className = 'mobile-sheet-group';
    const title = document.createElement('h4');
    title.className = 'mobile-sheet-group-title';
    title.textContent = group.title;
    const grid = document.createElement('div');
    grid.className = 'mobile-sheet-grid';
    for (const item of group.items) {
      const button = document.createElement('button');
      button.dataset.open = item.id;
      button.textContent = item.label;
      button.addEventListener('click', closeSheet);
      grid.append(button);
    }
    section.append(title, grid);
    body.append(section);
  }

  sheet.append(grip, body);
  document.body.append(backdrop, sheet);
  sheetNodes = { backdrop, sheet };
  return sheetNodes;
}

function sheetOpen() {
  return Boolean(sheetNodes) && !sheetNodes.sheet.classList.contains('hidden');
}

function openSheet() {
  const { backdrop, sheet } = buildSheet();
  backdrop.classList.remove('hidden');
  sheet.classList.remove('hidden');
  document.querySelector('.mobile-nav [data-view="menu"]')?.classList.add('active');
}

function closeSheet() {
  if (!sheetNodes) return;
  sheetNodes.backdrop.classList.add('hidden');
  sheetNodes.sheet.classList.add('hidden');
  const menuButton = document.querySelector('.mobile-nav [data-view="menu"]');
  menuButton?.classList.remove('active');
  const current = document.body.dataset.mobileView || 'body';
  document.querySelector(`.mobile-nav [data-view="${current}"]`)?.classList.add('active');
}

function setView(view) {
  document.body.dataset.mobileView = view;
  for (const button of document.querySelectorAll('.mobile-nav button')) {
    button.classList.toggle('active', button.dataset.view === view);
  }
  if (view !== 'body') {
    const panel = document.querySelector(view === 'char' ? '.left-panel' : '.right-panel');
    panel?.scrollTo({ top: 0 });
  } else {
    const narrative = document.getElementById('narrative');
    narrative?.scrollTo({ top: narrative.scrollHeight });
  }
}

async function boot() {
  document.documentElement.classList.add('native-app');
  try {
    const api = await installMobileApi();
    buildNav();
    window.addEventListener('wendao:open-arts', () => setView('body'));
    window.__wendaoHandleBack = () => {
      const closeButton = document.querySelector('#modal-root:not(.hidden) [data-close]');
      if (closeButton) {
        closeButton.click();
        return true;
      }
      if (sheetOpen()) {
        closeSheet();
        return true;
      }
      if (document.body.dataset.mobileView && document.body.dataset.mobileView !== 'body') {
        setView('body');
        return true;
      }
      return false;
    };
    setTimeout(() => {
      void api.update.checkInBackground();
    }, 4000);
  } catch (error) {
    console.error(error);
    showFatal(`启动失败：${error?.message || error}\n请尝试重新安装应用。`);
  }
}

if (isNative()) {
  await boot();
}

// 唯一入口：必须等接口与布局就绪后再加载界面，避免 window.api 尚未挂载。
await import('../app.js');
