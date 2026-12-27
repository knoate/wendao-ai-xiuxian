import { lives } from '../game/lives.js';
import { el } from '../util/dom.js';
import { endingOf, runSummary } from '../game/achievements.js';
import { openModal, forceClose } from './modal.js';

export function openEnding({ state, onRestart } = {}) {
  if (!state) return;
  const ending = endingOf(state) || {
    type: 'unknown',
    title: state.ending?.title || '此局已终',
    text: state.ending?.text || ''
  };
  const summary = runSummary(state);
  const achievements = state.achievements || [];
  const legacyEarned = Number(state.ending?.legacyEarned) || 0;
  const legacyTotal = Number(state.ending?.legacyTotal) || 0;

  const cells = [
    ['境界', summary.realm],
    ['享年', `${summary.age} / ${summary.lifespan}`],
    ['回合', summary.turn],
    ['灵石', summary.stones],
    ['任务', `${summary.questsDone} 个`],
    ['斗法', `${summary.battlesWon} 胜`],
    ['秘境', `${summary.dungeonClears} 次`],
    ['同伴', `${summary.companions} 人`]
  ];

  const {count,options}=lives(state);
  const seal=el('select',{'aria-label':'轮回道印',class:'life-select'},
    ...options.filter(o=>o.old || o.met).map(o=>el('option',{value:o.id},o.name+' · '+o.effect)));
  const body = el(
    'div',
    { class: 'form ending-panel' },
    el('label',{class:'trial-summary'},'百世长生 · 为第 '+(count+2)+' 世择一道印',seal),
    el(
      'div',
      { class: `ending-banner ${ending.type}` },
      el('div', { class: 'ending-title' }, ending.title),
      el('div', { class: 'ending-text' }, ending.text || state.ending?.text || '')
    ),
    el(
      'div',
      { class: 'reward-grid ending-stats' },
      ...cells.map(([label, value]) =>
        el('div', { class: 'reward-cell' }, el('span', {}, label), el('b', {}, String(value)))
      )
    ),
    el(
      'div',
      { class: 'panel-section' },
      el('h4', {}, `道途成就 ${achievements.length}`),
      achievements.length
        ? el(
            'div',
            { class: 'ending-achievements' },
            ...achievements.map((item) =>
              el(
                'div',
                { class: 'ending-achievement' },
                el('span', { class: 'ending-achievement-name' }, item.name),
                el('span', { class: 'mini-tag' }, state.daoSkipped?.includes(item.id)?'仅记录':`+${item.points || 0}`)
              )
            )
          )
        : el('p', { class: 'muted' }, '这一世尚未来得及留下浓墨重彩的一笔。')
    ),
    el(
      'div',
      { class: 'ending-legacy' },
      el('span', {}, '本轮传承点'),
      el('b', {}, `+${legacyEarned}`),
      el('span', { class: 'muted' }, `累计 ${legacyTotal} 点，可在下一世开局时换取遗泽。`)
    )
  );

  const footer = el(
    'div',
    { class: 'modal-actions' },
    el('button', { class: 'ghost', onclick: () => forceClose() }, '留在本局'),
    el(
      'button',
      {
        class: 'primary',
        onclick: () => {
          forceClose();
          onRestart?.({previous:state,seal:seal.value});
        }
      },
      '再入轮回'
    )
  );

  openModal({ title: '仙途终章', body, footer, width: '700px' });
}
