import { el } from '../util/dom.js';
import {
  currentDungeonFloor,
  dungeonRewardText,
  exitDungeon,
  resolveDungeonBattle,
  resolveDungeonNode
} from '../game/dungeon.js';
import { openModal, forceClose, toast, confirmDialog } from './modal.js';

export function openDungeon({ state, onChanged, onBattle } = {}) {
  if (!state?.dungeon) return;
  const dungeon = state.dungeon;

  const render = () => {
    if (!state.dungeon) return;
    const current = state.dungeon;
    const active = current.status === 'active';
    const floorNodes = currentDungeonFloor(state);
    const pending = Boolean(current.pending);

    const rewards = dungeonRewardText(current);
    const body = el(
      'div',
      { class: 'form dungeon-panel' },
      el(
        'div',
        { class: 'dungeon-head' },
        el('div', { class: 'dungeon-mark' }, '秘'),
        el(
          'div',
          { class: 'dungeon-title-wrap' },
          el('div', { class: 'dungeon-title' }, current.name),
          el(
            'div',
            { class: 'dungeon-sub' },
            `危险 ${current.danger} 阶 · 第 ${Math.min(current.floor + 1, current.floors.length)} / ${current.floors.length} 层`
          )
        ),
        rewards ? el('div', { class: 'dungeon-reward' }, rewards) : null
      ),
      el(
        'div',
        { class: 'dungeon-log' },
        ...current.log.slice(-6).map((text) => el('div', { class: 'dungeon-log-item' }, text))
      ),
      active && !pending
        ? el(
            'div',
            { class: 'option-grid dungeon-choices' },
            ...floorNodes.map((node) =>
              el(
                'button',
                {
                  class: 'option-card dungeon-choice',
                  onclick: () => chooseNode(node)
                },
                el(
                  'div',
                  { class: 'dungeon-choice-head' },
                  el('span', { class: 'dungeon-choice-mark' }, node.mark || '？'),
                  el('span', { class: 'option-title' }, node.name)
                ),
                el('div', { class: 'option-desc' }, node.desc),
                node.kind === 'boss'
                  ? el('strong', { class: 'trial-warning' }, '四阶段生死战，败北、脱身或中途关闭斗法均会陨落。')
                  : null
              )
            )
          )
        : null,
      pending
        ? el('div', { class: 'dungeon-hint' }, '战斗尚未结束，解决眼前的敌人后再继续深入。')
        : null,
      !active
        ? el(
            'div',
            { class: `dungeon-summary ${current.status}` },
            el(
              'b',
              {},
              current.status === 'cleared' ? '你踏破了这处秘境。' : '你没能走到秘境尽头。'
            ),
            el(
              'span',
              {},
              rewards ? `此行所得：${rewards}` : '此行一无所获。'
            )
          )
        : null
    );

    const footer = el(
      'div',
      { class: 'modal-actions' },
      el(
        'button',
        {
          class: 'ghost',
          onclick: async () => {
            if (active) {
              const ok = await confirmDialog({
                title: '离开秘境',
                message: '离开将放弃通关奖励，此行已获得的物品与灵石仍会保留。确定离开吗？',
                okText: '离开'
              });
              if (!ok) return;
            }
            exitDungeon(state);
            onChanged?.();
            forceClose();
          }
        },
        active ? '离开秘境' : '收好所得'
      )
    );

    openModal({ title: '秘境探索', body, footer, width: '760px' });
  };

  const chooseNode = (node) => {
    const result = resolveDungeonNode(state, node.id);
    if (!result.ok) {
      toast(result.message || '无法继续', 'warn');
      return;
    }
    if (result.battle) {
      forceClose();
      // 战斗结算时立即推进楼层，关闭战报时才恢复秘境界面。
      onBattle?.(result.battle, won => {
        const outcome = resolveDungeonBattle(state, won);
        return () => {
          if (outcome.dead) return;
          toast(outcome.message || '战斗结算失败', outcome.ok && won ? 'success' : 'warn');
          render();
        };
      });
      return;
    }
    toast(result.events?.[0] || '你继续深入。', 'info');
    onChanged?.();
    if (state.flags?.dead || state.flags?.ascended) return;
    render();
  };

  render();
}
