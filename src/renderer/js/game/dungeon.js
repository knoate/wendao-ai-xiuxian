import {rescue} from './mythic.js';
import { syncQuests } from './state.js';
import { createRng } from '../util/rng.js';
import { uid } from '../util/id.js';
import { clamp } from '../util/clamp.js';
import { ITEMS, getItemDef, makeEnemy, maxHp, maxSpirit } from './stats.js';
import { addItem, addLog, addTimeline, advanceTime, gainExp } from './state.js';

const NODE_INFO = {
  battle: {
    name: '妖兽巢穴',
    desc: '腥风扑面，巢穴深处有妖兽盘踞。',
    mark: '战'
  },
  elite: {
    name: '强敌拦路',
    desc: '一道强横气息锁定了你，此战避无可避。',
    mark: '强'
  },
  treasure: {
    name: '残破宝箱',
    desc: '半埋在尘土里的宝箱，禁制已经黯淡。',
    mark: '宝'
  },
  herb: {
    name: '石缝灵草',
    desc: '灵气从石缝中溢出，几株灵草长得正盛。',
    mark: '草'
  },
  trap: {
    name: '残留禁制',
    desc: '地面纹路忽明忽暗，像是一道未散尽的禁制。',
    mark: '禁'
  },
  insight: {
    name: '前人壁刻',
    desc: '石壁上有前人留下的吐纳刻痕，笔意未散。',
    mark: '悟'
  },
  rest: {
    name: '地下灵泉',
    desc: '一泓灵泉静静流淌，水汽中带着草木清香。',
    mark: '泉'
  },
  boss: {
    name: '守关者',
    desc: '秘境最深处，一道身影缓缓睁开双眼。',
    mark: '关'
  }
};

const CHOICE_POOL = ['battle', 'treasure', 'herb', 'trap', 'insight', 'rest'];

function shuffle(list, rng) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function makeNode(kind, floor, index) {
  const info = NODE_INFO[kind] || NODE_INFO.battle;
  return {
    id: `node_${floor}_${index}_${kind}`,
    kind,
    name: info.name,
    desc: info.desc,
    mark: info.mark,
    done: false
  };
}

export function createDungeon(state, entry = {}) {
  if (!state) return null;
  if (state.dungeon?.status === 'active') return state.dungeon;
  const danger = clamp(Math.round(Number(entry.danger) || 1), 1, 5);
  const floorCount = 2 + Math.ceil(danger / 2);
  const seed =
    ((Number(state.player?.rngSeed) >>> 0) ^
      ((Number(state.turn) + 1) * 2654435761) ^
      0x9e3779b9) >>>
    0;
  const rng = createRng(seed);
  const floors = [];
  for (let floor = 0; floor < floorCount - 1; floor += 1) {
    const kinds = shuffle(CHOICE_POOL, rng).slice(0, 2);
    floors.push(kinds.map((kind, index) => makeNode(kind, floor, index)));
  }
  floors.push([makeNode('boss', floorCount - 1, 0)]);

  const name = String(entry.name || '无名秘境').trim().slice(0, 30) || '无名秘境';
  state.dungeon = {
    id: uid('dungeon'),
    site:state.map?.nodes?.find(n=>n.id===state.map.currentId)?.name,
    name,
    danger,
    floor: 0,
    status: 'active',
    floors,
    pending: null,
    rewards: { stones: 0, exp: 0, items: [] },
    log: [`你踏入${name}，石门在身后缓缓合拢。`]
  };
  addLog(state, 'map', `你进入秘境「${name}」（危险 ${danger} 阶）。`);
  return state.dungeon;
}

export function currentDungeonFloor(state) {
  const dungeon = state?.dungeon;
  if (!dungeon || dungeon.status !== 'active') return [];
  return dungeon.floors[dungeon.floor] || [];
}

function addDungeonLog(dungeon, text) {
  dungeon.log.push(String(text).slice(0, 160));
  if (dungeon.log.length > 30) dungeon.log.splice(0, dungeon.log.length - 30);
}

function recordReward(dungeon, { stones = 0, exp = 0, items = [] } = {}) {
  dungeon.rewards.stones += Math.max(0, Math.round(stones));
  dungeon.rewards.exp += Math.max(0, Math.round(exp));
  for (const item of items) {
    if (item?.id) dungeon.rewards.items.push(getItemDef(null, item.id)?.name || item.id);
  }
  if (dungeon.rewards.items.length > 20) {
    dungeon.rewards.items = dungeon.rewards.items.slice(-20);
  }
}

function findPendingNode(dungeon) {
  if (!dungeon?.pending) return null;
  for (const floorNodes of dungeon.floors) {
    const node = floorNodes.find((item) => item.id === dungeon.pending);
    if (node) return node;
  }
  return null;
}

function battleTier(kind, danger) {
  const base = Math.min(2, Math.floor(danger / 2));
  if (kind === 'elite') return Math.min(2, base + 1);
  if (kind === 'boss') return 2;
  return base;
}

/**
 * 选择一个节点。战斗节点返回 battle，交给界面进入战斗；其余节点立即结算并推进。
 */
export function resolveDungeonNode(state, nodeId) {
  const dungeon = state?.dungeon;
  if (!dungeon || dungeon.status !== 'active') {
    return { ok: false, message: '秘境已经结束。' };
  }
  if (dungeon.pending) {
    return { ok: false, message: '先解决眼前的战斗。' };
  }
  const node = currentDungeonFloor(state).find((item) => item.id === nodeId);
  if (!node || node.done) return { ok: false, message: '此处已无可查探之物。' };

  const player = state.player;
  const danger = dungeon.danger;

  if (node.kind === 'battle' || node.kind === 'elite' || node.kind === 'boss') {
    const tier = battleTier(node.kind, danger);
    const seed = ((Number(player.rngSeed) >>> 0) + dungeon.floor * 7919 + node.id.length * 131) >>> 0;
    const enemy = makeEnemy(player.realm, tier, seed, {
      name:
        node.kind === 'boss'
          ? `${dungeon.name}守关者`
          : node.kind === 'elite'
            ? '凶悍妖兽头领'
            : undefined,
      desc: node.desc,
      playerStage: player.stage
    });
    enemy.dungeonNode = node.kind;
    enemy.boss = node.kind === 'boss';
    dungeon.pending = node.id;
    addDungeonLog(dungeon, `${node.name}现出身形，你不得不应战。`);
    return { ok: true, battle: enemy, node, message: `${node.name}挡住了去路。` };
  }

  node.done = true;
  dungeon.floor += 1;
  const events = [];

  if (node.kind === 'treasure') {
    const stones = 30 + danger * 20 + dungeon.floor * 10;
    player.stones += stones;
    recordReward(dungeon, { stones });
    events.push(`开启宝箱，得灵石 ${stones}。`);
    const drop = danger >= 3 ? 'beast_core' : 'spirit_herb';
    addItem(state, drop, 1);
    recordReward(dungeon, { items: [{ id: drop }] });
    events.push(`获得${ITEMS[drop]?.name || drop}×1。`);
  } else if (node.kind === 'herb') {
    const qty = 2 + Math.floor(danger / 2);
    addItem(state, 'spirit_herb', qty);
    recordReward(dungeon, { items: [{ id: 'spirit_herb' }] });
    events.push(`采得凝露草×${qty}。`);
    if (danger >= 3) {
      addItem(state, 'qi_pill', 1);
      recordReward(dungeon, { items: [{ id: 'qi_pill' }] });
      events.push('石缝中还藏着一枚聚气丹。');
    }
  } else if (node.kind === 'insight') {
    const exp = 60 + danger * 40 + dungeon.floor * 20;
    gainExp(state, exp);
    recordReward(dungeon, { exp });
    player.heartDemon = Math.max(0, (player.heartDemon || 0) - 1);
    events.push(`参悟壁刻，修为 +${exp}，心魔稍减。`);
  } else if (node.kind === 'rest') {
    const hp = Math.round(maxHp(player, state) * 0.3);
    const spirit = Math.round(maxSpirit(player, state) * 0.3);
    player.hp = Math.min(maxHp(player, state), player.hp + hp);
    player.spirit = Math.min(maxSpirit(player, state), player.spirit + spirit);
    events.push(`掬饮灵泉，气血 +${hp}，灵力 +${spirit}。`);
  } else if (node.kind === 'trap') {
    const damage = Math.max(1, Math.round(maxHp(player, state) * 0.12) + danger * 2);
    player.hp = Math.max(1, player.hp - damage);
    events.push(`禁制骤然发动，气血 -${damage}。`);
  }

  events.push(...advanceTime(state, 1));
  for (const text of events) addDungeonLog(dungeon, text);
  if (state.flags?.dead) {
    dungeon.status = 'failed';
  } else if (dungeon.floor >= dungeon.floors.length) {
    finishDungeon(state, true);
  }
  return { ok: true, node, events, completed: dungeon.status !== 'active', dungeon };
}

export function resolveDungeonBattle(state, won) {
  const dungeon = state?.dungeon;
  if (!dungeon || dungeon.status !== 'active') {
    return { ok: false, message: '秘境已经结束。' };
  }
  const node = findPendingNode(dungeon);
  if (!node) return { ok: false, message: '没有待处理的战斗。' };
  dungeon.pending = null;

  if (!won) {
    addDungeonLog(dungeon, `你败退而出，${dungeon.name}的探索就此中断。`);
    if (node.kind === 'boss') {
      dungeon.status = 'failed';
      const gift=rescue(state);
      if(gift){
        state.player.hp=maxHp(state.player,state);
        state.player.spirit=maxSpirit(state.player,state);
        const message=gift+'在生死关头护住了你，得以从秘境全身而退。';
        addLog(state,'battle',message);
        return {ok:true,defeated:true,dead:false,message,dungeon};
      }
      state.flags.dead = true;
      state.flags.deathType = 'battle';
      state.player.hp = 0;
      addLog(state, 'danger', `你在${dungeon.name}深处力竭身亡。`);
      addTimeline(state, {
        kind: 'battle',
        title: `陨落于${dungeon.name}`,
        text: '守关者一击落下，你的仙途止步于此。'
      });
      return { ok: true, defeated: true, dead: true, message: '你倒在守关者手下。', dungeon };
    }
    dungeon.status = 'failed';
    addTimeline(state, {
      kind: 'battle',
      title: `败走${dungeon.name}`,
      text: '你侥幸保住性命，退出了秘境。'
    });
    return { ok: true, defeated: true, dead: false, message: '你败退出了秘境。', dungeon };
  }

  node.done = true;
  dungeon.floor += 1;
  const bonus = node.kind === 'boss'
    ? { stones: 80 + dungeon.danger * 40, exp: 160 + dungeon.danger * 80 }
    : { stones: 15 + dungeon.danger * 8, exp: 30 + dungeon.danger * 15 };
  state.player.stones += bonus.stones;
  gainExp(state, bonus.exp);
  recordReward(dungeon, bonus);
  addDungeonLog(
    dungeon,
    `击退${node.name}，得灵石 ${bonus.stones}、修为 ${bonus.exp}。`
  );
  for (const text of advanceTime(state, 1)) addDungeonLog(dungeon, text);
  if (state.flags?.dead) {
    dungeon.status = 'failed';
    return { ok: true, defeated: true, dead: true, message: '你在秘境中耗尽了寿元。', dungeon };
  }

  if (node.kind === 'boss' || dungeon.floor >= dungeon.floors.length) {
    finishDungeon(state, true);
    return { ok: true, cleared: true, node, dungeon, message: `你踏破了${dungeon.name}。` };
  }
  return { ok: true, advanced: true, node, dungeon, message: `你继续向${dungeon.name}深处走去。` };
}

export function finishDungeon(state, success) {
  const dungeon = state?.dungeon;
  if (!dungeon) return null;
  if (dungeon.status === 'active') {
    dungeon.status = success ? 'cleared' : 'failed';
  }
  if (!success) return dungeon;

  const stones = 80 + dungeon.danger * 50;
  const exp = 150 + dungeon.danger * 100;
  state.player.stones += stones;
  gainExp(state, exp);
  recordReward(dungeon, { stones, exp });

  const drop = dungeon.danger >= 4 ? 'jade_slip' : dungeon.danger >= 2 ? 'beast_core' : 'talisman';
  addItem(state, drop, 1);
  recordReward(dungeon, { items: [{ id: drop }] });
  addDungeonLog(dungeon, `秘境核心灵光散尽，你额外得灵石 ${stones}、修为 ${exp}。`);

  state.flags.dungeonClears = (Number(state.flags.dungeonClears) || 0) + 1;
  state.flags.lastDungeonSite=dungeon.site;
  syncQuests(state);
  addLog(state, 'battle', `通关秘境「${dungeon.name}」，得灵石 ${stones}、修为 ${exp}。`);
  addTimeline(state, {
    kind: 'battle',
    title: `踏破${dungeon.name}`,
    text: `通关秘境，得灵石 ${stones}、修为 ${exp}，并带回${ITEMS[drop]?.name || drop}×1。`
  });
  return dungeon;
}

export function exitDungeon(state) {
  if (!state) return;
  state.dungeon = null;
}

export function dungeonRewardText(dungeon) {
  if (!dungeon?.rewards) return '';
  const parts = [];
  if (dungeon.rewards.stones) parts.push(`灵石 ${dungeon.rewards.stones}`);
  if (dungeon.rewards.exp) parts.push(`修为 ${dungeon.rewards.exp}`);
  if (dungeon.rewards.items?.length) parts.push(dungeon.rewards.items.join('、'));
  return parts.join(' · ');
}
