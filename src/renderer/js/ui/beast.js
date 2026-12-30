import {spiritPanel} from './spirit-care.js';
import {lineageText} from '../game/bestiary.js';
import { el, clear } from '../util/dom.js';
import { upsertBeast, removeBeast } from '../game/state.js';
import { beastKindLabel, beastStatusLabel } from '../game/beasts.js';
import { confirmDialog, forceClose, openModal, toast } from './modal.js';

export function openBeastDetail(state, beast, { onChanged,onTalk } = {}) {
  if (!state || !beast?.name) return;
  const body = el('div', { class: 'npc-profile beast-profile' });

  const refresh = () => {
    const latest = (state.beasts || []).find((item) => item.id === beast.id) || beast;
    renderBeastProfile(body, state, latest, { onChanged, refresh,onTalk });
  };

  refresh();
  openModal({
    title: `${beastKindLabel(beast)} · ${beast.name}`,
    body,
    footer: el(
      'div',
      { class: 'modal-actions' },
      el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭')
    ),
    width: '560px'
  });
}

function renderBeastProfile(container, state, beast, ctx) {
  clear(container);
  const kind = beastKindLabel(beast);
  const status = beastStatusLabel(beast);
  const meta =
    [beast.species, beast.rank, beast.location].filter(Boolean).join(' · ') || '来历不明';

  const apply = (patch, message) => {
    const result = upsertBeast(state, { id:beast.id,name: beast.name, ...patch });
    if (!result) {
      toast('记录更新失败', 'warn');
      return;
    }
    toast(message, 'success');
    ctx.onChanged?.();
    ctx.refresh();
  };

  const action = (label, onclick, danger = false) =>
    el('button', { class: `ghost small ${danger ? 'danger' : ''}`, onclick }, label);

  container.append(...[
    el(
      'div',
      { class: 'beast-profile-head' },
      el('span', { class: `beast-avatar large kind-${beast.kind}` }, beast.name.slice(0, 1)),
      el(
        'div',
        { class: 'beast-profile-main' },
        el(
          'div',
          { class: 'npc-name-row' },
          el('div', { class: 'npc-name' }, beast.name),
          el('span', { class: `tag mini beast-kind kind-${beast.kind}` }, kind),
          el(
            'span',
            { class: `tag mini beast-status status-${beast.status || 'wild'}` },
            status
          )
        ),
        el('div', { class: 'npc-sub' }, meta),
        beast.kind==='spirit'?el('div',{class:'npc-sub'},lineageText(beast)):null
      )
    ),
    beast.kind==='spirit' && beast.status==='bonded' ? spiritPanel(state,beast,ctx) : null,
    beast.note
      ? el('p', { class: 'item-desc' }, beast.note)
      : beast.care?.journal?.length ? null : el('p', { class: 'item-desc muted' }, '尚无更多记录。'),
    beast.abilities?.length
      ? el(
          'div',
          { class: 'beast-block' },
          el('div', { class: 'meta-label' }, '能力'),
          el(
            'div',
            { class: 'tag-list' },
            ...beast.abilities.map((name) => el('span', { class: 'tag mini' }, name))
          )
        )
      : null,
    el(
      'div',
      { class: 'beast-stats' },
      el(
        'div',
        { class: 'meta-item' },
        el('span', {}, '初遇'),
        el('b', {}, `第 ${beast.firstMetTurn ?? 0} 回合`)
      ),
      el(
        'div',
        { class: 'meta-item' },
        el('span', {}, '近况'),
        el('b', {}, `第 ${beast.updatedTurn ?? 0} 回合`)
      )
    ),
    el(
      'div',
      { class: 'beast-actions' },
      beast.status === 'bonded'
        ? action(beast.kind === 'puppet' ? '解除操控' : '解除认主', () => {
            apply({ status: 'friendly' }, '已解除');
          })
        : action(beast.kind === 'puppet' ? '标记已炼化' : '标记认主', () => {
            apply({ status: 'bonded', location: state.location }, '已认主');
          }),
      beast.status !== 'lost'
        ? action('记录失散', () => {
            apply({ status: 'lost' }, '已记录失散');
          })
        : null,
      action(
        '删除记录',
        async () => {
          const ok = await confirmDialog({
            title: '删除记录',
            message: `从灵兽与傀儡记录中删除「${beast.name}」？`,
            okText: '删除',
            danger: true
          });
          if (!ok) return;
          if (removeBeast(state, beast.id)) {
            toast('记录已删除', 'success');
            ctx.onChanged?.();
            forceClose();
          }
        },
        true
      )
    )
  ].filter(Boolean));
}
