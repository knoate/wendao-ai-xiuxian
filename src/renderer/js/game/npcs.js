import { createRng } from '../util/rng.js';
import {
  SKILL_ELEMENTS,
  SKILL_PRESETS,
  SKILL_PROJECTILES
} from './skills.js';

export const NPC_RELATIONS = ['陌生', '友善', '亲近', '敬重', '爱慕', '敌视', '仇敌', '畏惧'];

export const NPC_SKILL_TYPES = ['attack', 'poison', 'stun', 'heal'];

export const NPC_SKILL_TYPE_LABELS = {
  attack: '攻伐',
  poison: '用毒',
  stun: '控魂',
  heal: '疗伤'
};

const NPC_SKILL_ELEMENT = {
  attack: 'metal',
  poison: 'wood',
  stun: 'thunder',
  heal: 'wood'
};

const NPC_SKILL_POOL = {
  attack: ['青锋剑诀', '流云掌', '破山拳', '寒星指', '烈火刀法'],
  poison: ['迷魂香', '腐骨散', '青蛇毒', '蚀灵雾'],
  stun: ['摄魂铃', '定身符', '惊神啸', '乱魂咒'],
  heal: ['回春术', '养元诀', '续命丹法', '青木回春']
};

export const NPC_FIELDS = [
  'gender',
  'age',
  'realm',
  'identity',
  'faction',
  'location',
  'personality',
  'appearance',
  'relationship',
  'lastInteraction',
  'note',
  'skills'
];

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  const safe = Number.isFinite(number) ? number : fallback;
  return Math.max(min, Math.min(max, Math.round(safe)));
}

/** 规整 AI 或旧存档给出的人物技能。 */
export function normalizeNpcSkills(raw) {
  if (!Array.isArray(raw)) return [];
  const skills = [];
  for (const value of raw.slice(0, 4)) {
    const name = typeof value?.name === 'string' ? value.name.trim().slice(0, 20) : '';
    if (!name) continue;
    const type = NPC_SKILL_TYPES.includes(value.type) ? value.type : 'attack';
    const skill = {
      name,
      type,
      chance: clampNumber(value.chance, 5, 95, 30),
      power: clampNumber(value.power, 5, 200, 30),
      value: clampNumber(value.value, 1, 100, 8),
      turns: clampNumber(value.turns, 1, 5, type === 'poison' ? 3 : 1)
    };
    if (typeof value.desc === 'string' && value.desc.trim()) {
      skill.desc = value.desc.trim().slice(0, 60);
    }
    if (SKILL_ELEMENTS.includes(value.element)) skill.element = value.element;
    if (value.effect && typeof value.effect === 'object') {
      const effect = {};
      if (SKILL_PRESETS.includes(value.effect.preset)) effect.preset = value.effect.preset;
      if (SKILL_PROJECTILES.includes(value.effect.projectile)) {
        effect.projectile = value.effect.projectile;
      }
      if (/^#[0-9a-f]{6}$/i.test(value.effect.color || '')) effect.color = value.effect.color;
      if (Object.keys(effect).length) skill.effect = effect;
    }
    if (!skills.some((item) => item.name === skill.name)) skills.push(skill);
  }
  return skills;
}

function hashText(text) {
  let hash = 2166136261;
  for (const char of String(text || '')) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function realmRank(text) {
  const names = ['炼气', '筑基', '结丹', '元婴', '化神', '炼虚', '合体', '大乘', '渡劫'];
  const index = names.findIndex((name) => String(text || '').includes(name));
  return Math.max(0, index);
}

function isCultivator(npc) {
  const text = `${npc?.realm || ''}${npc?.identity || ''}${npc?.note || ''}`;
  return /炼气|筑基|结丹|元婴|化神|炼虚|合体|大乘|渡劫|修士|弟子|长老|真人|散修|掌门|宗主|道友/.test(
    text
  );
}

/** 为未提供技能且有修行背景的人物生成稳定的默认技能。 */
export function autoNpcSkills(npc) {
  if (!npc?.name || !isCultivator(npc)) return [];
  const rng = createRng(hashText(`${npc.name}|${npc.realm || ''}|${npc.identity || ''}`));
  const rank = realmRank(npc.realm);
  const count = rank >= 3 ? 3 : rank >= 1 ? 2 : 1;
  const types = [...NPC_SKILL_TYPES];
  const skills = [];
  for (let index = 0; index < count; index += 1) {
    const type = types.splice(rng.int(0, types.length - 1), 1)[0];
    const pool = NPC_SKILL_POOL[type];
    skills.push({
      name: pool[rng.int(0, pool.length - 1)],
      type,
      element: NPC_SKILL_ELEMENT[type],
      chance: Math.min(60, 24 + rank * 4),
      power: 14 + rank * 12 + rng.int(0, 8),
      value: 4 + rank * 3,
      turns: type === 'stun' ? 1 : 3,
      desc: `${NPC_SKILL_TYPE_LABELS[type]}手段`
    });
  }
  return skills;
}


const RELATION_AFFINITY = {
  陌生: 0,
  友善: 15,
  亲近: 35,
  敬重: 25,
  爱慕: 60,
  敌视: -35,
  仇敌: -70,
  畏惧: -20
};

export function npcRelationKind(relation) {
  if (['友善', '亲近', '敬重', '爱慕'].includes(relation)) return 'good';
  if (['敌视', '仇敌', '畏惧'].includes(relation)) return 'bad';
  return 'neutral';
}

export function normalizeAffinity(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.max(-100, Math.min(100, Math.round(number)));
}

export function affinityForRelation(relation) {
  return RELATION_AFFINITY[relation] ?? 0;
}

export function npcAffinity(npc) {
  if (Number.isFinite(Number(npc?.affinity))) return normalizeAffinity(npc.affinity);
  return affinityForRelation(npc?.relationship);
}

export function relationForAffinity(affinity, current = '陌生') {
  const value = normalizeAffinity(affinity);
  if (value <= -60) return '仇敌';
  if (value <= -20) return '敌视';
  if (value < 10) return '陌生';
  if (value < 40) return current === '爱慕' ? '爱慕' : '友善';
  if (value < 70) return current === '爱慕' ? '爱慕' : '亲近';
  return current === '爱慕' ? '爱慕' : '敬重';
}

export function affinityLabel(affinity) {
  const value = normalizeAffinity(affinity);
  if (value >= 70) return '生死之交';
  if (value >= 40) return '知己';
  if (value >= 10) return '投缘';
  if (value > -20) return '萍水';
  if (value > -60) return '不睦';
  return '仇怨';
}
