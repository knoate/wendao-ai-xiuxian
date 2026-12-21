export const QUEST_KINDS = {
  main: '主线',
  side: '支线',
  sect: '门派',
  bounty: '悬赏',
  event: '奇遇'
};

export const QUEST_STATUS = {
  active: '进行中',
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
  if (rewards.exp) parts.push(`修为 +${rewards.exp}`);
  if (rewards.stones) parts.push(`灵石 +${rewards.stones}`);
  if (rewards.contribution) parts.push(`贡献 +${rewards.contribution}`);
  if (rewards.reputation) parts.push(`声望 +${rewards.reputation}`);
  return parts.join('，');
}

export function questSnapshot(state) {
  const active = (state.quests || []).filter((quest) => quest.status === 'active');
  if (!active.length) return '无';
  return active
    .slice(0, 5)
    .map((quest) => {
      const objective = (quest.objectives || []).find((item) => !item.done);
      return `${quest.title}${quest.faction ? `（${quest.faction}）` : ''}${
        objective ? `：${objective.text}` : ''
      }`;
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
