import { ITEMS, getItemDef } from './stats.js';
import { parseStateDelta } from './protocol.js';
import { reconcileSkills } from './story-study.js';
import { inferItemType } from './story-items.js';
import { excludeRecountedRewards } from './battle-story.js';

function quantity(s) {
  if (!s) return 1;
  if (/^\d+$/.test(s)) return Number(s);
  const digit = v => '零一二三四五六七八九'.indexOf(v.replace('两','二'));
  if (/^[一二两三四五六七八九]?十[一二三四五六七八九]?$/.test(s)) {
    const [a,b] = s.split('十');
    return (a ? digit(a) : 1)*10 + (b ? digit(b) : 0);
  }
  return digit(s);
}

// 仅补齐主角已完成、数量明确的交割。报价、意图、对白和不确定的条目交给状态检测。
function reconcileItems(delta,state,story,notes) {
  const names = new Map();
  const aliases = new Map();
  for (const [id,d] of [...Object.entries(ITEMS),...Object.entries(state.customItems || {}),...(delta.itemDefs || []).map(d=>[d.id,d])]) {
    if (names.has(d.name)) aliases.set(id,names.get(d.name));
    else names.set(d.name,id);
  }
  const rows = {};
  for (const key of ['addItems','removeItems']) {
    rows[key] = new Map();
    for (const {id,qty} of delta[key] || []) {
      const real = aliases.get(id) || id;
      rows[key].set(real,Math.max(qty,rows[key].get(real)||0));
    }
  }
  const explicit = new Map();
  const simple = !/[，,；]/.test(story) && story.trim().split(/[。！？\n]/).filter(Boolean).length === 1;
  let stones = 0, hasStones = false;
  for (const sentence of story.replace(/“[^”]*”|「[^」]*」道/g,'').split(/[。！？；\n]/)) {
    if (/若是|倘若|打算|准备|未能|并未|清点|回忆|将会|假如|是否/.test(sentence)) continue;
    const match = sentence.trim().match(/^(?:你|我|主角)(?:又|共|共计|当即|终于|随后|一共)?(获得|收下|得到|拾得|拾起|买下|购入|卖出|售出|服下|用掉|消耗|支付|花费|付出|交出)了?(.+)$/);
    if (!match) continue;
    const loss = /卖出|售出|服下|用掉|消耗|支付|花费|付出|交出/.test(match[1]);
    const key = loss ? 'removeItems' : 'addItems';
    for (const part of match[2].split(/、|以及|和/)) {
      const m = part.trim().match(/^([0-9一二两三四五六七八九十]+)(?:枚|颗|块|株|瓶|把|柄|张|件|份|本|卷|粒|个)?(?:下品)?[《「【]?([\u4e00-\u9fff]{2,16})[》」】]?$/);
      if (!m) continue;
      const qty = quantity(m[1]), name = m[2];
      if (!(qty>0)) continue;
      if (name === '灵石') {
        hasStones = true;
        stones += loss ? -qty : qty;
        continue;
      }
      if (qty>99 || /的|给|并|随后|收入|放入|装入|放进|交给|用于|来自|可以/.test(name)) continue;
      let id = names.get(name);
      const kind = inferItemType(name);
      if (!id && !loss && kind !== 'misc' && (delta.itemDefs?.length || 0)<12) {
        const def = parseStateDelta(JSON.stringify({itemDefs:[{name,kind}]})).delta.itemDefs?.[0];
        if (!def || getItemDef(state,def.id)) continue;
        (delta.itemDefs ||= []).push(def);
        names.set(name,id=def.id);
      }
      if (!id) continue;
      const token = key+'|'+id;
      explicit.set(token,(explicit.get(token)||0)+qty);
      if (match[1] === '服下') {
        const def = getItemDef(state,id);
        const available = state.inventory.find(i=>i.id===id)?.qty || 0;
        if (available >= qty && def?.toxicity) (delta.pillsTaken ||= []).push({id,qty});
      }
    }
  }
  if (hasStones && (simple || delta.stones == null) && Math.abs(stones)<=30000) delta.stones = stones;
  for (const [token,qty] of explicit) {
    const [key,id] = token.split('|');
    if (!rows[key].has(id) || simple) rows[key].set(id,Math.min(99,qty));
    else if (rows[key].get(id)!==qty) notes.push('正文与结算数量不符，请核对「'+(getItemDef(state,id)?.name || id)+'」。');
  }
  for (const key of Object.keys(rows)) {
    if (rows[key].size) delta[key] = Array.from(rows[key],([id,qty])=>({id,qty}));
  }
  if (hasStones && stones !== delta.stones) notes.push('正文与灵石结算不符，请核对收支。');
  const short = delta.removeItems?.some(({id,qty}) => qty >
    (state.inventory.find(i=>i.id===id)?.qty || 0)+(rows.addItems.get(id)||0));
  if (short || delta.stones < -state.player.stones) {
    for (const key of ['addItems','removeItems','stones','pillsTaken']) delete delta[key];
    notes.push('库存或灵石不足，本次物品与灵石收付均未执行。');
  }
}

export function reconcileStory(delta,ctx,stage='all') {
  const {state,narrative,previousBattle} = ctx;
  if (ctx.encounter?.spar) {
    delete delta.hp;
    if (delta.flags) delete delta.flags.dead;
  }
  const notes = [];
  if (stage === 'all' || stage === 'character') reconcileSkills(delta,state,narrative);
  if (stage === 'all' || stage === 'items') reconcileItems(delta,state,narrative,notes);
  excludeRecountedRewards(delta,previousBattle,narrative);
  return notes;
}
