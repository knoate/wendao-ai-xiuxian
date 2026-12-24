import { el, clear } from '../util/dom.js';
import { openModal } from './modal.js';

let bar = null;
let barText = null;
let activeTracker = null;
let ticker = null;

const STATUS_LABEL = {
  pending: '等待中',
  running: '处理中',
  done: '已完成',
  failed: '失败'
};

function fmt(ms) {
  return `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
}

function ensureBar() {
  if (bar) return bar;
  bar = el('button', { class: 'run-status hidden', type: 'button', id: 'run-status' });
  barText = el('span', { class: 'run-status-text' });
  bar.append(
    el('span', { class: 'run-status-dot' }),
    barText,
    el('span', { class: 'run-status-more' }, '详情')
  );
  bar.addEventListener('click', () => activeTracker?.open());
  // 优先挂在顶栏道号右侧的空位，避免挡住底部快捷操作与输入框
  const slot = document.getElementById('run-status-slot');
  if (slot) {
    bar.classList.add('inline');
    slot.append(bar);
  } else {
    document.body.append(bar);
  }
  return bar;
}

function stopTicker() {
  if (ticker) {
    clearInterval(ticker);
    ticker = null;
  }
}

function renderBar(tracker) {
  ensureBar();
  const running = tracker.stages.find((stage) => stage.status === 'running');
  const failed = tracker.stages.filter((stage) => stage.status === 'failed');
  const narrative = tracker.stages.find((stage) => stage.key === 'narrative');
  const parts = [];
  if (running) {
    parts.push(`${running.label}中`);
    if (narrative?.ms) parts.push(`正文 ${fmt(narrative.ms)}`);
    parts.push(fmt(tracker.elapsed()));
  } else if (failed.length) {
    parts.push(`${failed.map((stage) => stage.label).join('、')}失败`);
    parts.push(fmt(tracker.elapsed()));
  } else {
    parts.push(`完成 · 正文 ${fmt(narrative?.ms || 0)} · 共 ${fmt(tracker.elapsed())}`);
  }
  barText.textContent = parts.join(' · ');
  bar.title = parts.join(' · ');
  bar.classList.remove('hidden');
  bar.classList.toggle('failed', failed.length > 0 && !running);
  bar.classList.toggle('busy', Boolean(running));
  stopTicker();
  if (running) {
    ticker = setInterval(() => {
      if (activeTracker === tracker) renderBar(tracker);
    }, 500);
  }
}

/** 一回合的运行追踪：正文 + 各演化阶段，悬浮条点击可看详情。 */
export function createRunTracker() {
  const stages = [];
  const startedAt = Date.now();
  let finishedAt = 0;

  const tracker = {
    stages,
    start(key, label, model = '') {
      let stage = stages.find((item) => item.key === key);
      if (!stage) {
        stage = { key, label, status: 'pending', ms: 0, notes: [] };
        stages.push(stage);
      }
      stage.status = 'running';
      stage.label = label || stage.label;
      stage.model = model || stage.model || '';
      stage.error = '';
      stage.retry = null;
      stage.startedAt = Date.now();
      renderBar(tracker);
      return stage;
    },
    note(key, text) {
      const stage = stages.find((item) => item.key === key);
      if (stage && text) stage.notes.push(text);
      renderBar(tracker);
    },
    finish(key, info = {}) {
      const stage = stages.find((item) => item.key === key);
      if (!stage) return;
      stage.status = 'done';
      stage.ms = info.ms ?? Date.now() - (stage.startedAt || Date.now());
      stage.response = info.response || stage.response || '';
      stage.changes = info.changes || [];
      if (info.model) stage.model = info.model;
      renderBar(tracker);
    },
    fail(key, error, retry = null) {
      const stage = stages.find((item) => item.key === key);
      if (!stage) return;
      stage.status = 'failed';
      stage.ms = Date.now() - (stage.startedAt || Date.now());
      stage.error = String(error || '未知错误');
      stage.retry = retry;
      renderBar(tracker);
    },
    complete() {
      finishedAt = Date.now();
      renderBar(tracker);
      stopTicker();
    },
    elapsed() {
      return (finishedAt || Date.now()) - startedAt;
    },
    open() {
      openRunDetail(tracker);
    }
  };
  activeTracker = tracker;
  renderBar(tracker);
  return tracker;
}

function openRunDetail(tracker) {
  const body = el('div', { class: 'run-detail' });
  const head = el(
    'div',
    { class: 'run-detail-head' },
    el('strong', {}, `本轮累计 ${fmt(tracker.elapsed())}`),
    el(
      'span',
      { class: 'field-hint' },
      `共 ${tracker.stages.length} 个阶段 · ${tracker.stages.filter((stage) => stage.status === 'done').length} 个完成`
    )
  );
  body.append(head);

  for (const stage of tracker.stages) {
    const card = el('div', { class: `run-stage ${stage.status}` });
    const statusLine = [
      STATUS_LABEL[stage.status] || stage.status,
      stage.ms ? `耗时 ${fmt(stage.ms)}` : '',
      stage.model || ''
    ]
      .filter(Boolean)
      .join(' · ');
    card.append(
      el(
        'div',
        { class: 'run-stage-title' },
        el('span', { class: `run-stage-badge ${stage.status}` }, STATUS_LABEL[stage.status] || ''),
        el('strong', {}, stage.label)
      ),
      el('div', { class: 'field-hint' }, statusLine)
    );
    for (const note of stage.notes) card.append(el('div', { class: 'field-hint' }, note));
    if (stage.changes?.length) {
      card.append(el('div', { class: 'field-hint' }, `写入：${stage.changes.join('、')}`));
    }
    if (stage.error) card.append(el('p', { class: 'field-hint error' }, stage.error));
    const actions = el('div', { class: 'run-stage-actions' });
    if (stage.status === 'failed' && typeof stage.retry === 'function') {
      actions.append(
        el(
          'button',
          {
            class: 'primary small',
            onclick: () => {
              stage.retry();
            }
          },
          `重试${stage.label}`
        )
      );
    }
    if (stage.response) {
      const pre = el('pre', { class: 'run-stage-response hidden' }, stage.response);
      actions.append(
        el(
          'button',
          {
            class: 'ghost small',
            onclick: () => pre.classList.toggle('hidden')
          },
          '查看返回'
        )
      );
      card.append(pre);
    }
    if (actions.children.length) card.append(actions);
    body.append(card);
  }

  openModal({ title: '运行详情', body, width: '560px' });
}

/** 清掉悬浮条（例如读档、开新局）。 */
export function hideRunStatus() {
  stopTicker();
  activeTracker = null;
  if (bar) bar.classList.add('hidden');
}
