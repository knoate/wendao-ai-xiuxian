import { el } from '../util/dom.js';
import { getItemDef } from '../game/stats.js';
import { CODEX_KINDS, CODEX_KIND_ORDER } from '../game/codex.js';
import { openModal, forceClose, confirmDialog, toast } from './modal.js';

const KIND_INDEX = Object.fromEntries(CODEX_KIND_ORDER.map((kind, index) => [kind, index]));

/** 汇总储物袋里各物品的持有数量，用于丹方材料对照。 */
function ownedByName(state) {
  const owned = new Map();
  for (const item of state.inventory || []) {
    const def = getItemDef(state, item.id);
    if (!def?.name) continue;
    owned.set(def.name, (owned.get(def.name) || 0) + (Number(item.qty) || 0));
  }
  return owned;
}

function turnLabel(entry) {
  const turn = Math.max(0, Number(entry.firstTurn) || 0);
  return turn > 0 ? `第 ${turn} 回合收录` : '开局已知';
}

export function openCodex({ state, onChanged } = {}) {
  if (!state) return;
  let filter = 'all';
  let keyword = '';

  const tabsEl = el('div', { class: 'codex-tabs' });
  const listEl = el('div', { class: 'list codex-list' });
  const summaryEl = el('span', { class: 'codex-summary' });
  const search = el('input', {
    class: 'input',
    type: 'search',
    placeholder: '搜索名称、功效或所需材料',
    oninput: (event) => {
      keyword = event.target.value;
      refresh();
    }
  });

  const allEntries = () => (Array.isArray(state.codex) ? state.codex : []);

  const visibleEntries = () => {
    const query = keyword.trim().toLowerCase();
    return allEntries().filter((entry) => {
      if (filter !== 'all' && entry.kind !== filter) return false;
      if (!query) return true;
      const haystack = [
        entry.name,
        entry.effect,
        entry.desc,
        entry.source,
        CODEX_KINDS[entry.kind],
        ...(entry.materials || []).map((material) => material.name)
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(query);
    });
  };

  const sortedEntries = (entries) =>
    [...entries].sort((a, b) => {
      const kindDiff = (KIND_INDEX[a.kind] ?? 9) - (KIND_INDEX[b.kind] ?? 9);
      if (kindDiff) return kindDiff;
      const turnDiff = (Number(b.updatedTurn) || 0) - (Number(a.updatedTurn) || 0);
      if (turnDiff) return turnDiff;
      return String(a.name).localeCompare(String(b.name), 'zh-Hans-CN');
    });

  const removeEntry = async (entry) => {
    const ok = await confirmDialog({
      title: '移出万物谱',
      message: `确定把「${entry.name}」移出万物谱吗？之后再在剧情中出现时仍会重新收录。`,
      okText: '移除',
      danger: true
    });
    if (!ok) return;
    const index = state.codex.indexOf(entry);
    if (index >= 0) state.codex.splice(index, 1);
    toast(`已移出「${entry.name}」`, 'success');
    onChanged?.();
    render();
  };

  const renderEntry = (entry, owned, knownMaterials) => {
    const materials = Array.isArray(entry.materials) ? entry.materials : [];
    const materialNodes = materials.length
      ? el(
          'div',
          { class: 'codex-materials' },
          el('span', { class: 'codex-materials-label' }, '所需材料'),
          ...materials.map((material) => {
            const have = owned.get(material.name) || 0;
            const known = knownMaterials.has(material.name);
            return el(
              'span',
              { class: `codex-material ${have >= material.qty ? 'ready' : ''}` },
              `${material.name}×${material.qty}${have ? ` · 持有 ${have}` : ''}${
                known ? '' : ' · 未收录'
              }`
            );
          })
        )
      : null;

    return el(
      'div',
      { class: 'list-item codex-entry' },
      el(
        'div',
        { class: 'list-main' },
        el(
          'div',
          { class: 'list-title' },
          entry.name,
          el('span', { class: 'mini-tag' }, CODEX_KINDS[entry.kind]),
          entry.grade ? el('span', { class: 'mini-tag' }, entry.grade) : null
        ),
        entry.effect ? el('div', { class: 'codex-effect' }, `功效：${entry.effect}`) : null,
        entry.desc ? el('div', { class: 'codex-desc' }, entry.desc) : null,
        materialNodes,
        el(
          'div',
          { class: 'codex-source' },
          `${entry.source ? `出处：${entry.source} · ` : ''}${turnLabel(entry)}`
        )
      ),
      el(
        'div',
        { class: 'list-actions' },
        el(
          'button',
          {
            class: 'ghost small danger-text',
            onclick: () => removeEntry(entry)
          },
          '移除'
        )
      )
    );
  };

  const renderTabs = () => {
    const all = allEntries();
    tabsEl.replaceChildren();
    const tabs = [
      ['all', `全部 ${all.length}`],
      ...CODEX_KIND_ORDER.map((kind) => [
        kind,
        `${CODEX_KINDS[kind]} ${all.filter((entry) => entry.kind === kind).length}`
      ])
    ];
    for (const [id, label] of tabs) {
      tabsEl.append(
        el(
          'button',
          {
            class: `ghost small codex-tab ${filter === id ? 'active' : ''}`,
            onclick: () => {
              filter = id;
              refresh();
            }
          },
          label
        )
      );
    }
  };

  function refresh() {
    const all = allEntries();
    const entries = sortedEntries(visibleEntries());
    const owned = ownedByName(state);
    const knownMaterials = new Set(
      all
        .filter((entry) => entry.kind === 'herb' || entry.kind === 'material')
        .map((entry) => entry.name)
    );

    renderTabs();
    listEl.replaceChildren();
    if (!entries.length) {
      listEl.append(
        el(
          'div',
          { class: 'empty-hint' },
          all.length
            ? '没有符合筛选条件的条目。'
            : '万物谱尚空。剧情中出现灵草、灵材、丹方或器物时会自动收录。'
        )
      );
    } else {
      listEl.append(...entries.map((entry) => renderEntry(entry, owned, knownMaterials)));
    }
    summaryEl.textContent = `共 ${all.length} 条 · 显示 ${entries.length} 条`;
  }

  const body = el(
    'div',
    { class: 'form' },
    el('div', { class: 'codex-toolbar' }, search, summaryEl),
    tabsEl,
    listEl
  );

  const footer = el(
    'div',
    { class: 'modal-actions' },
    el('span', { class: 'codex-foot-hint' }, '灵草、材料、丹方与器物会随剧情自动收录'),
    el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭')
  );

  function render() {
    refresh();
    openModal({ title: '万物谱 · 知识书', body, footer, width: '760px' });
  }

  render();
}
