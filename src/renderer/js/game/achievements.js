import {expand,collection,milestones} from './marks.js';
import { REALMS, realmTitle } from './stats.js';

function completedQuests(state) {
  return (state.quests || []).filter((quest) => quest.status === 'done').length;
}

function visitedPlaces(state) {
  return new Set((Array.isArray(state?.visited) ? state.visited : []).filter(Boolean)).size;
}

/**
 * 道途成就：只依赖存档状态，便于测试与在任意时机重算。
 */
export const ACHIEVEMENTS = [
  {
    id: 'realm_zhuji',
    name: '筑基有成',
    desc: '踏入筑基期，正式跨过凡俗门槛。',
    points: 2,
    check: (state) => Number(state.player?.realm) >= 1
  },
  {
    id: 'realm_jindan',
    name: '结丹在望',
    desc: '凝成金丹，寿元与神通皆非昔日可比。',
    points: 4,
    check: (state) => Number(state.player?.realm) >= 2
  },
  {
    id: 'realm_yuanying',
    name: '元婴出窍',
    desc: '元婴离体，可称一方修士。',
    points: 6,
    check: (state) => Number(state.player?.realm) >= 3
  },
  {
    id: 'realm_huashen',
    name: '化神之境',
    desc: '神识化虚，举手投足皆有天地之力。',
    points: 10,
    check: (state) => Number(state.player?.realm) >= 4
  },
  {
    id: 'ascend',
    name: '白日飞升',
    desc: '渡劫功成，踏破天门。',
    points: 20,
    check: (state) => Boolean(state.flags?.ascended)
  },
  {
    id: 'battle_1',
    name: '初试锋芒',
    desc: '第一次在斗法中取胜。',
    points: 1,
    check: (state) => Number(state.flags?.battlesWon) >= 1
  },
  {
    id: 'battle_10',
    name: '身经百战',
    desc: '累计赢下十场斗法。',
    points: 5,
    check: (state) => Number(state.flags?.battlesWon) >= 10
  },
  {
    id: 'quest_5',
    name: '言出必践',
    desc: '完成五个任务。',
    points: 3,
    check: (state) => completedQuests(state) >= 5
  },
  {
    id: 'quest_15',
    name: '名动一方',
    desc: '完成十五个任务，声名渐起。',
    points: 6,
    check: (state) => completedQuests(state) >= 15
  },
  {
    id: 'stones_1000',
    name: '囊中丰盈',
    desc: '身家超过一千灵石。',
    points: 2,
    check: (state) => Number(state.player?.stones) >= 1000
  },
  {
    id: 'stones_5000',
    name: '富甲一方',
    desc: '身家超过五千灵石。',
    points: 5,
    check: (state) => Number(state.player?.stones) >= 5000
  },
  {
    id: 'companion',
    name: '同道中人',
    desc: '有修士愿与你结伴同行。',
    points: 2,
    check: (state) => (state.npcs || []).some((npc) => npc.companion)
  },
  {
    id: 'npc_8',
    name: '交游广阔',
    desc: '结识八位有名有姓的人物。',
    points: 3,
    check: (state) => (state.npcs || []).length >= 8
  },
  {
    id: 'explore_6',
    name: '踏遍山川',
    desc: '亲身到过六处地方。',
    points: 2,
    check: (state) => visitedPlaces(state) >= 6
  },
  {
    id: 'dungeon_1',
    name: '秘境初探',
    desc: '首次活着走出秘境。',
    points: 3,
    check: (state) => Number(state.flags?.dungeonClears) >= 1
  },
  {
    id: 'dungeon_5',
    name: '秘境常客',
    desc: '五次从秘境中生还。',
    points: 6,
    check: (state) => Number(state.flags?.dungeonClears) >= 5
  },
  {
    id: 'sect_true',
    name: '真传弟子',
    desc: '在宗门中获得真传之位。',
    points: 5,
    check: (state) => Number(state.player?.sect?.contribution) >= 400
  },
  {
    id: 'century',
    name: '百回春秋',
    desc: '历经一百回合而道心不改。',
    points: 3,
    check: (state) => Number(state.turn) >= 100
  }
];

expand(ACHIEVEMENTS);
export const ACHIEVEMENT_MAP = Object.fromEntries(ACHIEVEMENTS.map((item) => [item.id, item]));

/**
 * 轮回传承：开局时可消耗传承点换取一项遗泽。
 */
export const LEGACY_BOONS = [
  {
    id: 'stones',
    name: '灵石余荫',
    cost: 5,
    desc: '开局灵石 +300。',
    stones: 300
  },
  {
    id: 'body',
    name: '道体余韵',
    cost: 8,
    desc: '气血 +30、法力 +20，诸项属性略增，气运 +1。',
    luck: 1,
    combat: { hp: 30, mp: 20, atk: 2, def: 2, spd: 2, mAtk: 2, mDef: 2, sense: 1 }
  },
  {
    id: 'pills',
    name: '丹药遗泽',
    cost: 10,
    desc: '开局获得聚气丹×2、疗伤丹×2、破境丹×1。',
    items: [
      { id: 'qi_pill', qty: 2 },
      { id: 'heal_pill', qty: 2 },
      { id: 'break_pill', qty: 1 }
    ]
  },
  {
    id: 'art',
    name: '残篇传承',
    cost: 12,
    desc: '开局习得青木剑诀。',
    skills: ['青木剑诀']
  }
];

export function evaluateAchievements(state) {
  if (!state || typeof state !== 'object') return [];
  if (!Array.isArray(state.achievements)) state.achievements = [];
  const unlocked = new Set(state.achievements.map((item) => item?.id).filter(Boolean));
  const past=collection(state);
  const newly = [];
  for (const item of ACHIEVEMENTS) {
    if (unlocked.has(item.id) || past.has(item.id)) continue;
    let passed = false;
    try {
      passed = Boolean(item.check(state));
    } catch {
      passed = false;
    }
    if (!passed) continue;
    if(state.daoQuiet) (state.daoSkipped??=[]).push(item.id);
    const record = {
      id: item.id,
      name: item.name,
      desc: item.desc,
      points: state.daoQuiet ? 0 : item.points,
      turn: Math.max(0, Number(state.turn) || 0),
      at: new Date().toISOString()
    };
    state.achievements.push(record);
    unlocked.add(item.id);
    newly.push(record);
  }
  const size=collection(state).size;
  if(state.daoQuiet){
    for(const [n] of milestones){
      if(past.size<n && size>=n) (state.daoSkipped??=[]).push('m'+n);
    }
  }
  if(size>=80 && !state.daoSkipped?.includes('m80')) state.player.daoFate=true;
  return newly;
}

export function achievementPoints(state) {
  return (state.achievements || []).reduce((total, item) => total + (Number(item?.points) || 0), 0);
}

export function endingOf(state) {
  if (!state) return null;
  if (state.flags?.ascended) {
    return {
      type: 'ascended',
      title: '渡劫飞升',
      text: '最后一道劫雷散尽，天门洞开。你踏空而上，回首人间，云雾漫漫。'
    };
  }
  if (state.flags?.dead) {
    const battle = state.flags?.deathType === 'battle';
    return {
      type: battle ? 'battle' : 'lifespan',
      title: battle ? '道消身陨' : '寿元耗尽',
      text: battle
        ? '灵气溃散，眼前的光一点点暗下去。这一世仙途，止步于此。'
        : '寿元已尽，你的意识沉入无边黑暗……'
    };
  }
  return null;
}

export function runSummary(state) {
  const player = state?.player || {};
  return {
    name: state?.name || '无名散修',
    realm: realmTitle({ realm: Number(player.realm) || 0, stage: Number(player.stage) || 0 }),
    realmIndex: Number(player.realm) || 0,
    maxRealm: REALMS.length - 1,
    age: Number(player.age) || 0,
    lifespan: Number(player.lifespan) || 0,
    turn: Number(state?.turn) || 0,
    stones: Number(player.stones) || 0,
    reputation: Number(player.reputation) || 0,
    achievements: (state?.achievements || []).length,
    questsDone: completedQuests(state || {}),
    battlesWon: Number(state?.flags?.battlesWon) || 0,
    dungeonClears: Number(state?.flags?.dungeonClears) || 0,
    companions: (state?.npcs || []).filter((npc) => npc.companion).length,
    npcs: (state?.npcs || []).length
  };
}

/**
 * 一世结束时可带走的传承点：境界越高、成就越多，收获越多。
 */
export function legacyAward(state) {
  const realm = Math.max(0, Number(state?.player?.realm) || 0);
  const base = 1 + realm * 2 + (state?.flags?.ascended ? 10 : 0);
  const points = achievementPoints(state);
  return { points: base + points, base, achievementPoints: points };
}
