import { el, clear } from '../util/dom.js';
import { COMBAT_LABELS, ITEMS, TRAIT_TIERS, traitSummary } from '../game/stats.js';

const ATTR_OPTIONS = [
  ...Object.entries(COMBAT_LABELS).map(([key, label]) => ({ value: `combat.${key}`, label })),
  { value: 'luck', label: '气运' },
  { value: 'charm', label: '魅力' }
];

const ITEM_OPTIONS = Object.entries(ITEMS).map(([id, def]) => ({ value: id, label: def.name || id }));

function attrRowsOf(trait) {
  const rows = [];
  for (const [key, value] of Object.entries(trait?.combat || {})) {
    rows.push({ kind: `combat.${key}`, value });
  }
  if (trait?.luck) rows.push({ kind: 'luck', value: trait.luck });
  if (trait?.charm) rows.push({ kind: 'charm', value: trait.charm });
  return rows;
}

/**
 * 自定义命格编辑器（内嵌在角色创建弹窗里，避免多层弹窗）。
 * 可设置名称、品阶、描述、任意条属性加成与附带道具。
 */
export function createTraitEditor({ trait = null, onSave, onCancel }) {
  const draft = {
    id: trait?.id || `custom_${Date.now().toString(36)}`,
    name: trait?.name || '',
    tier: trait?.tier || 'common',
    desc: trait?.desc || '',
    breakthrough: Number(trait?.breakthrough) || 0,
    attrs: attrRowsOf(trait),
    items: (trait?.items || []).map((item) => ({ id: item.id, qty: item.qty || 1 }))
  };

  const nameInput = el('input', {
    class: 'input',
    type: 'text',
    maxlength: '12',
    placeholder: '例如：天生剑心',
    value: draft.name
  });
  const tierSelect = el(
    'select',
    { class: 'input' },
    TRAIT_TIERS.map((tier) =>
      el('option', { value: tier.id, selected: tier.id === draft.tier }, `${tier.name}（${tier.points}点）`)
    )
  );
  const descInput = el('textarea', {
    class: 'input',
    rows: '3',
    placeholder: '一句话描述这个命格的来历与气质。'
  });
  descInput.value = draft.desc;
  const breakthroughInput = el('input', {
    class: 'input',
    type: 'number',
    min: '-20',
    max: '20',
    value: String(draft.breakthrough)
  });

  const attrBox = el('div', { class: 'trait-edit-rows' });
  const itemBox = el('div', { class: 'trait-edit-rows' });

  const renderAttrs = () => {
    clear(attrBox);
    draft.attrs.forEach((row, index) => {
      const select = el(
        'select',
        {
          class: 'input',
          onchange: (event) => {
            row.kind = event.target.value;
          }
        },
        ATTR_OPTIONS.map((option) =>
          el('option', { value: option.value, selected: option.value === row.kind }, option.label)
        )
      );
      const value = el('input', {
        class: 'input trait-edit-num',
        type: 'number',
        value: String(row.value ?? 1),
        oninput: (event) => {
          row.value = Math.round(Number(event.target.value) || 0);
        }
      });
      attrBox.append(
        el(
          'div',
          { class: 'trait-edit-row' },
          select,
          value,
          el(
            'button',
            {
              type: 'button',
              class: 'ghost small',
              onclick: () => {
                draft.attrs.splice(index, 1);
                renderAttrs();
              }
            },
            '删除'
          )
        )
      );
    });
  };

  const renderItems = () => {
    clear(itemBox);
    draft.items.forEach((row, index) => {
      const select = el(
        'select',
        {
          class: 'input',
          onchange: (event) => {
            row.id = event.target.value;
          }
        },
        ITEM_OPTIONS.map((option) =>
          el('option', { value: option.value, selected: option.value === row.id }, option.label)
        )
      );
      const qty = el('input', {
        class: 'input trait-edit-num',
        type: 'number',
        min: '1',
        max: '99',
        value: String(row.qty || 1),
        oninput: (event) => {
          row.qty = Math.max(1, Math.round(Number(event.target.value) || 1));
        }
      });
      itemBox.append(
        el(
          'div',
          { class: 'trait-edit-row' },
          select,
          qty,
          el(
            'button',
            {
              type: 'button',
              class: 'ghost small',
              onclick: () => {
                draft.items.splice(index, 1);
                renderItems();
              }
            },
            '删除'
          )
        )
      );
    });
  };

  renderAttrs();
  renderItems();

  const preview = el('div', { class: 'option-meta' }, '');

  const save = () => {
    const name = nameInput.value.trim();
    if (!name) {
      nameInput.focus();
      return;
    }
    const traitOut = {
      id: draft.id,
      name,
      tier: tierSelect.value,
      desc: descInput.value.trim() || '由你亲手写下的命格。',
      custom: true,
      combat: {},
      items: draft.items.filter((item) => item.id).map((item) => ({ id: item.id, qty: item.qty || 1 }))
    };
    for (const row of draft.attrs) {
      const value = Math.round(Number(row.value) || 0);
      if (!value) continue;
      if (row.kind === 'charm') traitOut.charm = (traitOut.charm || 0) + value;
      else if (row.kind === 'luck') traitOut.luck = (traitOut.luck || 0) + value;
      else if (row.kind.startsWith('combat.')) {
        const key = row.kind.slice(7);
        traitOut.combat[key] = (traitOut.combat[key] || 0) + value;
      }
    }
    const breakthrough = Math.round(Number(breakthroughInput.value) || 0);
    if (breakthrough) traitOut.breakthrough = breakthrough;
    if (!Object.keys(traitOut.combat).length) delete traitOut.combat;
    if (!traitOut.items.length) delete traitOut.items;
    traitOut.summary = traitSummary(traitOut);
    onSave?.(traitOut);
  };

  const node = el(
    'div',
    { class: 'trait-editor' },
    el('div', { class: 'form-title-row' }, el('h4', { class: 'form-title' }, '自定义命格')),
    el('label', { class: 'field-label' }, '命格名称'),
    nameInput,
    el('label', { class: 'field-label' }, '品阶'),
    tierSelect,
    el('label', { class: 'field-label' }, '描述'),
    descInput,
    el('label', { class: 'field-label' }, '属性加成（可多条，数值可正可负）'),
    attrBox,
    el(
      'button',
      {
        type: 'button',
        class: 'ghost small',
        onclick: () => {
          draft.attrs.push({ kind: 'combat.atk', value: 1 });
          renderAttrs();
        }
      },
      '+ 添加属性'
    ),
    el('label', { class: 'field-label' }, '附带道具'),
    itemBox,
    el(
      'button',
      {
        type: 'button',
        class: 'ghost small',
        onclick: () => {
          draft.items.push({ id: ITEM_OPTIONS[0]?.value || 'heal_pill', qty: 1 });
          renderItems();
        }
      },
      '+ 添加道具'
    ),
    el('label', { class: 'field-label' }, '突破成功率修正（%）'),
    breakthroughInput,
    preview,
    el(
      'div',
      { class: 'trait-editor-actions' },
      el('button', { type: 'button', class: 'primary', onclick: save }, '保存命格'),
      el('button', { type: 'button', class: 'ghost', onclick: () => onCancel?.() }, '取消')
    )
  );
  return node;
}
