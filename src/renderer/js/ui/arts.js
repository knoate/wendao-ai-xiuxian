import { el, clear } from '../util/dom.js';
import {
  ARTS,
  artInfo,
  artSuccessRate,
  artTechniques,
  artAttemptStats
} from '../game/proficiency.js';
import { ART_ACTIONS, artCraftPlan, practiceArt } from '../game/art-actions.js';
import { countItem } from '../game/state.js';
import { getItemDef, staminaOf, STAMINA_MAX } from '../game/stats.js';
import { openModal, forceClose, toast } from './modal.js';

function itemName(state, id) {
  return getItemDef(state, id)?.name || id;
}

export function openArts({ state, onChanged } = {}) {
  if (!state?.player) return;
  let tab = 'overview';
  let activeArtId = ARTS[0].id;

  const tabsEl = el('div', { class: 'arts-tabs' });
  const contentEl = el('div', { class: 'arts-content' });

  const switchTab = (next) => {
    tab = next;
    render();
  };

  const renderTabs = () => {
    clear(tabsEl);
    for (const [id, label] of [
      ['overview', '总览'],
      ['practice', '修习'],
      ['records', '记录']
    ]) {
      tabsEl.append(
        el(
          'button',
          {
            class: `arts-tab ${tab === id ? 'active' : ''}`,
            onclick: () => switchTab(id)
          },
          label
        )
      );
    }
  };

  const renderOverview = () => {
    const grid = el('div', { class: 'arts-grid' });
    for (const art of ARTS) {
      const exp = state.player.proficiency?.[art.id];
      const info = artInfo(exp);
      const stats = artAttemptStats(state, art.id);
      const rate = artSuccessRate(state, art.id);
      const techniques = artTechniques(state, art.id);
      grid.append(
        el(
          'div',
          { class: `arts-card ${info.levelIndex > 0 ? 'unlocked' : ''}` },
          el(
            'div',
            { class: 'arts-card-head' },
            el('b', {}, art.name),
            el('span', { class: 'arts-rank' }, `${info.levelName} · ${info.percent}%`)
          ),
          el(
            'div',
            { class: 'arts-track' },
            el('div', { class: 'arts-fill', style: `width:${info.percent}%` })
          ),
          el(
            'div',
            { class: 'arts-meta' },
            `成功率 ${rate}% · 修习 ${stats.attempts} 次 · 成 ${stats.successes} 次`
          ),
          el(
            'div',
            { class: 'arts-tech' },
            techniques.length ? `技法：${techniques.join('、')}` : '技法：尚未领悟'
          ),
          el('div', { class: 'arts-effect' }, art.effect),
          el(
            'button',
            {
              class: 'ghost small',
              onclick: () => {
                activeArtId = art.id;
                tab = 'practice';
                render();
              }
            },
            '前去修习'
          )
        )
      );
    }
    contentEl.append(grid);
  };

  const costText = (artId, action) => {
    const parts = [`${action.hours} 时辰`];
    if (action.spirit) parts.push(`${action.spirit} 灵力`);
    if (action.stamina) parts.push(`${action.stamina} 精力`);
    if (action.id === 'craft') {
      const plan = artCraftPlan(artId);
      for (const need of plan.materials) {
        parts.push(`${itemName(state, need.id)}×${need.qty}（持有 ${countItem(state, need.id)}）`);
      }
      if (plan.product) parts.push(`产出 ${itemName(state, plan.product.id)}×${plan.product.qty}`);
    }
    return parts.join(' · ');
  };

  const renderPractice = () => {
    if (!ARTS.some((art) => art.id === activeArtId)) activeArtId = ARTS[0].id;
    const art = ARTS.find((item) => item.id === activeArtId);
    const info = artInfo(state.player.proficiency?.[art.id]);
    const stats = artAttemptStats(state, art.id);
    const rate = artSuccessRate(state, art.id);
    const techniques = artTechniques(state, art.id);

    const side = el('div', { class: 'arts-side' });
    for (const item of ARTS) {
      const itemInfo = artInfo(state.player.proficiency?.[item.id]);
      side.append(
        el(
          'button',
          {
            class: `arts-side-item ${item.id === art.id ? 'active' : ''}`,
            onclick: () => {
              activeArtId = item.id;
              render();
            }
          },
          el('b', {}, item.name),
          el('span', {}, `${itemInfo.levelName} · ${itemInfo.percent}%`)
        )
      );
    }

    const actions = el('div', { class: 'arts-actions' });
    for (const action of ART_ACTIONS) {
      actions.append(
        el(
          'div',
          { class: 'arts-action-card' },
          el(
            'div',
            { class: 'arts-action-head' },
            el('b', {}, action.name),
            el('span', { class: 'arts-action-cost' }, costText(art.id, action))
          ),
          el('p', { class: 'arts-action-desc' }, action.desc),
          el(
            'button',
            {
              class: 'primary small',
              onclick: () => {
                const result = practiceArt(state, art.id, action.id);
                toast(result.message, result.ok ? 'success' : 'warn', result.ok ? 3600 : 2800);
                if (!result.ok) return;
                onChanged?.();
                render();
              }
            },
            `开始${action.name}`
          )
        )
      );
    }

    contentEl.append(
      el(
        'div',
        { class: 'arts-practice' },
        side,
        el(
          'div',
          { class: 'arts-detail' },
          el(
            'div',
            { class: 'arts-detail-head' },
            el('h4', {}, art.name),
            el(
              'div',
              { class: 'arts-detail-tags' },
              el('span', { class: 'tag mini' }, `${info.levelName} · ${info.percent}%`),
              el('span', { class: 'tag mini' }, `成功率 ${rate}%`),
              el('span', { class: 'tag mini' }, `修习 ${stats.attempts} 次 · 成 ${stats.successes} 次`),
              el('span', { class: 'tag mini' }, `精力 ${staminaOf(state.player)}/${STAMINA_MAX}`)
            )
          ),
          el('p', { class: 'arts-effect' }, art.effect),
          el(
            'div',
            { class: 'arts-tech' },
            techniques.length ? `已悟技法：${techniques.join('、')}` : '已悟技法：尚未领悟'
          ),
          actions
        )
      )
    );
  };

  const renderRecords = () => {
    const rows = Array.isArray(state.artLog) ? [...state.artLog].reverse() : [];
    if (!rows.length) {
      contentEl.append(el('p', { class: 'muted' }, '尚无修习记录。去「修习」中亲手演练一门百艺吧。'));
      return;
    }
    const list = el('div', { class: 'arts-records' });
    for (const row of rows) {
      list.append(
        el(
          'div',
          { class: `arts-record ${row.success === false ? 'failed' : ''}` },
          el(
            'div',
            { class: 'arts-record-head' },
            el('b', {}, `${row.artName || '百艺'} · ${row.action || '修习'}`),
            el(
              'span',
              { class: 'arts-record-meta' },
              `第 ${Number(row.turn) || 0} 回合${
                state.time ? ` · ${state.time.month}月${state.time.day}日` : ''
              }`
            )
          ),
          el('p', {}, row.text || '')
        )
      );
    }
    contentEl.append(list);
  };

  const render = () => {
    renderTabs();
    clear(contentEl);
    if (tab === 'practice') renderPractice();
    else if (tab === 'records') renderRecords();
    else renderOverview();
  };

  const body = el('div', { class: 'arts-panel' }, tabsEl, contentEl);
  render();
  openModal({
    title: '百艺修习',
    body,
    footer: el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭')
    ),
    width: '920px'
  });
}
