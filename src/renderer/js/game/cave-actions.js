import { uid } from '../util/id.js';
import { createRng } from '../util/rng.js';
import { clamp, clampInt } from '../util/clamp.js';
import { currentMapNode, findMapNode } from './map.js';
import {
  fieldWait,
  CAVE_RAID_INTERVAL,
  CAVE_ROOM_MAX,
  CAVE_VEINS,
  caveCultivationMultiplier,
  caveDayNumber,
  caveDefenseBreakdown,
  caveDefenseScore,
  caveFieldStatus,
  caveFieldYield,
  caveRoomById,
  caveRoomCost,
  normalizeCave
} from './cave.js';
import {
  addItem,
  addLog,
  addTimeline,
  advanceTime,
  countItem,
  gainExp,
  removeItem,
  touch
} from './state.js';
import { maxHp, stageNeed } from './stats.js';
import { addProficiency, gatherYieldFactor } from './proficiency.js';

const CAVE_NODE_TYPES = ['wilds', 'secret', 'ruin'];

function randomSource(state, rng) {
  if (typeof rng === 'function') return rng;
  state.player.rngSeed = ((Number(state.player.rngSeed) || 1) + 1) >>> 0;
  const source = createRng(state.player.rngSeed);
  return () => source.next();
}

function addCaveHistory(cave, state, text) {
  cave.history = Array.isArray(cave.history) ? cave.history : [];
  cave.history.push({
    day: caveDayNumber(state.time),
    turn: Math.max(0, Number(state.turn) || 0),
    text: String(text || '').slice(0, 160)
  });
  if (cave.history.length > 40) cave.history.shift();
}

export function caveCostText(cost) {
  if (!cost) return '';
  const parts = [];
  if (cost.stones) parts.push(`灵石 ${cost.stones}`);
  if (cost.spirit_herb) parts.push(`凝露草 ${cost.spirit_herb}`);
  if (cost.beast_core) parts.push(`一阶妖丹 ${cost.beast_core}`);
  return parts.join(' · ') || '免费';
}

/** 当前地点能否开辟洞府，以及探查成功率与灵脉预估。 */
export function caveSiteInfo(state) {
  const node = currentMapNode(state?.map);
  if (!node) return null;
  const cave = normalizeCave(state?.cave);
  const ownedHere = cave.owned && cave.nodeId === node.id;
  const eligible = CAVE_NODE_TYPES.includes(node.type);
  if (!eligible && !ownedHere) return null;
  const danger = clampInt(node.danger ?? 0, 0, 5);
  const chance = clamp(58 + (Number(state.player?.realm) || 0) * 7 - danger * 7, 20, 92);
  const vein = clamp(1 + Math.floor((danger + 1) / 2), 1, CAVE_VEINS.length);
  return { node, ownedHere, danger, chance, vein };
}

/** 探查并尝试占据当前地点的废弃洞府。 */
export function exploreCave(state, { rng } = {}) {
  const cave = normalizeCave(state.cave);
  if (cave.owned) return { ok: false, message: '你已有一处洞府，不可再占第二处。' };
  const site = caveSiteInfo(state);
  if (!site) return { ok: false, message: '需身处山野、秘境或遗迹，才能寻觅洞府。' };
  const player = state.player;
  const hpMax = maxHp(player, state);
  if (player.hp <= Math.round(hpMax * 0.2)) {
    return { ok: false, message: '伤势过重，先疗伤再探查洞府。' };
  }

  const random = randomSource(state, rng);
  const success = random() * 100 < site.chance;
  state.cave = cave;
  advanceTime(state, 1);

  if (success) {
    const vein = clamp(site.vein + (random() < 0.25 ? 1 : 0), 1, CAVE_VEINS.length);
    const stones = 20 + site.danger * 5 + Math.floor(random() * 30);
    const herbs = 2 + Math.floor(random() * 4);
    const cores = random() < 0.55 ? 1 : 0;
    cave.owned = true;
    cave.id = cave.id || uid('cave');
    cave.name = `${site.node.name}洞府`.slice(0, 20);
    cave.nodeId = site.node.id;
    cave.vein = vein;
    cave.rooms.cultivation = Math.max(1, cave.rooms.cultivation);
    cave.field = { plantedDay: null, crop: 'spirit_herb' };
    cave.lastRaidDay = caveDayNumber(state.time);
    cave.claimedAtTurn = Math.max(0, Number(state.turn) || 0);
    cave.updatedTurn = cave.claimedAtTurn;
    player.stones += stones;
    if (herbs) addItem(state, 'spirit_herb', herbs);
    if (cores) addItem(state, 'beast_core', cores);
    const message = `你破开残存禁制，占据${site.node.name}的废弃洞府，得「${CAVE_VEINS[vein - 1].name}」，并搜出灵石 ${stones}、凝露草×${herbs}${
      cores ? '、一阶妖丹×1' : ''
    }。`;
    addCaveHistory(cave, state, message);
    addLog(state, 'map', message);
    addTimeline(state, { kind: 'event', title: '开辟洞府', text: message });
    touch(state);
    return { ok: true, claimed: true, cave, messages: [message], rewards: { stones, herbs, cores } };
  }

  const damage = Math.max(1, Math.round(hpMax * (0.15 + random() * 0.2)));
  player.hp = Math.max(1, player.hp - damage);
  const encounter =
    random() < 0.55
      ? {
          name: `${site.node.name}守洞妖兽`,
          tier: clampInt(1 + Math.floor(site.danger / 2), 0, 3),
          desc: '洞府深处传来低沉的兽吼，一道黑影扑出。'
        }
      : null;
  const message = `你深入${site.node.name}，触动残存禁制，气血 -${damage}${
    encounter ? '，守洞妖兽随即扑出' : '，只得暂且退走'
  }。`;
  addLog(state, 'danger', message);
  touch(state);
  return { ok: true, claimed: false, encounter, messages: [message] };
}

/** 升级洞府设施，消耗灵石与材料。 */
export function upgradeCaveRoom(state, roomId) {
  const cave = normalizeCave(state.cave);
  if (!cave.owned) return { ok: false, message: '你还没有自己的洞府。' };
  const room = caveRoomById(roomId);
  if (!room) return { ok: false, message: '洞府中没有这处设施。' };
  const level = cave.rooms[roomId] || 0;
  if (level >= CAVE_ROOM_MAX) return { ok: false, message: `${room.name}已至顶阶。` };
  const cost = caveRoomCost(roomId, level);
  const player = state.player;
  if ((player.stones || 0) < cost.stones) {
    return { ok: false, message: `灵石不足，升级${room.name}需 ${cost.stones} 枚。` };
  }
  if (cost.spirit_herb && countItem(state, 'spirit_herb') < cost.spirit_herb) {
    return { ok: false, message: `凝露草不足，需 ${cost.spirit_herb} 株。` };
  }
  if (cost.beast_core && countItem(state, 'beast_core') < cost.beast_core) {
    return { ok: false, message: `一阶妖丹不足，需 ${cost.beast_core} 枚。` };
  }
  player.stones -= cost.stones;
  if (cost.spirit_herb) removeItem(state, 'spirit_herb', cost.spirit_herb);
  if (cost.beast_core) removeItem(state, 'beast_core', cost.beast_core);
  cave.rooms[roomId] = level + 1;
  cave.updatedTurn = Math.max(0, Number(state.turn) || 0);
  state.cave = cave;
  const message = `你将${room.name}升至 ${level + 1} 阶，耗费 ${caveCostText(cost)}。`;
  addCaveHistory(cave, state, message);
  addLog(state, 'system', message);
  touch(state);
  return { ok: true, message, level: level + 1, room };
}

/** 在灵田播下凝露草种子。 */
export function plantCaveField(state) {
  const cave = normalizeCave(state.cave);
  if (!cave.owned) return { ok: false, message: '你还没有自己的洞府。' };
  if (cave.field.plantedDay !== null) return { ok: false, message: '灵田里已经种着灵草了。' };
  if (!removeItem(state, 'spirit_herb', 1)) {
    return { ok: false, message: '需要一株凝露草作种。' };
  }
  cave.field.plantedDay = caveDayNumber(state.time);
  cave.field.plantedHour = state.time.hour??0;
  cave.field.crop = 'spirit_herb';
  cave.updatedTurn = Math.max(0, Number(state.turn) || 0);
  state.cave = cave;
  const message = `你在灵田种下一株凝露草，约 ${fieldWait(caveFieldStatus(state))}后可收。`;
  addCaveHistory(cave, state, message);
  addLog(state, 'system', message);
  touch(state);
  return { ok: true, message };
}

/** 收获成熟的灵田，产量受灵田等级、灵脉与种植熟练度影响。 */
export function harvestCaveField(state) {
  const cave = normalizeCave(state.cave);
  if (!cave.owned) return { ok: false, message: '你还没有自己的洞府。' };
  const status = caveFieldStatus(state);
  if (status.state === 'empty') return { ok: false, message: '灵田里还没有种下灵草。' };
  if (status.state === 'growing') {
    return { ok: false, message: `灵草尚未成熟，还需 ${fieldWait(status)}。` };
  }
  const amount = Math.max(1, Math.round(caveFieldYield(state) * gatherYieldFactor(state)));
  addItem(state, 'spirit_herb', amount);
  const gained = addProficiency(state, 'planting', 2);
  cave.field.plantedDay = null;
  cave.updatedTurn = Math.max(0, Number(state.turn) || 0);
  state.cave = cave;
  const message = `灵田收获凝露草×${amount}。${
    gained ? `（种植熟练度 +${gained.gained}）` : ''
  }`;
  addCaveHistory(cave, state, message);
  addLog(state, 'item', message);
  touch(state);
  return { ok: true, message, amount };
}

/** 闭关修炼：推进时间、消耗灵石，结算修为与心魔。 */
export function startClosedCultivation(state, days, { rng } = {}) {
  const cave = normalizeCave(state.cave);
  if (!cave.owned) return { ok: false, message: '你还没有自己的洞府。' };
  const total = clampInt(days, 1, 30);
  if (total < 1) return { ok: false, message: '闭关至少需要一日。' };
  const player = state.player;
  const cost = total;
  if ((player.stones || 0) < cost) {
    return { ok: false, message: `聚灵阵需 ${cost} 枚灵石维持，你的灵石不够。` };
  }
  player.stones -= cost;

  const multiplier = caveCultivationMultiplier(state);
  const planned = Math.max(1, Math.round(stageNeed(player) * total * 0.035 * multiplier));
  const random = randomSource(state, rng);
  const messages = [`你在${cave.name}闭门 ${total} 日，聚灵阵耗灵石 ${cost} 枚。`];

  const elapsed=advanceTime(state, total);
  messages.push(...elapsed.filter(text=>text.startsWith('天地风云 · ')));
  cave.updatedTurn = Math.max(0, Number(state.turn) || 0);
  state.cave = cave;

  if (state.flags?.dead) {
    messages.push('寿元耗尽，你在闭关中再未醒来。');
    addLog(state, 'danger', `${cave.name}闭关：寿元耗尽。`);
    return { ok: true, days: total, cost, expGain: 0, messages };
  }

  const expEvents = gainExp(state, planned);
  messages.push(...expEvents);

  let bonusExp = 0;
  if (random() < 0.1 + cave.rooms.array * 0.01) {
    bonusExp = Math.max(1, Math.round(planned * 0.25));
    messages.push(...gainExp(state, bonusExp));
    messages.push('闭关中灵台空明，忽有所悟，额外有所精进。');
    addCaveHistory(cave, state, '闭关时偶有顿悟。');
  }

  let heartDemon = 0;
  if (total >= 15 && random() < 0.18 && !player.traits?.includes('no_emotion')) {
    heartDemon = 1;
    player.heartDemon = Math.max(0, Number(player.heartDemon) || 0) + 1;
    messages.push('心魔趁虚而入，气机一阵紊乱（心魔 +1）。');
    addCaveHistory(cave, state, '闭关日久，心魔滋生。');
  }

  let raid = null;
  if (total >= 7) {
    raid = checkCaveRaid(state, { rng: random });
    if (raid) messages.push(...raid.messages);
  }

  addCaveHistory(cave, state, `闭关 ${total} 日，修为有所精进。`);
  addLog(state, 'cultivation', messages[0]);
  touch(state);
  return {
    ok: true,
    days: total,
    cost,
    expGain: planned + bonusExp,
    heartDemon,
    raid,
    messages
  };
}

/** 劫掠时刻信息，用于界面提示。 */
export function caveRaidInfo(state) {
  const cave = normalizeCave(state.cave);
  if (!cave.owned) return null;
  const today = caveDayNumber(state.time);
  const elapsed = Math.max(0, today - cave.lastRaidDay);
  return {
    wait: Math.max(0, CAVE_RAID_INTERVAL - elapsed),
    lastRaidDay: cave.lastRaidDay,
    lastRaidResult: cave.lastRaidResult,
    defense: caveDefenseScore(state),
    breakdown: caveDefenseBreakdown(state)
  };
}

/** 按时间间隔检查一次洞府劫掠；由闭关或打开洞府界面时触发。 */
export function checkCaveRaid(state, { rng, force = false } = {}) {
  const cave = normalizeCave(state.cave);
  if (!cave.owned) return null;
  const today = caveDayNumber(state.time);
  if (!force && today - cave.lastRaidDay < CAVE_RAID_INTERVAL) return null;

  cave.lastRaidDay = today;
  const player = state.player;
  const node = findMapNode(state.map, cave.nodeId);
  const danger = clampInt(node?.danger ?? cave.vein, 0, 5);
  const defense = caveDefenseScore(state);
  const random = randomSource(state, rng);
  const power = 5 + cave.vein * 2 + danger * 2 + Math.floor(random() * 5);
  const success = defense >= power;
  const messages = [];

  if (success) {
    const stones = 10 + cave.vein * 5 + Math.floor(random() * 20);
    player.stones = (Number(player.stones) || 0) + stones;
    addItem(state, 'spirit_herb', 1 + Math.floor(random() * 2));
    player.reputation = (Number(player.reputation) || 0) + 1;
    cave.lastRaidResult = '击退劫掠';
    messages.push(
      `一伙散修摸上${cave.name}，被阵法与守兽击退，你缴获灵石 ${stones}，声望 +1。`
    );
    addLog(state, 'map', messages[0]);
  } else {
    const lost = player.traits?.includes('world_trade')?0:Math.max(1, Math.floor((Number(player.stones) || 0) * 0.2));
    player.stones = Math.max(0, (Number(player.stones) || 0) - lost);
    const herbs = Math.min(2, countItem(state, 'spirit_herb'));
    if (herbs) removeItem(state, 'spirit_herb', herbs);
    cave.field.plantedDay = null;
    const hpLoss = Math.round(maxHp(player, state) * 0.1);
    player.hp = Math.max(1, player.hp - hpLoss);
    cave.lastRaidResult = '遭劫';
    messages.push(
      `散修趁你不在洗劫${cave.name}，损失灵石 ${lost}、凝露草 ${herbs} 株，灵田被毁，气血 -${hpLoss}。`
    );
    addLog(state, 'danger', messages[0]);
  }

  addCaveHistory(cave, state, messages[0]);
  state.cave = cave;
  touch(state);
  return { ok: true, success, defense, power, messages, cave };
}

export function renameCave(state, name) {
  const cave = normalizeCave(state.cave);
  if (!cave.owned) return { ok: false, message: '你还没有自己的洞府。' };
  const next = String(name || '').trim().slice(0, 20);
  if (!next) return { ok: false, message: '洞府名不能为空。' };
  cave.name = next;
  cave.updatedTurn = Math.max(0, Number(state.turn) || 0);
  state.cave = cave;
  const message = `洞府更名为「${next}」。`;
  addCaveHistory(cave, state, message);
  addLog(state, 'system', message);
  touch(state);
  return { ok: true, message };
}
