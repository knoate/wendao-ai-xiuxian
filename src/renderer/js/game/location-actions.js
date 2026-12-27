import { activeEvent } from './regional-events.js';
import { currentMapNode } from './map.js';
import {
  addItem,
  addLog,
  advanceHours,
  advanceTime,
  restoreStamina,
  spendStamina,
  touch
} from './state.js';
import { STAMINA_MAX, maxHp, maxSpirit, staminaOf } from './stats.js';
import { seasonOf } from './time.js';
import { weatherGatherFactor } from './weather.js';
import { addProficiency, gatherYieldFactor } from './proficiency.js';

const SEASON_GATHER = { 春: 1.2, 夏: 1.05, 秋: 1.1, 冬: 0.75 };

export function dayNumber(time) {
  const year = Math.max(1, Math.round(Number(time?.year) || 1));
  const month = Math.max(1, Math.min(12, Math.round(Number(time?.month) || 1)));
  const day = Math.max(1, Math.min(30, Math.round(Number(time?.day) || 1)));
  return (year - 1) * 360 + (month - 1) * 30 + day;
}

/** 根据当前舆图地点返回可用的地点互动。 */
export function locationActions(state) {
  const node = currentMapNode(state?.map);
  if (!node) return [];
  const actions = [];
  if (node.type === 'market') {
    actions.push({ id: 'market', label: '坊市交易', kind: 'market' });
  }
  if (node.type === 'town') {
    actions.push({ id: 'rest', label: '客栈歇息', kind: 'rest' });
  }
  if (node.type === 'sect') {
    actions.push({ id: 'sect-mission', label: '宗门任务', kind: 'sect-mission' });
    actions.push({ id: 'sect-exchange', label: '贡献兑换', kind: 'sect-exchange' });
  }
  if (node.type === 'wilds' || node.type === 'secret') {
    const mine = node.id === 'lingkuang_mountain' || /矿/.test(node.name);
    actions.push({ id: 'gather', label: mine ? '开采灵石' : '采药寻材', kind: 'gather' });
  }
  if (node.type === 'ruin') {
    actions.push({ id: 'search', label: '搜刮废墟', kind: 'ruin' });
  }
  return actions;
}

export function restAtInn(state) {
  const node = currentMapNode(state?.map);
  if (!node || node.type !== 'town') {
    return { ok: false, message: '此地没有可投宿的客栈。' };
  }
  const player = state.player;
  const cost = 2 + Math.max(0, Number(player.realm) || 0) * 2;
  if ((Number(player.stones) || 0) < cost) {
    return { ok: false, message: `住店需 ${cost} 枚灵石，你身上的灵石不够。` };
  }
  player.stones -= cost;
  const events = advanceTime(state, 1);
  state.time.hour = 7;
  player.hp = maxHp(player, state);
  player.spirit = maxSpirit(player, state);
  player.stamina = STAMINA_MAX;
  const cooking = addProficiency(state, 'cooking', 1);
  addLog(state, 'system', `你在${node.name}的客栈歇息一夜，气血、灵力与精力尽复。`);
  touch(state);
  return {
    ok: true,
    message: `你在${node.name}歇息一夜，花了 ${cost} 枚灵石，气血、灵力与精力尽复。${
      cooking ? `（灵膳熟练度 +${cooking.gained}）` : ''
    }`,
    events
  };
}

export function gatherAtNode(state) {
  const node = currentMapNode(state?.map);
  if (!node) return { ok: false, message: '你尚未在舆图上落脚。' };
  const gatherable =
    node.type === 'wilds' || node.type === 'secret' || node.type === 'ruin' || /矿|谷|山|林/.test(node.name);
  if (!gatherable) return { ok: false, message: '此地没有什么可采的灵材。' };

  const today = dayNumber(state.time);
  const last = node.exploration?.gather ?? state.flags?.gather;
  if (last && last.nodeId === node.id && today - last.day < 2) {
    return { ok: false, message: '此地刚被你搜过，过两日再来吧。' };
  }

  const mine = node.id === 'lingkuang_mountain' || /矿/.test(node.name);
  if (staminaOf(state.player) < 8) {
    return { ok: false, message: '精力不足，先打坐调息再采药。' };
  }
  const factor =
    weatherGatherFactor(state) *
    (SEASON_GATHER[seasonOf(state.time)] || 1) *
    gatherYieldFactor(state);
  const herbs = Math.max(1, Math.round((1 + Math.random()) * factor)) + (activeEvent(state,node)?.kind==='bloom'?2:0);
  const stones = mine ? Math.round((4 + Math.random() * 8) * factor) : 0;
  const gotCore = Math.random() < 0.25 + (mine ? 0.15 : 0);
  if (herbs > 0) addItem(state, 'spirit_herb', herbs);
  if (stones > 0) state.player.stones += stones;
  if (gotCore) addItem(state, 'beast_core', 1);

  (node.exploration ??= {}).gather = { nodeId: node.id, day: today };
  advanceTime(state, 1, { onRoad: true });
  spendStamina(state, 8);
  const planting = addProficiency(state, 'planting', 1);
  const parts = [`凝露草×${herbs}`];
  if (stones) parts.push(`灵石 ${stones}`);
  if (gotCore) parts.push('一阶妖丹×1');
  const message = `你在${node.name}${mine ? '开采灵石' : '采药寻材'}，获得${parts.join('、')}（精力 -8）。${
    planting ? `（种植熟练度 +${planting.gained}）` : ''
  }`;
  addLog(state, 'system', message);
  touch(state);
  return { ok: true, message, items: { herbs, stones, core: gotCore } };
}

export function searchRuin(state) {
  const node = currentMapNode(state?.map);
  if (!node || node.type !== 'ruin') {
    return { ok: false, message: '此地没有可搜刮的废墟。' };
  }
  if (staminaOf(state.player) < 8) {
    return { ok: false, message: '精力不足，先打坐调息再翻找废墟。' };
  }
  const today = dayNumber(state.time);
  const last = node.exploration?.ruinSearch ?? state.flags?.ruinSearch;
  if (last && last.nodeId === node.id && today - last.day < 3) {
    return { ok: false, message: '废墟已被你翻遍，过几日再来碰碰运气吧。' };
  }

  const stones = 5 + Math.floor(Math.random() * 16);
  state.player.stones += stones;
  const foundItem = Math.random() < 0.45;
  if (foundItem) addItem(state, 'heal_pill', 1);
  const danger = Math.max(0, Number(node.danger) || 0);
  const encounter =
    Math.random() < 0.12 + danger * 0.04
      ? {
          name: '守洞妖物',
          tier: 0,
          desc: '废墟深处的阴影里，一双兽目骤然睁开。'
        }
      : null;

  (node.exploration ??= {}).ruinSearch = { nodeId: node.id, day: today };
  advanceTime(state, 1, { onRoad: true });
  spendStamina(state, 8);
  const message = `你翻检${node.name}的残垣断壁，得到 ${stones} 枚灵石${
    foundItem ? '和一枚疗伤丹' : ''
  }（精力 -8）。${encounter ? '废墟深处忽然传来异响。' : ''}`;
  addLog(state, 'map', message);
  touch(state);
  return { ok: true, message, encounter };
}

export function meditateRest(state) {
  const player = state?.player;
  if (!player) return { ok: false, message: '尚未开局。' };
  if (staminaOf(player) >= STAMINA_MAX && !player.pillToxicity) {
    return { ok: false, message: '精力已满，无需再调息。' };
  }
  const events = advanceHours(state, 4);
  const purged = Math.min(8,player.pillToxicity || 0);
  if (purged) player.pillToxicity -= purged;
  const gained = restoreStamina(state, 25);
  player.hp = Math.min(
    maxHp(player, state),
    player.hp + Math.round(maxHp(player, state) * 0.05)
  );
  touch(state);
  const message = `你就地盘膝调息四个时辰，精力恢复 ${gained}。${purged ? "消解丹毒 "+purged+" 点。" : ""}`;
  addLog(state, 'system', message);
  return { ok: true, message, events };
}
