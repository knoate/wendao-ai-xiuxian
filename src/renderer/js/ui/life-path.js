import { el } from '../util/dom.js';
import { openModal, forceClose } from './modal.js';
import {
  BACKGROUNDS,
  ROOTS,
  ROOT_ELEMENTS,
  TRAITS,
  FORTUNES
} from '../game/stats.js';
import {
  LIFE_AGES,
  LIFE_STAGE_TITLES,
  buildLifeStage,
  completeLifePath,
  resolveLifeFields
} from '../game/life-path.js';

const STRATEGIES = [
  { id: 'manual', name: '手动沿用', hint: '完全保留当前捏人结果，只推演人生事件。' },
  { id: 'fill', name: '仅补空', hint: '保留你亲手改过的字段，其余交给推演补全。' },
  { id: 'auto', name: '全自动', hint: '性别、灵根、出身、命格与机缘全部随机，直接开盲盒。' }
];

function fieldsHint(fields) {
  const root = ROOTS.find((item) => item.id === fields.rootId);
  const bg = BACKGROUNDS.find((item) => item.id === fields.backgroundId);
  const elements = (fields.rootElements || [])
    .map((key) => ROOT_ELEMENTS[key]?.name)
    .filter(Boolean)
    .join('、');
  return `${fields.name} · ${fields.gender} · ${root?.name || '未知灵根'}${
    elements ? `（${elements}）` : ''
  } · ${bg?.name || '未知出身'}`;
}

export function openLifePathDialog({
  base = {},
  strategy: initialStrategy = 'fill',
  locked = {},
  onDone,
  onClose
} = {}) {
  const close = () => {
    if (onClose) onClose();
    else forceClose();
  };
  let strategy = STRATEGIES.some((item) => item.id === initialStrategy)
    ? initialStrategy
    : 'fill';
  let seed = Date.now() >>> 0;
  let stageIndex = 0;
  let choices = [];
  let salts = [];
  let fields = resolveLifeFields(base, strategy, locked, seed);

  const getOptions = (index) => {
    const priorTags = [...new Set(choices.flatMap((choice) => choice.tags || []))];
    return buildLifeStage(index, {
      fields,
      priorTags,
      seed,
      salt: salts[index] || 0
    });
  };

  const reroll = () => {
    salts[stageIndex] = (salts[stageIndex] || 0) + 1;
    render();
  };

  const finish = () => {
    if (choices.filter(Boolean).length < LIFE_AGES.length) return;
    const result = completeLifePath(fields, choices, { strategy });
    onDone?.(result);
    close();
  };

  const autoPick = () => {
    while (choices.length < LIFE_AGES.length) {
      const stage = getOptions(choices.length);
      if (!stage.options.length) break;
      choices.push(stage.options[0]);
    }
    finish();
  };

  const choose = (option) => {
    choices = choices.slice(0, stageIndex);
    choices[stageIndex] = option;
    if (stageIndex >= LIFE_AGES.length - 1) {
      finish();
      return;
    }
    stageIndex += 1;
    render();
  };

  const render = () => {
    const stage = getOptions(stageIndex);
    const strategySelect = el(
      'select',
      { class: 'input' },
      ...STRATEGIES.map((item) =>
        el('option', { value: item.id, selected: item.id === strategy ? 'selected' : undefined }, item.name)
      )
    );
    strategySelect.addEventListener('change', () => {
      strategy = strategySelect.value;
      seed = Date.now() >>> 0;
      fields = resolveLifeFields(base, strategy, locked, seed);
      choices = [];
      salts = [];
      stageIndex = 0;
      render();
    });

    const strategyHint =
      STRATEGIES.find((item) => item.id === strategy)?.hint || '';

    const progress = el(
      'div',
      { style: 'display:flex;gap:8px;flex-wrap:wrap;margin:4px 0 10px' },
      ...LIFE_AGES.map((age, index) =>
        el(
          'span',
          {
            class: `tag mini ${
              index === stageIndex ? 'status-good' : index < choices.length ? 'status-ready' : ''
            }`
          },
          `${age}岁`
        )
      )
    );

    const past = el(
      'div',
      { class: 'field-hint' },
      ...choices.map((choice, index) =>
        el(
          'div',
          { key: choice.id || index },
          `${choice.age}岁 · ${choice.title}：${choice.desc}`
        )
      )
    );

    const optionGrid = el(
      'div',
      { class: 'option-grid' },
      ...stage.options.map((option) =>
        el(
          'button',
          {
            type: 'button',
            class: 'option-card',
            onclick: () => choose(option)
          },
          el('div', { class: 'option-title' }, option.title),
          el('div', { class: 'option-desc' }, option.desc),
          el('div', { class: 'option-meta' }, option.summary)
        )
      )
    );

    const body = el(
      'div',
      { class: 'form' },
      el(
        'div',
        { class: 'form-grid' },
        el('label', { class: 'field' }, el('span', {}, '字段策略'), strategySelect),
        el(
          'div',
          { class: 'field' },
          el('span', {}, '本局设定'),
          el('div', { class: 'field-hint' }, fieldsHint(fields))
        )
      ),
      el('p', { class: 'field-hint' }, strategyHint),
      progress,
      el('h4', { class: 'form-title' }, `第 ${stageIndex + 1} 轮 · ${stage.age}岁 ${stage.title}`),
      el('p', { class: 'field-hint' }, stage.prompt),
      optionGrid,
      choices.length ? el('div', { class: 'panel-note' }, past) : null
    );

    const footer = [
      el('button', { class: 'ghost', onclick: close }, '取消'),
      el(
        'button',
        {
          class: 'ghost',
          disabled: stageIndex === 0,
          onclick: () => {
            stageIndex = Math.max(0, stageIndex - 1);
            choices = choices.slice(0, stageIndex);
            render();
          }
        },
        '上一步'
      ),
      el('button', { class: 'ghost', onclick: reroll }, '重推本轮'),
      strategy === 'auto'
        ? el('button', { class: 'ghost', onclick: autoPick }, '一键推演')
        : null,
      el(
        'span',
        { class: 'field-hint' },
        `已选 ${choices.length}/${LIFE_AGES.length} 轮，点击事件卡继续`
      )
    ].filter(Boolean);

    openModal({
      title: `五轮人生 · ${LIFE_STAGE_TITLES[stageIndex] || ''}`,
      body,
      footer,
      width: '900px',
      onClose
    });
  };

  render();
}
