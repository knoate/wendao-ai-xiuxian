import {studyBan} from './legend.js';
import {SKILLS} from './stats.js';
import { createRng } from '../util/rng.js';
import { SECT_RANKS, rankForContribution } from './quests.js';
import { addItem, addLog, addSkill, addTimeline, upsertQuest } from './state.js';

/**
 * 宗门藏经阁 / 丹房兑换。rank 为所需位阶下标。
 */
export const SECT_EXCHANGE = [
  {
    id: 'heal_pill',
    name: '疗伤丹',
    desc: '疗伤丹×1，气血恢复 30 点。',
    kind: 'item',
    itemId: 'heal_pill',
    qty: 1,
    cost: 15,
    rank: 0
  },
  {
    id: 'qi_pill',
    name: '聚气丹',
    desc: '聚气丹×1，灵力恢复 30 点。',
    kind: 'item',
    itemId: 'qi_pill',
    qty: 1,
    cost: 20,
    rank: 0
  },
  {
    id: 'spirit_herb',
    name: '凝露草',
    desc: '凝露草×3，可作炼丹材料。',
    kind: 'item',
    itemId: 'spirit_herb',
    qty: 3,
    cost: 25,
    rank: 0
  },
  {
    id: 'talisman',
    name: '护身符',
    desc: '护身符×1，斗法中可挡一次致命伤。',
    kind: 'item',
    itemId: 'talisman',
    qty: 1,
    cost: 30,
    rank: 1
  },
  {
    id: 'cloth_robe',
    name: '青布道袍',
    desc: '护体法衣，可用于装备。',
    kind: 'item',
    itemId: 'cloth_robe',
    qty: 1,
    cost: 45,
    rank: 1
  },
  {
    id: 'beast_core',
    name: '妖丹',
    desc: '妖丹×2，炼器与炼丹皆可用。',
    kind: 'item',
    itemId: 'beast_core',
    qty: 2,
    cost: 50,
    rank: 1
  },
  {
    id: 'iron_sword',
    name: '青铁剑',
    desc: '青铁剑×1，可用于装备。',
    kind: 'item',
    itemId: 'iron_sword',
    qty: 1,
    cost: 80,
    rank: 1
  },
  {
    id: 'break_pill',
    name: '破境丹',
    desc: '破境丹×1，突破时服用可提升成功率。',
    kind: 'item',
    itemId: 'break_pill',
    qty: 1,
    cost: 90,
    rank: 2
  },
  {
    id: 'art_yufeng',
    name: '御风步',
    desc: '习得身法功法「御风步」。',
    kind: 'skill',
    skill: '御风步',
    cost: 110,
    rank: 2
  },
  {
    id: 'art_qingmu',
    name: '青木剑诀',
    desc: '习得剑道功法「青木剑诀」。',
    kind: 'skill',
    skill: '青木剑诀',
    cost: 160,
    rank: 3
  },
  {
    id: 'spirit_vein_seal',
    name: '灵脉残印',
    desc: '灵脉残印×1，一件来历不凡的信物。',
    kind: 'item',
    itemId: 'spirit_vein_seal',
    qty: 1,
    cost: 260,
    rank: 4
  }
];

/**
 * 宗门任务模板，按位阶逐步解锁。
 */
const SECT_MISSIONS = [
  {
    id: 'patrol',
    title: '巡山除妖',
    desc: '清剿山门附近的低阶妖兽，护持同门采药。',
    rank: 0,
    contribution: 30,
    stones: 40,
    exp: 150
  },
  {
    id: 'herb',
    title: '采集灵草',
    desc: '为丹房采集三十株凝露草，交予执事。',
    rank: 0,
    contribution: 25,
    stones: 20,
    exp: 120
  },
  {
    id: 'errand',
    title: '山门杂役',
    desc: '替外门执事送信跑腿，顺带探听些山门消息。',
    rank: 0,
    contribution: 18,
    stones: 15,
    exp: 80
  },
  {
    id: 'escort',
    title: '护送商队',
    desc: '护送商会车队穿过乱石岗，防备流寇与妖兽。',
    rank: 1,
    contribution: 60,
    stones: 120,
    exp: 350
  },
  {
    id: 'spy',
    title: '查探魔修',
    desc: '查明魔道修士在山外的落脚之处，不可打草惊蛇。',
    rank: 1,
    contribution: 70,
    stones: 90,
    exp: 400
  },
  {
    id: 'subdue',
    title: '镇压械斗',
    desc: '协助执法堂平息外门弟子之间的争斗。',
    rank: 2,
    contribution: 120,
    stones: 200,
    exp: 800
  },
  {
    id: 'guard',
    title: '坐镇灵矿',
    desc: '在灵矿脉眼守御一旬，提防散修窥伺。',
    rank: 2,
    contribution: 140,
    stones: 240,
    exp: 900
  },
  {
    id: 'secret',
    title: '秘境探查',
    desc: '深入宗门禁地，取回一枚灵脉残印。',
    rank: 3,
    contribution: 220,
    stones: 400,
    exp: 1600
  },
  {
    id: 'elder',
    title: '讲道护法',
    desc: '为长老讲道护法，弹压旁听弟子的骚动。',
    rank: 4,
    contribution: 320,
    stones: 600,
    exp: 2400
  }
];

export function sectRankIndex(state) {
  const sect = state?.player?.sect;
  if (!sect?.name) return -1;
  const byName = SECT_RANKS.findIndex((entry) => entry.name === sect.rank);
  if (byName >= 0) return byName;
  const rank = rankForContribution(sect.contribution);
  return SECT_RANKS.findIndex((entry) => entry.name === rank);
}

export function exchangeSectItem(state, entryId) {
  const sect = state?.player?.sect;
  const entry = SECT_EXCHANGE.find((item) => item.id === entryId);
  if (!entry) return { ok: false, message: '藏经阁中没有此物。' };
  if (!sect?.name) return { ok: false, message: '无门无派，无法兑换宗门之物。' };
  if (entry.kind === 'skill' && state.player.skills.includes(entry.skill)) {
    return { ok: false, message: `你已习得「${entry.skill}」。` };
  }
  const rankIndex = sectRankIndex(state);
  if (rankIndex < entry.rank) {
    return { ok: false, message: `需晋升${SECT_RANKS[entry.rank]?.name || '更高位阶'}方可兑换。` };
  }
  const cost = Math.max(0, Math.round(Number(entry.cost) || 0));
  if ((Number(sect.contribution) || 0) < cost) {
    return { ok: false, message: `贡献不足，还需 ${cost - (Number(sect.contribution) || 0)} 点。` };
  }
  const ban=entry.kind==='skill' && studyBan(state.player,entry.skill,SKILLS[entry.skill]);
  if(ban) return {ok:false,message:ban};
  sect.contribution -= cost;
  if (entry.kind === 'skill') {
    addSkill(state, entry.skill);
  } else {
    addItem(state, entry.itemId, entry.qty || 1);
  }
  addLog(
    state,
    'quest',
    `以 ${cost} 点门派贡献兑换了${entry.name}。`
  );
  addTimeline(state, {
    kind: 'sect',
    title: `兑换${entry.name}`,
    text: `${sect.name}藏经阁，耗费贡献 ${cost}。`
  });
  return { ok: true, message: `已兑换${entry.name}，消耗贡献 ${cost}。`, entry };
}

function missionPool(rankIndex) {
  return SECT_MISSIONS.filter((mission) => mission.rank <= rankIndex);
}

/**
 * 每十五回合刷新一次宗门任务板。没有宗门时不生成。
 */
export function ensureSectBoard(state) {
  if (!state) return null;
  if (!state.player?.sect?.name) {
    state.sectBoard = { turn: -999, missions: [] };
    return state.sectBoard;
  }
  if (!state.sectBoard || typeof state.sectBoard !== 'object') {
    state.sectBoard = { turn: -999, missions: [] };
  }
  const stale =
    state.sectBoard.turn < 0 || Number(state.turn) - Number(state.sectBoard.turn) >= 15;
  if (!stale) return state.sectBoard;

  const rankIndex = Math.max(0, sectRankIndex(state));
  const pool = missionPool(rankIndex);
  const rng = createRng(
    ((Number(state.player.rngSeed) >>> 0) ^ (Number(state.turn) + 1) * 2654435761) >>> 0
  );
  const shuffled = pool.map((mission) => ({ ...mission }));
  for (let i = shuffled.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng.next() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  const picked = shuffled.slice(0, Math.min(3, shuffled.length));
  state.sectBoard = {
    turn: Math.max(0, Number(state.turn) || 0),
    missions: picked.map((mission) => ({
      ...mission,
      boardId: `sect_${state.turn}_${mission.id}`
    }))
  };
  return state.sectBoard;
}

export function acceptSectMission(state, boardId) {
  const sect = state?.player?.sect;
  if (!sect?.name) return { ok: false, message: '无门无派，无法接取宗门任务。' };
  const board = state.sectBoard || { missions: [] };
  const mission = (board.missions || []).find((item) => item.boardId === boardId);
  if (!mission) return { ok: false, message: '该任务已被接取或已刷新。' };

  const result = upsertQuest(state, {
    id: mission.boardId,
    title: mission.title,
    desc: mission.desc,
    kind: 'sect',
    faction: sect.name,
    status: 'active',
    objectives: mission.id==='herb' ? [{text:'向执事交付凝露草',type:'deliver',target:'凝露草',count:30}]
      : mission.id==='patrol' ? [{text:'击败一只妖兽',type:'kill',target:'妖兽',count:1}]
      : mission.id==='secret' ? [{text:'交付灵脉残印',type:'deliver',target:'灵脉残印',count:1}]
      : [{ text: mission.desc }],
    destination:['herb','secret'].includes(mission.id) && state.map?.nodes?.some(n=>n.name===sect.name)?sect.name:'',
    rewards: {
      contribution: mission.contribution,
      stones: mission.stones,
      exp: mission.exp,
      reputation: 2
    }
  });
  if (!result?.created) return { ok: false, message: '此任务已接取或任务簿已满。' };
  board.missions = (board.missions || []).filter((item) => item.boardId !== boardId);
  return { ok: true, message: `已接取宗门任务「${mission.title}」。`, quest: result.quest };
}
