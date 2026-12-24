const KEY = 'wendao:fps-meter';

let enabled = false;
let raf = 0;
let node = null;
let windowStart = 0;
let last = 0;
let frames = 0;
let worst = 0;
let jank = 0;
let longTasks = 0;
let observer = null;

function ensureNode() {
  if (node && node.isConnected) return node;
  node = document.createElement('div');
  node.id = 'fps-meter';
  node.style.cssText = [
    'position:fixed',
    'left:6px',
    'bottom:calc(env(safe-area-inset-bottom, 0px) + 96px)',
    'z-index:400',
    'padding:3px 7px',
    'border-radius:6px',
    'font:11px/1.35 ui-monospace,Menlo,monospace',
    'letter-spacing:0.02em',
    'color:#e8e2d4',
    'background:rgba(12,12,12,0.72)',
    'border:1px solid rgba(255,255,255,0.14)',
    'pointer-events:none',
    'white-space:nowrap',
    'text-shadow:none'
  ].join(';');
  document.body.append(node);
  return node;
}

function paint() {
  const target = ensureNode();
  const fps = Math.round((frames * 1000) / Math.max(1, performance.now() - windowStart));
  const color = fps >= 55 ? '#8fd0b4' : fps >= 40 ? '#e2c17a' : '#e08b81';
  target.innerHTML = `<span style="color:${color}">${fps} FPS</span> · 最差 ${Math.round(worst)}ms · 卡 ${jank} · 长任务 ${longTasks}`;
  window.__wendaoFps = { fps, worst: Math.round(worst), jank, longTasks };
}

function tick(now) {
  if (!enabled) return;
  if (last) {
    const delta = now - last;
    if (delta > 0) {
      frames += 1;
      worst = Math.max(worst, delta);
      if (delta > 50) jank += 1;
    }
  }
  last = now;
  if (!windowStart) windowStart = now;
  if (now - windowStart >= 800) {
    paint();
    windowStart = now;
    frames = 0;
    worst = 0;
    jank = 0;
  }
  raf = requestAnimationFrame(tick);
}

function start() {
  if (enabled) return;
  enabled = true;
  frames = 0;
  worst = 0;
  jank = 0;
  longTasks = 0;
  last = 0;
  windowStart = 0;
  ensureNode();
  try {
    observer = new PerformanceObserver((list) => {
      longTasks += list.getEntries().length;
    });
    observer.observe({ entryTypes: ['longtask'] });
  } catch {
    observer = null;
  }
  raf = requestAnimationFrame(tick);
}

function stop() {
  enabled = false;
  cancelAnimationFrame(raf);
  raf = 0;
  observer?.disconnect();
  observer = null;
  node?.remove();
  node = null;
}

export function setFpsMeterEnabled(value) {
  const next = Boolean(value);
  try {
    localStorage.setItem(KEY, next ? '1' : '0');
  } catch {
    // 忽略隐私模式下的存储失败
  }
  if (next) start();
  else stop();
}

export function initFpsMeter() {
  let stored = '0';
  try {
    stored = localStorage.getItem(KEY) || '0';
  } catch {
    stored = '0';
  }
  if (stored === '1') start();
}
