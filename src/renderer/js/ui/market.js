import {stoneText} from '../game/mythic.js';
import { el } from '../util/dom.js';
import { inventoryList } from '../game/state.js';
import {
  itemStatText,
  ITEM_KIND_LABELS,
  EQUIP_QUALITIES,
  equipmentQuality,
  equipmentCompare,
  getItemDef
} from '../game/stats.js';
import { buyItem, isAtMarket, marketStock, sellItem } from '../game/economy.js';
import { openModal, forceClose, toast } from './modal.js';

export function openMarket({ state, onChanged } = {}) {
  if (!state) return;
  if (!isAtMarket(state)) {
    toast('需身处坊市，方能交易。', 'warn');
    return;
  }

  const trade=state.player.traits?.includes('world_trade');
  const render = () => {
    const body = el('div', { class: 'form' });
    body.append(el('div', { class: 'bag-head' }, el('span', {}, '灵石'), el('b', {}, stoneText(state.player))));

    if(trade) body.append(el('small',{class:'item-hint'},'与角色共用灵石 · 近三段正文影响上架，行商每三回合换货。'));
    body.append(el('h4', { class: 'market-section' }, trade?'万界货架':'坊市货架'));
    const stockList = el('div', { class: 'market-list' });
    for (const entry of marketStock(state)) {
      const owned = state.inventory.find((item) => item.id === entry.id)?.qty || 0;
      const equipable = entry.def.kind === 'equipment';
      const quality = equipable ? equipmentQuality(entry.def) : '';
      const current = equipable ? getItemDef(state, state.player.equipment?.[entry.def.slot]) : null;
      const compare = equipable ? equipmentCompare(entry.def, current) : null;
      const compareText = !equipable
        ? ''
        : !current
          ? '（该栏位为空）'
          : compare.score > 0
            ? '（优于当前装备）'
            : compare.score < 0
              ? '（弱于当前装备）'
              : '（与当前相当）';
      stockList.append(
        el(
          'div',
          { class: 'market-item' },
          el('div', { class: 'item-icon' }, entry.def.name.slice(0, 1)),
          el(
            'div',
            { class: 'item-main' },
            el(
              'div',
              { class: 'item-name' },
              entry.def.name,
              el('span', { class: 'tag mini item-kind' }, ITEM_KIND_LABELS[entry.def.kind] || '杂物'),
              equipable
                ? el(
                    'span',
                    { class: `tag mini quality-${quality}` },
                    EQUIP_QUALITIES[quality]?.name || '凡品'
                  )
                : null,
              owned ? el('span', { class: 'item-qty' }, `已有 ${owned}`) : null
            ),
            entry.reason ? el('div',{class:'item-hint'},entry.reason) : null,
            el('div', { class: 'item-desc' }, entry.def.desc || ''),
            itemStatText(entry.def)
              ? el('div', { class: 'item-hint' }, `${itemStatText(entry.def)}${compareText}`)
              : null
          ),
          el(
            'div',
            { class: 'market-price' },
            el('span', {}, `${entry.price} 灵石`),
            el(
              'button',
              {
                class: 'ghost small',
                disabled: state.player.stones < entry.price,
                onclick: () => {
                  const result = buyItem(state, entry.id);
                  toast(result.message, result.ok ? 'success' : 'warn');
                  if (result.ok) {
                    onChanged?.();
                    render();
                  }
                }
              },
              trade && state.player.stones < entry.price ? '灵石不足' : '购买'
            )
          )
        )
      );
    }
    body.append(stockList);

    body.append(el('h4', { class: 'market-section' }, '出售'));
    const items = inventoryList(state).filter((item) => Number(item.value) > 0);
    const sellList = el('div', { class: 'market-list' });
    if (!items.length) sellList.append(el('div', { class: 'empty-hint' }, '并无可售之物。'));
    for (const item of items) {
      sellList.append(
        el(
          'div',
          { class: 'market-item' },
          el('div', { class: 'item-icon' }, item.name.slice(0, 1)),
          el(
            'div',
            { class: 'item-main' },
            el('div', { class: 'item-name' }, item.name, el('span', { class: 'item-qty' }, `×${item.qty}`)),
            el('div', { class: 'item-desc' }, item.desc)
          ),
          el(
            'div',
            { class: 'market-price' },
            el('span', {}, `${Math.max(1, Math.round(item.value))} 灵石`),
            el(
              'button',
              {
                class: 'ghost small',
                onclick: () => {
                  const result = sellItem(state, item.id);
                  toast(result.message, result.ok ? 'success' : 'warn');
                  if (result.ok) {
                    onChanged?.();
                    render();
                  }
                }
              },
              '出售'
            )
          )
        )
      );
    }
    body.append(sellList);

    openModal({
      title: trade?'万界商铺':'青牛镇坊市',
      body,
      footer: el(
        'div',
        { class: 'modal-actions' },
        el('button', { class: 'ghost', onclick: () => forceClose() }, trade?'离开商铺':'离开坊市')
      ),
      width: '760px'
    });
  };

  render();
}
