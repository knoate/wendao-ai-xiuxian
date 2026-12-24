import { el } from '../util/dom.js';
import { openModal, forceClose, toast } from './modal.js';
import {
  DAYS_PER_MONTH,
  MONTHS_PER_YEAR,
  PERIODS,
  formatTime,
  hourOfPeriodIndex,
  normalizeTime,
  periodOf,
  seasonOf
} from '../game/time.js';
import { initialWeather } from '../game/weather.js';
import { addLog, addTimeline } from '../game/state.js';

/**
 * 手动校正时序：AI 推演偶尔会把日期、时辰写偏，这里直接改年/月/日/时辰。
 * 只动 state.time（季节变了顺带重掷天候），不碰年龄、寿元与修为。
 */
export function openTimeEditDialog(state, { onConfirm } = {}) {
  if (!state) return;
  const start = normalizeTime(state.time);
  const before = formatTime(start);

  const numberField = (label, value, min, max) => {
    const input = el('input', {
      class: 'input',
      type: 'number',
      inputmode: 'numeric',
      min: String(min),
      max: String(max),
      step: '1',
      value: String(value)
    });
    return {
      input,
      node: el('label', { class: 'field' }, el('span', {}, label), input)
    };
  };

  const year = numberField('年', start.year, 1, 9999);
  const month = numberField('月', start.month, 1, MONTHS_PER_YEAR);
  const day = numberField('日', start.day, 1, DAYS_PER_MONTH);
  const periodIndex = periodOf(start).index;
  const period = el(
    'select',
    { class: 'input' },
    ...PERIODS.map((item, index) =>
      el(
        'option',
        { value: String(index), selected: index === periodIndex },
        `${item.name}（${item.range}）`
      )
    )
  );

  const readTime = () =>
    normalizeTime(
      {
        year: year.input.value,
        month: month.input.value,
        day: day.input.value,
        hour: hourOfPeriodIndex(period.value)
      },
      start
    );

  const preview = el('p', { class: 'panel-note' }, '');
  const refresh = () => {
    const next = readTime();
    const seasonChanged = seasonOf(next) !== seasonOf(start);
    preview.textContent = `将校正为：${formatTime(next)}${
      seasonChanged ? '（季节已变，天候会随之更新）' : ''
    }`;
  };
  for (const field of [year.input, month.input, day.input]) {
    field.addEventListener('input', refresh);
  }
  period.addEventListener('change', refresh);
  refresh();

  const body = el(
    'div',
    { class: 'form' },
    el(
      'div',
      { class: 'form-grid' },
      year.node,
      month.node,
      day.node,
      el('label', { class: 'field' }, el('span', {}, '时辰'), period)
    ),
    preview,
    el('p', { class: 'panel-note' }, `当前：${before}。只校正时序，不改变年龄、寿元与修为。`)
  );

  const confirm = () => {
    const next = readTime();
    if (
      next.year === start.year &&
      next.month === start.month &&
      next.day === start.day &&
      next.hour === start.hour
    ) {
      toast('时序未变化', 'info');
      return;
    }
    if (seasonOf(next) !== seasonOf(start)) {
      state.weather = initialWeather(seasonOf(next));
    }
    state.time = next;
    addLog(state, 'system', `你校正了时序：${before} → ${formatTime(next)}。`, { time: next });
    addTimeline(state, {
      kind: 'world',
      title: '时序校正',
      text: `${before} 调整为 ${formatTime(next)}。`
    });
    forceClose();
    onConfirm?.(next);
    toast(`时序已校正为 ${formatTime(next)}`, 'success');
  };

  openModal({
    title: '校正时序',
    body,
    footer: el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'ghost', onclick: () => forceClose() }, '取消'),
      el('button', { class: 'primary', onclick: confirm }, '确定')
    ),
    width: '520px'
  });
}
