import { evolutionJournal } from './relic-history.js';
import { TYPES, pillFactor } from '../game/story-items.js';
import { natalLevel } from '../game/battle-paths.js';
import { el } from '../util/dom.js';
import {
  inventoryList, herbYield, processHerb,
  useItem,
  equipItem,
  unequipItem,
  autoEquipBest
} from '../game/state.js';
import {
  ITEM_SLOT_GROUPS,
  ITEM_SLOT_LABELS,
  ITEM_KIND_LABELS,
  EQUIP_QUALITIES,
  getItemDef,
  itemStatText,
  equipmentBonus,
  equipmentCompare,
  equipmentCost,
  equipmentCapacity,
  equipmentLoad,
  equipmentQuality,
  equipmentScore,
  equipmentSlotLabel,
  slotGroupName
} from '../game/stats.js';
import {
  CRAFT_RECIPES,
  craftItem,
  forgeQualityOdds,
  isAtMarket,
  maxCraftTimes,
  sellItem
} from '../game/economy.js';
import { getSkillDef } from '../game/skills.js';
import { manualSet, relicBond, bondText } from '../game/heritage.js';
import { cultivateRelic, temperSkill, studyManual } from '../game/learning.js';
import { openModal, forceClose, toast } from './modal.js';
import { openMarket } from './market.js';

const BONUS_LABELS = { atk: '攻击', def: '防御', hp: '气血', spirit: '灵力', agi: '身法' };
const KIND_ORDER = { equipment: 0, manual: 1, consumable: 2, material: 3, misc: 4 };

function signedText(value) {
  return value > 0 ? `+${value}` : String(value);
}

function bonusDeltaText(deltas) {
  return Object.entries(BONUS_LABELS)
    .filter(([key]) => Number(deltas?.[key]))
    .map(([key, label]) => `${label} ${signedText(deltas[key])}`)
    .join('，');
}

function qualityTag(def) {
  const quality = equipmentQuality(def);
  return el(
    'span',
    { class: `tag mini quality-${quality}` },
    EQUIP_QUALITIES[quality]?.name || '凡品'
  );
}

function itemDetails(def) {
  const stats = [
    def.appraisal?.finding,
    def.legacy && '传承 · '+def.legacy,
    def.insight && '下次参悟 +'+def.insight,
    def.affix && '词条 · ' + def.affix,
    def.scroll ? (def.scroll.element === 'ice' ? '冰' : '火') + '系威力 ' + def.scroll.power : itemStatText(def),
    def.toxicity && '丹毒 +' + def.toxicity,
    def.years && def.years + ' 年药龄',
    def.skill && '传承 · ' + def.skill.name
  ].filter(Boolean);
  const lines = [def.usage && '用途 · ' + def.usage, def.source && '来历 · ' + def.source,
    def.acquired && '初识 · 第' + def.acquired.turn + '回 ' + (def.acquired.location || '')].filter(Boolean);
  return el('div',{class:'bag-lore'},
    stats.length ? el('div',{class:'item-hint'},stats.join(' · ')) : null,
    lines.length ? el('details',{},el('summary',{},'查看来历与用途'),
      ...lines.map(line=>el('div',{class:'item-desc'},line))) : null);
}

export function openBag({ state, onChanged } = {}) {
  let mode = 'items';
  let pickerEl = null;
  let craftTimes = 1;

  const changed = () => {
    onChanged?.();
    render();
  };

  const closePicker = () => {
    if (!pickerEl) return;
    pickerEl.remove();
    pickerEl = null;
    document.removeEventListener('keydown', onPickerKey, true);
  };

  const onPickerKey = (event) => {
    if (event.key !== 'Escape' || !pickerEl) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    closePicker();
  };

  const openPicker = (slot) => {
    closePicker();
    const current = getItemDef(state, state.player.equipment?.[slot]);
    const candidates = inventoryList(state).filter(
      (item) =>
        item.kind === 'equipment' && item.slot === slot && item.id !== current?.id
    );
    const body = el('div', { class: 'picker-body' });
    if (!candidates.length) {
      body.append(
        el(
          'div',
          { class: 'picker-empty' },
          `当前没有可装备到${equipmentSlotLabel(slot)}的物品`
        )
      );
    } else {
      const list = el('div', { class: 'picker-list' });
      for (const item of candidates) {
        const compare = equipmentCompare(item.def, current);
        const delta = bonusDeltaText(compare.deltas);
        const hint = !current
          ? `可装备于${equipmentSlotLabel(slot)}：该栏位为空`
          : compare.score > 0
            ? `优于当前${current.name}${delta ? `：${delta}` : ''}`
            : compare.score < 0
              ? `弱于当前${current.name}${delta ? `：${delta}` : ''}`
              : `与当前${current.name}相当`;
        list.append(
          el(
            'div',
            { class: 'picker-item' },
            el('div', { class: 'item-icon' }, (item.name || '物').slice(0, 1)),
            el(
              'div',
              { class: 'item-main' },
              el(
                'div',
                { class: 'item-name' },
                item.name,
                el('span', { class: 'item-qty' }, `×${item.qty}`),
                qualityTag(item.def),
                el('span', { class: 'gear-cost' }, `神识 ${equipmentCost(item.def)}`)
              ),
              el('div', { class: 'item-desc' }, item.desc),
              el('div', { class: 'item-hint' }, hint)
            ),
            el(
              'button',
              {
                class: 'ghost small',
                onclick: () => {
                  const result = equipItem(state, item.id);
                  toast(result.message, result.ok ? 'success' : 'warn');
                  if (result.ok) {
                    closePicker();
                    changed();
                  }
                }
              },
              '装备'
            )
          )
        );
      }
      body.append(list);
    }

    const dialog = el(
      'div',
      { class: 'picker-dialog', role: 'dialog' },
      el(
        'div',
        { class: 'picker-dialog-head' },
        el(
          'div',
          { class: 'picker-head-text' },
          el('h3', {}, equipmentSlotLabel(slot)),
          el('p', {}, '从候选物品中选择一件装备到此槽位。')
        ),
        el(
          'button',
          { class: 'picker-close', title: '关闭', onclick: () => closePicker() },
          '×'
        )
      ),
      body,
      el(
        'div',
        { class: 'picker-dialog-foot' },
        el(
          'span',
          { class: 'picker-current' },
          current ? `当前：${current.name}` : '该槽位为空'
        ),
        el(
          'div',
          { class: 'picker-foot-actions' },
          current
            ? el(
                'button',
                {
                  class: 'ghost small',
                  onclick: () => {
                    const result = unequipItem(state, slot);
                    toast(result.message, result.ok ? 'success' : 'warn');
                    if (result.ok) {
                      closePicker();
                      changed();
                    }
                  }
                },
                '卸下当前'
              )
            : null,
          el('button', { class: 'ghost small', onclick: () => closePicker() }, '关闭')
        )
      )
    );

    const overlay = el(
      'div',
      {
        class: 'picker-overlay',
        onclick: (event) => {
          if (event.target === overlay) closePicker();
        }
      },
      dialog
    );
    document.body.append(overlay);
    pickerEl = overlay;
    document.addEventListener('keydown', onPickerKey, true);
  };

  const renderGear = () => {
    const gear = el('div', { class: 'bag-gear' });
    const capacity = equipmentCapacity(state.player);
    const used = equipmentLoad(state.player, state);
    const remaining = Math.max(0, capacity - used);
    const totals = Object.entries(BONUS_LABELS)
      .map(([key, label]) => ({ label, value: equipmentBonus(state.player, key, state) }))
      .filter((entry) => entry.value);
    gear.append(
      el(
        'div',
        { class: 'gear-head' },
        el(
          'div',
          { class: 'gear-summary' },
          el(
            'span',
            { class: 'gear-total' },
            `装备加成：${
              totals.length
                ? totals.map((entry) => `${entry.label} +${entry.value}`).join(' · ')
                : '无'
            }`
          ),
          el(
            'span',
            { class: `gear-load ${used > capacity ? 'warn' : ''}` },
            `神识占用 ${used}/${capacity} · 剩余 ${remaining}`
          )
        ),
        el(
          'div',
          { class: 'gear-actions' },
          el(
            'label',
            { class: 'gear-toggle' },
            el('input', {
              type: 'checkbox',
              checked: Boolean(state.flags?.autoEquip),
              onchange: (event) => {
                state.flags = state.flags || {};
                state.flags.autoEquip = Boolean(event.target.checked);
                changed();
              }
            }),
            el('span', {}, '装备自动变更')
          ),
          el(
            'button',
            {
              class: 'ghost small',
              onclick: () => {
                const result = autoEquipBest(state);
                if (!result.ok) {
                  toast('当前各栏位已是最优装备，或神识不足', 'info');
                  changed();
                  return;
                }
                toast(result.messages.join(' '), 'success', 5000);
                changed();
              }
            },
            '一键换装'
          )
        )
      )
    );
    for (const group of ITEM_SLOT_GROUPS) {
      const filled = group.slots.filter((slot) => state.player.equipment?.[slot]).length;
      const grid = el('div', { class: 'gear-grid' });
      for (const slot of group.slots) {
        const id = state.player.equipment?.[slot];
        const def = id ? getItemDef(state, id) : null;
        grid.append(
          el(
            'div',
            {
              class: `gear-slot ${def ? 'filled' : 'empty'}`,
              onclick: () => openPicker(slot)
            },
            el('span', { class: 'gear-slot-name' }, ITEM_SLOT_LABELS[slot]),
            el(
              'div',
              { class: 'gear-main' },
              def
                ? el(
                    'b',
                    {},
                    def.name,
                    qualityTag(def),
                    el('span', { class: 'gear-cost' }, `神识 ${equipmentCost(def)}`)
                  )
                : el('span', { class: 'muted' }, '空位'),
              el(
                'div',
                { class: 'item-desc' },
                def ? itemStatText(def) : '选择候选物品',
                def && slot === 'natal' ? ' · 温养 ' + natalLevel(state, id) + '/10' : ''
              )
            ),
            def
              ? el(
                  'button',
                  {
                    class: 'ghost small',
                    onclick: (event) => {
                      event.stopPropagation();
                      const result = unequipItem(state, slot);
                      toast(result.message, result.ok ? 'success' : 'warn');
                      if (result.ok) {
                        closePicker();
                        changed();
                      }
                    }
                  },
                  '卸下'
                )
              : null
          )
        );
      }
      gear.append(
        el(
          'div',
          { class: 'gear-group' },
          el(
            'div',
            { class: 'gear-group-title' },
            group.name,
            el('span', { class: 'gear-group-count' }, `${filled}/${group.slots.length}`)
          ),
          grid
        )
      );
    }
    return gear;
  };

  const renderItems = () => {
    const wrap = el('div', { class: 'form' }, renderGear());
    const items = inventoryList(state);
    const run = result => {
      toast(result.message,result.ok ? 'success' : 'warn');
      if (result.ok) changed();
    };
    for (const slot of ['treasure','natal']) {
      const id = state.player.equipment?.[slot];
      const b = relicBond(state,id);
      if (!b) continue;
      wrap.append(el('section',{class:'heritage-panel'},
        el('strong',{},bondText(b)),
        el('div',{class:'item-desc'},b.bound
          ? '实战催动并获胜可温养一层。三层唤醒器灵，调息缩短一回合，每场首次催动额外护体。'+
            (b.def.legacy ? (b.resonating ? '传承共鸣，耗灵 −2，护主盾由气血上限的 8% 提升到 12%。' : '研习同门传承并唤醒器灵可共鸣。') : '')
          : '认主后催动「'+b.art+'」，随温养提升威力。'),
        b.level<5 ? el('button',{class:'ghost small',onclick:()=>run(cultivateRelic(state,id,b.bound?'feed':'bind'))},
          b.bound?'温养 · 一阶妖丹 ×1':'结契认主') : null));
    }
    const actives = state.player.skills.filter(n=>getSkillDef(state,n)?.active);
    const materials = items.filter(i=>i.kind==='material' && !i.def.subtype && i.id!=='spirit_herb');
    if (actives.length && materials.length) {
      const skill = el('select',{'aria-label':'淬炼术法'},...actives.map(n=>el('option',{value:n},n)));
      const material = el('select',{'aria-label':'淬炼材料'},...materials.map(i=>el('option',{value:i.id},i.name+' ×'+i.qty)));
      const button = el('button',{class:'ghost small',onclick:()=>run(temperSkill(state,skill.value,material.value))});
      const update = () => {
        const level = state.player.skillPractice?.[skill.value]?.tempering || 0;
        button.disabled = level>=3 || materials.find(i=>i.id===material.value)?.qty<level+1;
        button.textContent = level>=3?'已淬炼至三重':'淬炼至第 '+(level+1)+' 重 · 消耗 '+(level+1)+' 份';
      };
      skill.onchange = material.onchange = update;
      wrap.append(el('details',{class:'heritage-panel'},el('summary',{},'术法淬炼 · 每重威力 +2'),skill,material,button));
      update();
    }
    if (state.player.insightBonus) wrap.append(el('div',{class:'item-hint'},'悟道药力尚存 · 下次有效参悟 +'+state.player.insightBonus));
    if (state.player.pillToxicity || items.some(i => i.def.toxicity)) {
      wrap.append(el('div',{class:'item-hint'},'丹毒 ' + (state.player.pillToxicity || 0) +
        '/100 · 含丹毒的丹药当前药效 ' + Math.round(100*pillFactor(state.player)) + '% · 每过一日消退 5 点'));
    }
    items.sort((a, b) => {
      const orderA = KIND_ORDER[a.kind] ?? 9;
      const orderB = KIND_ORDER[b.kind] ?? 9;
      if (orderA !== orderB) return orderA - orderB;
      if (a.kind === 'equipment') return equipmentScore(b.def) - equipmentScore(a.def);
      return String(a.name).localeCompare(String(b.name), 'zh-Hans-CN');
    });
    const list = el('div', { class: 'bag-list' });

    if (!items.length) {
      list.append(el('div', { class: 'empty-hint' }, '储物袋空空如也。'));
    }

    for (const item of items) {
      const usable =
        item.kind === 'consumable' &&
        (item.type === 'insight' || item.type === 'heal' ||
          item.type === 'spirit' ||
          Number(item.effect?.heal) > 0 ||
          Number(item.effect?.spirit) > 0);
      const equipable = item.kind === 'equipment';
      const pieces = manualSet(state,item.def);
      const studyable = item.kind === 'manual' && item.def?.skill;
      const sellable = Number(item.value) > 0;
      const hint = equipable
        ? (() => {
            const current = getItemDef(state, state.player.equipment?.[item.slot]);
            const compare = equipmentCompare(item.def, current);
            const delta = bonusDeltaText(compare.deltas);
            if (!current) {
              return `可装备于${equipmentSlotLabel(item.slot)}：该栏位为空`;
            }
            if (compare.score > 0) {
              return `优于当前${current.name}${delta ? `：${delta}` : ''}`;
            }
            if (compare.score < 0) {
              return `弱于当前${current.name}${delta ? `：${delta}` : ''}`;
            }
            return `与当前${current.name}相当`;
          })()
        : item.kind === 'manual'
          ? (pieces?.text || '研习后可习得其中功法')
          : item.kind === 'material'
            ? '炼丹 / 炼器材料'
            : item.type === 'breakthrough' || Number(item.effect?.breakthrough) > 0
              ? '突破时可服用'
              : item.type === 'battle'
                ? (item.def.scroll ? '斗法中主动使用' : '战斗中自动生效')
                : '';
      list.append(
        el(
          'div',
          { class: 'bag-item' },
          el('div', { class: 'item-icon' }, (item.name || '物').slice(0, 1)),
          el(
            'div',
            { class: 'item-main' },
            el(
              'div',
              { class: 'item-name' },
              item.name,
              el('span', { class: 'item-qty' }, `×${item.qty}`),
              el('span', { class: 'tag mini item-kind' }, TYPES[item.def.subtype] || ITEM_KIND_LABELS[item.kind] || '杂物'),
              (equipable || item.def.quality) ? qualityTag(item.def) : null
            ),
            el('div', { class: 'item-desc' }, item.desc),
            item.def.quality ? itemDetails(item.def) : null,
            hint ? el('div', { class: 'item-hint' }, hint) : null
          ),
          el(
            'div',
            { class: 'item-actions' },
            herbYield(item.def) ? el('button',{
              class:'ghost small',
              onclick: () => {
                const result = processHerb(state,item.id);
                toast(result.message,result.ok ? 'success' : 'warn');
                if (result.ok) changed();
              }
            },'炮制一株 → 凝露草×' + herbYield(item.def)) : null,
            usable
              ? el(
                  'button',
                  {
                    class: 'ghost small',
                    onclick: () => {
                      const result = useItem(state, item.id);
                      toast(result.message, result.ok ? 'success' : 'warn');
                      if (result.ok) changed();
                    }
                  },
                  '使用'
                )
              : null,
            equipable
              ? el(
                  'button',
                  {
                    class: 'ghost small',
                    onclick: () => {
                      const result = equipItem(state, item.id);
                      toast(result.message, result.ok ? 'success' : 'warn');
                      if (result.ok) changed();
                    }
                  },
                  '装备'
                )
              : null,
            studyable
              ? el(
                  'button',
                  {
                    class: 'ghost small',
                    onclick: () => {
                      const result = studyManual(state, item.id);
                      toast(result.message, result.ok ? 'success' : 'warn');
                      if (result.ok) changed();
                    }
                  },
                  pieces ? '合卷研习' : '研习'
                )
              : null,
            sellable
              ? el(
                  'button',
                  {
                    class: 'ghost small',
                    onclick: () => {
                      const result = sellItem(state, item.id);
                      toast(result.message, result.ok ? 'success' : 'warn');
                      if (result.ok) changed();
                    }
                  },
                  '出售'
                )
              : null
          )
        )
      );
    }

    wrap.append(list);
    return wrap;
  };

  const renderCrafts = (kind) => {
    const wrap = el('div', { class: 'form' });
    const recipes = CRAFT_RECIPES.filter((recipe) => recipe.kind === kind);
    const toolbar = el(
      'div',
      { class: 'craft-toolbar' },
      el('span', {}, '连续炼制'),
      el(
        'select',
        {
          class: 'input',
          onchange: (event) => {
            craftTimes = Math.max(1, Math.min(10, Number(event.target.value) || 1));
            render();
          }
        },
        ...[1, 3, 5, 10].map((value) =>
          el(
            'option',
            { value: String(value), selected: craftTimes === value },
            `×${value}`
          )
        )
      ),
      el('span', { class: 'muted' }, '按次数连续开炉，材料不足时自动停止')
    );
    wrap.append(toolbar);
    const list = el('div', { class: 'craft-list' });
    for (const recipe of recipes) {
      const inputs = recipe.inputs.map((input) => {
        const def = getItemDef(state, input.id);
        const have = state.inventory.find((item) => item.id === input.id)?.qty || 0;
        return {
          ...input,
          name: def?.name || input.id,
          have,
          enough: have >= input.qty
        };
      });
      const enoughStones = state.player.stones >= recipe.stones;
      const ready = inputs.every((input) => input.enough) && enoughStones;
      const craftable = maxCraftTimes(state, recipe);
      const actual = Math.min(craftTimes, craftable);
      const outputName = recipe.fixed
        ? getItemDef(state, recipe.fixed.id)?.name || recipe.fixed.id
        : `随机${slotGroupName(recipe.slot)}`;
      const qualityText =
        recipe.kind === 'forge'
          ? Object.entries(forgeQualityOdds(state.player.realm, state))
              .map(
                ([quality, chance]) =>
                  `${EQUIP_QUALITIES[quality]?.name || quality} ${Math.round(chance * 100)}%`
              )
              .join(' · ')
          : '';
      list.append(
        el(
          'div',
          { class: `craft-item ${ready ? 'ready' : ''}` },
          el(
            'div',
            { class: 'craft-main' },
            el('div', { class: 'item-name' }, recipe.name),
            el('div', { class: 'item-desc' }, recipe.desc),
            el(
              'div',
              { class: 'craft-cost' },
              ...inputs.map((input) =>
                el(
                  'span',
                  { class: `tag mini ${input.enough ? '' : 'warn'}` },
                  `${input.name} ${input.have}/${input.qty}`
                )
              ),
              el('span', { class: `tag mini ${enoughStones ? '' : 'warn'}` }, `灵石 ${recipe.stones}`),
              el('span', { class: `tag mini ${craftable ? '' : 'warn'}` }, `可炼 ${craftable} 次`)
            ),
            el(
              'div',
              { class: 'item-hint' },
              `产出：${outputName}${recipe.fixed ? ` ×${recipe.fixed.qty}` : ''}${
                qualityText ? ` · 品质：${qualityText}` : ''
              }`
            )
          ),
          el(
            'button',
            {
              class: 'ghost small',
              disabled: !ready || actual < 1,
              onclick: () => {
                const result = craftItem(state, recipe.id, craftTimes);
                toast(
                  result.message,
                  result.ok
                    ? result.times < result.requested
                      ? 'warn'
                      : 'success'
                    : 'warn',
                  5000
                );
                if (result.ok) changed();
              }
            },
            ready ? `${kind === 'alchemy' ? '炼丹' : kind === 'talisman' ? '画符' : '炼制'} ×${actual}` : kind === 'alchemy' ? '炼丹' : kind === 'talisman' ? '画符' : '炼制'
          )
        )
      );
    }
    wrap.append(list);
    return wrap;
  };

  const render = () => {
    const atMarket = isAtMarket(state);
    const body = el('div', { class: 'form' });
    body.append(el('div', { class: 'bag-head' }, el('span', {}, '灵石'), el('b', {}, state.player.stones)));
    if (mode === 'items') body.append(renderItems());
    else if (mode === 'journal') body.append(evolutionJournal(state,changed));
    else if (mode === 'alchemy') body.append(renderCrafts('alchemy'));
    else if (mode === 'forge') body.append(renderCrafts('forge'));
    else body.append(renderCrafts(mode));

    const footer = el(
      'div',
      { class: 'modal-actions' },
      mode === 'items'
        ? el(
            'div',
            { class: 'bag-tools' },
            el('button',{class:'ghost small',onclick:()=>{mode='journal';render();}},'演化录'),
            el('button', { class: 'ghost small', onclick: () => { mode = 'alchemy'; render(); } }, '炼丹'),
            el('button', { class: 'ghost small', onclick: () => { mode = 'forge'; render(); } }, '炼器'),
            el('button', { class: 'ghost small', onclick: () => { mode = 'talisman'; render(); } }, '符箓'),
            el(
              'button',
              {
                class: 'ghost small',
                disabled: !atMarket,
                title: atMarket ? '进入坊市' : '需身处坊市',
                onclick: () => {
                  forceClose();
                  openMarket({ state, onChanged });
                }
              },
              atMarket ? '坊市' : '坊市（需身处坊市）'
            )
          )
        : el('button', { class: 'ghost', onclick: () => { mode = 'items'; render(); } }, '返回'),
      el('button', { class: 'ghost', onclick: () => forceClose() }, '关闭')
    );

    openModal({
      title:
        mode === 'items'
          ? '储物袋'
          : mode === 'journal' ? '演化录 · 物品与传承' : mode === 'alchemy'
            ? '丹房 · 炼丹'
            : mode === 'forge'
              ? '器坊 · 炼器'
              : '符房 · 画符',
      body,
      footer,
      width: '700px',
      onClose: () => closePicker()
    });
  };

  render();
}
