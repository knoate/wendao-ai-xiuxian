import { questDay, objectiveLabel } from './quest-progress.js';

export const QUEST_KINDS = {
  main: '主线',
  side: '支线',
  sect: '门派',
  bounty: '悬赏',
  event: '奇遇'
};

export const QUEST_STATUS = {
  active: '进行中',
  ready: '待交付',
  abandoned: '已放弃',
  done: '已完成',
  failed: '已失败'
};

export const FACTION_TYPES = {
  sect: '宗门',
  clan: '家族',
  guild: '商会',
  court: '官府',
  demon: '魔道',
  other: '势力'
};

export const TIMELINE_KINDS = {
  world: '世情',
  quest: '任务',
  sect: '门派',
  faction: '势力',
  battle: '斗法',
  breakthrough: '突破',
  event: '事件'
};

export const SECT_RANKS = [
  { min: 0, name: '记名弟子' },
  { min: 50, name: '外门弟子' },
  { min: 150, name: '内门弟子' },
  { min: 400, name: '真传弟子' },
  { min: 900, name: '执事' },
  { min: 1800, name: '长老' }
];

export function rankForContribution(value) {
  const amount = Math.max(0, Math.round(Number(value) || 0));
  let rank = SECT_RANKS[0];
  for (const entry of SECT_RANKS) {
    if (amount >= entry.min) rank = entry;
  }
  return rank.name;
}

export function nextSectRank(value) {
  const amount = Math.max(0, Math.round(Number(value) || 0));
  return SECT_RANKS.find((entry) => entry.min > amount) || null;
}

export function factionStanding(value) {
  const amount = Math.round(Number(value) || 0);
  if (amount >= 200) return { label: '盟友', kind: 'ally' };
  if (amount >= 80) return { label: '敬重', kind: 'good' };
  if (amount >= 20) return { label: '友善', kind: 'good' };
  if (amount >= -19) return { label: '中立', kind: 'neutral' };
  if (amount >= -79) return { label: '冷淡', kind: 'warn' };
  return { label: '敌视', kind: 'bad' };
}

function bounded(value, min, max) {
  const number = Math.round(Number(value));
  if (!Number.isFinite(number)) return null;
  return Math.max(min, Math.min(max, number));
}

export function sanitizeQuest(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 30) : '';
  if (!title) return null;
  const quest = { title };
  for(const key of ['npc','destination']) if(typeof raw[key]==='string' && raw[key].trim()) quest[key]=raw[key].trim().slice(0,40);
  if(Number(raw.days)>0) quest.days=bounded(raw.days,1,3600);
  if (typeof raw.id === 'string' && raw.id.trim()) quest.id = raw.id.trim().slice(0, 40);
  if (typeof raw.desc === 'string' && raw.desc.trim()) quest.desc = raw.desc.trim().slice(0, 180);
  if (QUEST_KINDS[raw.kind]) quest.kind = raw.kind;
  if (typeof raw.faction === 'string' && raw.faction.trim()) {
    quest.faction = raw.faction.trim().slice(0, 24);
  }
  if (QUEST_STATUS[raw.status]) quest.status = raw.status;
  if (typeof raw.note === 'string' && raw.note.trim()) quest.note = raw.note.trim().slice(0, 160);

  if (Array.isArray(raw.objectives)) {
    const objectives = [];
    for (const value of raw.objectives.slice(0, 6)) {
      const text = typeof value === 'string' ? value.trim() : value?.text?.trim?.();
      if (!text) continue;
      const entry = { text: String(text).slice(0, 60), done: Boolean(value?.done) };
      if(['collect','deliver','kill','visit','realm','craft','explore','learn','resolve'].includes(value?.type) && typeof value.target==='string' && value.target.trim()){
        entry.type=value.type;
        entry.target=value.target.trim().slice(0,60);
        entry.count=['collect','deliver','kill','craft'].includes(entry.type)?bounded(value.count,1,999)||1:1;
        entry.progress=0;
        entry.done=false;
      }
      if (!objectives.some((item) => item.text === entry.text)) objectives.push(entry);
    }
    if (objectives.length) quest.objectives = objectives;
  }

  if (raw.rewards && typeof raw.rewards === 'object' && !Array.isArray(raw.rewards)) {
    const rewards = {};
    for (const [key, max] of [
      ['exp', 5000],
      ['stones', 5000],
      ['contribution', 500],
      ['reputation', 300]
    ]) {
      const value = bounded(raw.rewards[key], 0, max);
      if (value !== null && value > 0) rewards[key] = value;
    }
    const gift=raw.rewards.gift;
    if(['artifact','pill','jade'].includes(gift?.kind) && typeof gift.name==='string' && gift.name.trim().length>=2){
      rewards.gift={kind:gift.kind,name:gift.name.trim().slice(0,16),desc:String(gift.desc||'委托谢礼').slice(0,100)};
      if(gift.kind==='jade') rewards.gift.skillName=String(gift.skillName||gift.name.replace(/玉简/g,'')).trim().slice(0,16);
    }
    if (Object.keys(rewards).length) quest.rewards = rewards;
  }
  return quest;
}

export function sanitizeFaction(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 24) : '';
  if (!name) return null;
  const faction = { name };
  if (FACTION_TYPES[raw.type]) faction.type = raw.type;
  const reputation = bounded(raw.reputation, -999, 999);
  if (reputation !== null) faction.reputation = reputation;
  if (typeof raw.note === 'string' && raw.note.trim()) faction.note = raw.note.trim().slice(0, 160);
  return faction;
}

export function sanitizeSect(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const sect = {};
  if (typeof raw.name === 'string' && raw.name.trim()) sect.name = raw.name.trim().slice(0, 24);
  const contribution = bounded(raw.contribution, -500, 500);
  if (contribution !== null && contribution !== 0) sect.contribution = contribution;
  if (typeof raw.rank === 'string' && raw.rank.trim()) sect.rank = raw.rank.trim().slice(0, 16);
  if (typeof raw.note === 'string' && raw.note.trim()) sect.note = raw.note.trim().slice(0, 160);
  return Object.keys(sect).length ? sect : null;
}

export function sanitizeTimelineEvent(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 40) : '';
  if (!title) return null;
  return {
    title,
    text: typeof raw.text === 'string' ? raw.text.trim().slice(0, 200) : '',
    kind: TIMELINE_KINDS[raw.kind] ? raw.kind : 'event'
  };
}

export function questRewardText(rewards) {
  if (!rewards) return '';
  const parts = [];
  if (rewards.gift) parts.push(({artifact:'法宝',pill:'丹药',jade:'功法玉简'})[rewards.gift.kind]+'「'+rewards.gift.name+'」');
  if (rewards.exp) parts.push(`修为 +${rewards.exp}`);
  if (rewards.stones) parts.push(`灵石 +${rewards.stones}`);
  if (rewards.contribution) parts.push(`贡献 +${rewards.contribution}`);
  if (rewards.reputation) parts.push(`声望 +${rewards.reputation}`);
  return parts.join('，');
}

export function questSnapshot(state,focus='') {
  const active=(state.quests||[]).filter(q=>['active','ready'].includes(q.status));
  const turn=Number(state.turn)||0;
  const score=(q,index)=>
    (q.id===state.trackedQuestId?100:0)+
    ([q.title,q.npc,q.destination].some(name=>name&&String(focus).includes(name))?50:0)+
    (q.deadline && state.time && q.deadline-questDay(state)<=3?25:0)+
    (q.status==='ready'?10:0)+(q.kind==='main'?5:0)+
    ((index+turn)%active.length)/active.length;
  const weights=new Map(active.map((q,i)=>[q,score(q,i)]));
  active.sort((a,b)=>weights.get(b)-weights.get(a));
  if (!active.length) return '无';
  return active
    .slice(0, 10)
    .map((quest) => {
      const objective = (quest.objectives || []).find((item) => !item.done);
      const parts=[
        quest.title+(quest.id?'['+quest.id+']':''),
        quest.arc && quest.note,
        quest.status==='ready' && (quest.arc?'待了结':'待交付'),
        quest.npc && '委托人'+quest.npc,
        quest.rewards?.gift && '约定谢礼'+quest.rewards.gift.name,
        quest.destination && '交付地'+quest.destination,
        quest.deadline && state.time && '剩余'+(quest.deadline-questDay(state))+'日',
        quest.faction && '（'+quest.faction+'）'
      ];
      return parts.filter(Boolean).join(' ')+(objective?'：'+objectiveLabel(objective):'');
    })
    .join('；');
}

export function sectSnapshot(state) {
  const sect = state.player?.sect;
  if (!sect?.name) return '无门无派';
  return `${sect.name}（贡献 ${sect.contribution || 0}，${sect.rank || rankForContribution(sect.contribution)}）`;
}

export function factionSnapshot(state) {
  const list = state.factions || [];
  if (!list.length) return '无';
  return list
    .slice(0, 6)
    .map((faction) => `${faction.name}（声望 ${faction.reputation || 0}·${factionStanding(faction.reputation).label}）`)
    .join('；');
}
