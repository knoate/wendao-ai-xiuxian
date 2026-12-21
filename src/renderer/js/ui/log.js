import { el, clear, fmtDate } from '../util/dom.js';

const TYPE_LABEL = {
  system: '纪事',
  action: '行动',
  story: '见闻',
  state: '变化',
  battle: '斗法',
  breakthrough: '破境',
  map: '舆图',
  quest: '任务',
  world: '世情',
  danger: '警示'
};

export function renderLogList(container, state) {
  clear(container);
  if (!state) {
    container.append(el('div', { class: 'empty-hint' }, '尚无日志。'));
    return;
  }
  const list = el('div', { class: 'log-list' });
  const entries = (state.log || []).slice(0, 100);
  if (!entries.length) {
    list.append(el('div', { class: 'empty-hint' }, '尚无日志。'));
  }
  for (const entry of entries) {
    list.append(
      el(
        'div',
        { class: `log-item log-${entry.type || 'system'}` },
        el(
          'div',
          { class: 'log-head' },
          el('span', { class: 'log-type' }, TYPE_LABEL[entry.type] || '纪事'),
          el('span', { class: 'log-turn' }, entry.turn ? `第${entry.turn}回合` : '')
        ),
        el('div', { class: 'log-text' }, entry.text),
        el('div', { class: 'log-time' }, fmtDate(entry.at))
      )
    );
  }
  container.append(list);
}
