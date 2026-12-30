import { readScene } from './local-scene.js';
import {parseProfiles} from './faction-book.js';
import { readWorldNews } from './world-news.js';
import { readEpisode } from './npc-episode.js';
import { storyItem } from './story-items.js';
import { ITEMS, createItemDef, equipmentQuality } from './stats.js';
import {
  sanitizeQuest,
  sanitizeFaction,
  sanitizeSect,
  sanitizeTimelineEvent
} from './quests.js';
import {
  NPC_RELATIONS,
  normalizeNpcLife,
  normalizeNpcSkills,
  normalizeNpcTraits
} from './npcs.js';
import { BEAST_KINDS, BEAST_STATUS, normalizeBeastAbilities } from './beasts.js';
import { MEMORY_KINDS, witnessList } from './memory.js';
import { MAP_TYPES, MAP_STATUS, PLACE_TYPES } from './map.js';
import { studySpec, storySkill } from './story-study.js';
import { ART_IDS } from './proficiency.js';
import { sanitizeCodexEntry } from './codex.js';
import { clampInt } from '../util/clamp.js';

const NUMERIC_LIMITS = {
  hp: 600,
  spirit: 600,
  exp: 90000,
  stones: 30000,
  age: 10,
  reputation: 300,
  timeAdvance: 120,
  timeHours: 24
};

const KNOWN_KEYS = new Set([
  ...Object.keys(NUMERIC_LIMITS),
  'proficiency',
  'itemDefs',
  'addItems',
  'removeItems',
  'skills',
  'skillDefs',
  'study',
  'codexAdd',
  'flags',
  'npcs',
  'localScene', 'worldNews', 'npcEpisode',
  'memoryAdd',
  'memoryResolve',
  'karma',
  'summary',
  'mapAdd',
  'mapUpdate',
  'mapDiscover',
  'mapMove',
  'travelMode',
  'placeAdd',
  'encounter',
  'quests',
  'sect',
  'factions',
  'factionProfiles',
  'timelineAdd'
]);

// 兼容梦鲸思客等 SillyTavern 预设自带的 XML 包装；这些内容不属于正文
const STORY_BLOCK_PATTERNS = [
  /<dream_scene\b[^>]*>[\s\S]*?<\/dream_scene>/gi,
  /<dream_after_format\b[^>]*>[\s\S]*?<\/dream_after_format>/gi,
  /<dream_parallel_event\b[^>]*>[\s\S]*?<\/dream_parallel_event>/gi,
  /<dream_rpg\b[^>]*>[\s\S]*?<\/dream_rpg>/gi,
  /<analysis\b[^>]*>[\s\S]*?<\/analysis>/gi,
  /<thought_of_chain\b[^>]*>[\s\S]*?<\/thought_of_chain>/gi,
  /<thinking_step\b[^>]*>[\s\S]*?<\/thinking_step>/gi,
  /<simple_thinking\b[^>]*>[\s\S]*?<\/simple_thinking>/gi,
  /<dream_think\b[^>]*>[\s\S]*?<\/dream_think>/gi,
  /<dream_dx_setting\b[^>]*>[\s\S]*?<\/dream_dx_setting>/gi,
  /<dream_setting\b[^>]*>[\s\S]*?<\/dream_setting>/gi,
  /<dream_history\b[^>]*>[\s\S]*?<\/dream_history>/gi,
  /<dreamer_input\b[^>]*>[\s\S]*?<\/dreamer_input>/gi,
  /<state>[\s\S]*?<\/state>/gi
];

const STORY_TAG_PATTERN =
  /<\/?(?:dream_plot|dream_body|dream_after_format|dream_scene|dream_parallel_event|dream_rpg|dream_think|dream_done|dream_dx_setting|dream_setting|dream_history|dreamer_input|analysis|thought_of_chain|thinking_step|simple_thinking|rpg_check|opt)\b[^>]*>/gi;

export function cleanStoryNarrative(text) {
  let output = String(text ?? '');
  for (const pattern of STORY_BLOCK_PATTERNS) output = output.replace(pattern, '');
  output = output.replace(/<br\s*\/?>/gi, '\n');
  output = output.replace(STORY_TAG_PATTERN, '');
  return output
    .replace(/\r/g, '')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function splitResponse(text) {
  const source = String(text ?? '');
  const stateMatches = [...source.matchAll(/<state>([\s\S]*?)<\/state>/gi)];
  const stateMatch = stateMatches[stateMatches.length - 1] || null;
  const bodyMatch = /<dream_body\b[^>]*>([\s\S]*?)<\/dream_body>/i.exec(source);

  let narrativeSource;
  if (bodyMatch) {
    narrativeSource = bodyMatch[1].replace(/<state>[\s\S]*?<\/state>/gi, '');
  } else if (stateMatch) {
    narrativeSource = source.slice(0, stateMatch.index);
  } else {
    narrativeSource = source;
  }
  const narrative = cleanStoryNarrative(narrativeSource);
  if (!stateMatch) {
    return { narrative, rawState: null, hadStateBlock: false, trailing: '' };
  }
  const end = stateMatch.index + stateMatch[0].length;
  return {
    narrative,
    rawState: stateMatch[1].trim(),
    hadStateBlock: true,
    trailing: cleanStoryNarrative(source.slice(end))
  };
}

const STONE_GAIN_PATTERN =
  /(接过|获得|得了|得到|收入|收下|捡到|捡了|拾得|进账|入账|赚了|挣了|赏了|赠了)[^。！？\n]{0,16}灵石|灵石[^。！？\n]{0,16}(收入|入账|到手|进账|收好)/;
const STONE_LOSS_PATTERN =
  /(花费|花去|花了|用了|付出|付了|交给|递给|耗去|花掉|损失|丢了|被抢|扣去)[^。！？\n]{0,16}灵石/;
const ITEM_NOUNS =
  '妖丹|内丹|妖核|兽核|丹药|灵丹|凝露草|玉简|玉牌|令牌|符箓|符纸|符笔|阵盘|阵旗|灵草|灵药|草药|灵植|法器|法宝|飞剑|宝剑|长剑|短刀|道袍|法衣|护甲|储物袋|灵材|矿石|灵矿|灵酒|灵茶|丹(?!田)';
const ITEM_GAIN_VERBS =
  '得到|获得|捡到|采到|采得|采了|拾得|摘得|摘了|取得|拿到|收取|收下|夺得|接过|买下|买来|购入|换来|兑换|炼成|炼出|画成|制成|多了|剩下|攒到|攒了|揣着|收着|带着';
const ITEM_LOSS_VERBS =
  '失去|遗失|损毁|用掉|耗尽|交出|被夺走|碎了|毁了|卖出|卖掉|送出|赠出|消耗|服下|吃掉|喝下';
const ITEM_CLASSIFIER =
  '(?:[一二三四五六七八九十百千万两0-9]+(?:枚|颗|瓶|株|柄|把|张|块|份|袋|叠|件|套|册|卷)|几(?:枚|颗|瓶|株|柄|把|张|块|份|袋|叠|件|套|册|卷)|半(?:枚|颗|瓶|株|柄|把|张|块|份|袋))';
const ITEM_GAIN_PATTERN = new RegExp(
  `(?:${ITEM_GAIN_VERBS})[^。！？\\n]{0,40}(?:${ITEM_NOUNS})`
);
const ITEM_LIST_PATTERN = new RegExp(
  `(?:${ITEM_CLASSIFIER})[^。！？\\n]{0,12}(?:${ITEM_NOUNS})`
);
const ITEM_POSSESSION_CONTEXT =
  /(怀里|身上|储物袋|行囊|包袱|手中|袖中|清点|点清|一共|共有|揣着|收着|带着)/;
const ITEM_LOSS_PATTERN = new RegExp(
  `(?:${ITEM_LOSS_VERBS})[^。！？\\n]{0,30}(?:${ITEM_NOUNS})`
);

/**
 * 叙事是否看起来发生了获得物品，包括“一枚聚气丹、一枚玉简”这类清点式列举。
 */
export function looksLikeItemGain(text) {
  const source = String(text || '');
  return (
    ITEM_GAIN_PATTERN.test(source) ||
    (ITEM_LIST_PATTERN.test(source) && ITEM_POSSESSION_CONTEXT.test(source))
  );
}

export function looksLikeItemLoss(text) {
  return ITEM_LOSS_PATTERN.test(String(text || ''));
}

/**
 * 叙事明确提到资源增减、但状态块漏写时，返回 true，用于触发一次补全。
 */
export function needsResourceSupplement(narrative, delta = {}) {
  const text = String(narrative || '');
  if (!Number.isFinite(delta.stones) && (STONE_GAIN_PATTERN.test(text) || STONE_LOSS_PATTERN.test(text))) {
    return true;
  }
  if (!Array.isArray(delta.addItems) && looksLikeItemGain(text)) return true;
  if (!Array.isArray(delta.removeItems) && looksLikeItemLoss(text)) return true;
  return false;
}

/**
 * 把补全结果并入已有增量，不覆盖模型已经写明的字段。
 */
export function mergeStateDelta(target, extra) {
  if (!target || !extra) return target;
  if (!Number.isFinite(target.stones) && Number.isFinite(extra.stones)) target.stones = extra.stones;
  if (!Number.isFinite(target.exp) && Number.isFinite(extra.exp)) target.exp = extra.exp;
  for (const key of ['addItems', 'removeItems', 'skills', 'itemDefs', 'skillDefs', 'study']) {
    if (!Array.isArray(extra[key]) || !extra[key].length) continue;
    const existing = Array.isArray(target[key]) ? target[key] : [];
    const seen = new Set(
      existing.map((item) => (typeof item === 'string' ? item : item?.id || item?.name)).filter(Boolean)
    );
    for (const item of extra[key]) {
      const id = typeof item === 'string' ? item : item?.id || item?.name;
      if (id && seen.has(id)) continue;
      existing.push(item);
      if (id) seen.add(id);
    }
    target[key] = existing;
  }
  return target;
}

export function parseStateDelta(raw, options = {}) {
  const errors = [];
  const warnings = [];
  const delta = {};

  if (raw === null || raw === undefined || String(raw).trim() === '') {
    return { delta, errors, warnings };
  }

  const cleaned = String(raw)
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();

  let obj;
  try {
    obj = JSON.parse(cleaned);
  } catch {
    return { delta, errors: ['状态块不是合法 JSON'], warnings };
  }

  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) {
    return { delta, errors: ['状态块必须是 JSON 对象'], warnings };
  }

  for (const [key, limit] of Object.entries(NUMERIC_LIMITS)) {
    if (!(key in obj)) continue;
    const value = Number(obj[key]);
    if (!Number.isFinite(value)) {
      warnings.push(`字段 ${key} 不是有效数字，已忽略`);
      continue;
    }
    const rounded = Math.round(value);
    if (rounded === 0) continue;
    const bounded = clampInt(rounded, -limit, limit);
    if (bounded !== rounded) warnings.push(`字段 ${key} 变动过大，已限制为 ${bounded}`);
    delta[key] = bounded;
  }

  if (
    obj.proficiency &&
    typeof obj.proficiency === 'object' &&
    !Array.isArray(obj.proficiency)
  ) {
    const proficiency = {};
    let total = 0;
    for (const [id, value] of Object.entries(obj.proficiency)) {
      if (!ART_IDS.includes(id)) {
        warnings.push(`忽略未知百艺 ${id}`);
        continue;
      }
      const amount = Math.round(Number(value));
      if (!Number.isFinite(amount) || amount <= 0) continue;
      const bounded = clampInt(amount, 1, 20);
      if (total >= 40) {
        warnings.push('百艺熟练度单回合提升过多，已忽略剩余项');
        break;
      }
      const accepted = Math.min(bounded, 40 - total);
      proficiency[id] = accepted;
      total += accepted;
    }
    if (Object.keys(proficiency).length) delta.proficiency = proficiency;
  }

  const conflicts = new Set();
  if (Array.isArray(obj.itemDefs)) {
    const defs = [];
    const seen = new Set();
    for (const rawDef of obj.itemDefs.slice(0, 24)) {
      if (defs.length >= 12) break;
      if (rawDef?.id && ITEMS[rawDef.id] && rawDef.name !== ITEMS[rawDef.id].name) conflicts.add(rawDef.id);
      const def = storyItem(rawDef, createItemDef, equipmentQuality);
      if (!def) {
        warnings.push('忽略无效或与内置物品同名的物品定义');
        continue;
      }
      if (seen.has(def.id)) continue;
      if (options.customItems?.[def.id] && options.customItems[def.id].name !== def.name) {
        conflicts.add(def.id);
        warnings.push('物品标识冲突，已跳过 ' + def.name);
        continue;
      }
      seen.add(def.id);
      defs.push(def);
    }
    if (defs.length) delta.itemDefs = defs;
  }

  const knownItemIds = new Set([
    ...Object.keys(ITEMS),
    ...Object.keys(options.customItems || {}),
    ...(delta.itemDefs || []).map((def) => def.id)
  ]);
  for (const id of conflicts) knownItemIds.delete(id);
  const names = new Map();
  for (const [id, def] of [...Object.entries(ITEMS), ...Object.entries(options.customItems || {}), ...(delta.itemDefs || []).map(d => [d.id,d])]) {
    if (def?.name && !names.has(def.name)) names.set(def.name,id);
  }
  const addItems = normalizeItems(obj.addItems, warnings, 'addItems', knownItemIds, names);
  if (addItems?.length) delta.addItems = addItems;
  const removeItems = normalizeItems(obj.removeItems, warnings, 'removeItems', knownItemIds, names);
  if (removeItems?.length) delta.removeItems = removeItems;

  if (Array.isArray(obj.skills)) {
    const skills = [];
    for (const value of obj.skills.slice(0, 12)) {
      if (typeof value !== 'string') continue;
      const name = value.trim().slice(0, 20);
      if (name && !skills.includes(name)) skills.push(name);
    }
    if (skills.length) delta.skills = skills;
  }

  if (Array.isArray(obj.skillDefs)) {
    const defs = [];
    const seen = new Set();
    for (const raw of obj.skillDefs.slice(0, 12)) {
      if (defs.length >= 12) break;
      const def = storySkill(raw);
      if (!def) {
        warnings.push('忽略无效或与内置技能同名的技能定义');
        continue;
      }
      if (seen.has(def.name)) continue;
      seen.add(def.name);
      defs.push(def);
    }
    if (defs.length) delta.skillDefs = defs;
  }

  const studies = new Map();
  for (const raw of (Array.isArray(obj.skillDefs) ? obj.skillDefs : []).slice(0,12)) {
    const spec = studySpec(raw);
    if (spec && Object.keys(spec).length > 1) studies.set(spec.name,spec);
  }
  for (const raw of (Array.isArray(obj.study) ? obj.study : []).slice(0,12)) {
    const spec = studySpec(raw);
    if (!spec) continue;
    const candidate = raw.kind || raw.mechanic || raw.passive ? storySkill(raw) : null;
    studies.set(spec.name,{...studies.get(spec.name),...spec,...(candidate ? {candidate} : {})});
  }
  if (studies.size) delta.study = [...studies.values()];

  if (Array.isArray(obj.codexAdd)) {
    const list = [];
    for (const raw of obj.codexAdd.slice(0, 5)) {
      if (list.length >= 3) break;
      const entry = sanitizeCodexEntry(raw);
      if (!entry) {
        warnings.push('忽略无效的万物谱条目');
        continue;
      }
      list.push(entry);
    }
    if (list.length) delta.codexAdd = list;
  }

  if (obj.flags && typeof obj.flags === 'object' && !Array.isArray(obj.flags)) {
    const flags = {};
    for (const [key, value] of Object.entries(obj.flags).slice(0, 8)) {
      if (!key || key.length > 24) continue;
      if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value))) {
        flags[key] = value;
      } else if (typeof value === 'string') {
        flags[key] = value.slice(0, 120);
      }
    }
    if (Object.keys(flags).length) delta.flags = flags;
  }

  const scene=readScene(obj.localScene);
  if(scene) delta.localScene=scene;
  const news=readWorldNews(obj.worldNews);
  if (news) delta.worldNews=news;
  const episodes=[].concat(obj.npcEpisode || []).slice(0,3).map(readEpisode).filter(Boolean);
  if (episodes.length) delta.npcEpisode=episodes.length===1?episodes[0]:episodes;
  if (Array.isArray(obj.npcs)) {
    const npcs = [];
    const textField = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
    for (const value of obj.npcs.slice(0, 4)) {
      const name = textField(value?.name, 40);
      if (!name) continue;
      const npc = { name };
      if (typeof value.present === 'boolean') npc.present = value.present;
      if (Array.isArray(value.elements)) npc.elements=value.elements.filter(x=>typeof x==='string').slice(0,2);
      for (const k of ['root','distinct']) if (textField(value[k],14)) npc[k]=textField(value[k],14);
      const gender = textField(value.gender, 4);
      if (['男', '女', '其他'].includes(gender)) npc.gender = gender;
      const age = Number(value.age);
      if (Number.isFinite(age) && age >= 0) npc.age = Math.min(9999, Math.round(age));
      const affinity = Number(value.affinity);
      if (Number.isFinite(affinity)) {
        npc.affinity = Math.max(-100, Math.min(100, Math.round(affinity)));
      }
      for (const [key, max] of [
        ['realm', 24],
        ['identity', 40],
        ['faction', 40],
        ['location', 40],
        ['personality', 120],
        ['voice', 60],
        ['habit', 60],
        ['mood', 24],
        ['appearance', 120],
        ['note', 200]
      ]) {
        const text = textField(value[key], max);
        if (text) npc[key] = text;
      }
      const relation = textField(value.relationship ?? value.relation, 8);
      if (NPC_RELATIONS.includes(relation)) npc.relationship = relation;
      const skills = normalizeNpcSkills(value.skills);
      if (skills.length) npc.skills = skills;
      const traits = normalizeNpcTraits(value.traits);
      if (traits.length) npc.traits = traits;
      const life = normalizeNpcLife(value.life);
      if (Object.keys(life).length) npc.life = life;
      npcs.push(npc);
    }
    if (npcs.length) delta.npcs = npcs;
  }

  if (Array.isArray(obj.beasts)) {
    const beasts = [];
    const textField = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
    for (const value of obj.beasts.slice(0, 3)) {
      const name = textField(value?.name, 40);
      if (!name) continue;
      const beast = { name };
      const kind = textField(value?.kind, 8);
      if (BEAST_KINDS[kind]) beast.kind = kind;
      const status = textField(value?.status, 8);
      if (BEAST_STATUS[status]) beast.status = status;
      for (const [key, max] of [
        ['elementHint', 10],
        ['species', 30],
        ['rank', 24],
        ['location', 40],
        ['note', 160]
      ]) {
        const text = textField(value[key], max);
        if (text) beast[key] = text;
      }
      const abilities = normalizeBeastAbilities(value.abilities);
      if (abilities.length) beast.abilities = abilities;
      beasts.push(beast);
    }
    if (beasts.length) delta.beasts = beasts;
  }

  if (Array.isArray(obj.memoryAdd)) {
    const memoryAdd = [];
    for (const value of obj.memoryAdd.slice(0, 3)) {
      const raw = typeof value === 'string' ? {kind:'event',text:value} : value;
      const kind = typeof raw?.kind === 'string' ? raw.kind.trim() : '';
      const text = typeof raw?.text === 'string' ? raw.text.trim().slice(0,160) : '';
      if (!text || !MEMORY_KINDS.includes(kind)) continue;
      const witnesses = witnessList(raw.witnesses);
      memoryAdd.push({kind,text,...(witnesses.length ? {witnesses} : {})});
    }
    if (memoryAdd.length) delta.memoryAdd = memoryAdd;
  }
  if (Array.isArray(obj.memoryResolve)) {
    const memoryResolve = obj.memoryResolve
      .filter((value) => typeof value === 'string' && value.trim())
      .map((value) => value.trim().slice(0, 60))
      .slice(0, 5);
    if (memoryResolve.length) delta.memoryResolve = memoryResolve;
  }

  if (Array.isArray(obj.karma)) {
    const karma = obj.karma
      .filter((value) => typeof value === 'string' && value.trim())
      .slice(0, 5)
      .map((value) => value.trim().slice(0, 80));
    if (karma.length) delta.karma = karma;
  }

  if (Array.isArray(obj.quests)) {
    const quests = [];
    for (const raw of obj.quests.slice(0, 3)) {
      const quest = sanitizeQuest(raw);
      if (!quest) {
        warnings.push('忽略缺少标题的任务');
        continue;
      }
      const found = quests.find(item=>quest.id?item.id===quest.id:!item.id && item.title===quest.title);
      if (found) Object.assign(found, quest);
      else quests.push(quest);
    }
    if (quests.length) delta.quests = quests;
  }

  if (obj.sect && typeof obj.sect === 'object' && !Array.isArray(obj.sect)) {
    const sect = sanitizeSect(obj.sect);
    if (sect) delta.sect = sect;
  }

  const profiles=parseProfiles(obj.factionProfiles);
  if(profiles.length) delta.factionProfiles=profiles;
  if (Array.isArray(obj.factions)) {
    const factions = [];
    for (const raw of obj.factions.slice(0, 3)) {
      const faction = sanitizeFaction(raw);
      if (!faction) continue;
      const found = factions.find((item) => item.name === faction.name);
      if (found) {
        if (faction.reputation !== undefined) {
          found.reputation = (found.reputation || 0) + faction.reputation;
        }
        if (faction.type) found.type = faction.type;
        if (faction.note) found.note = faction.note;
      } else {
        factions.push(faction);
      }
    }
    if (factions.length) delta.factions = factions;
  }

  if (Array.isArray(obj.timelineAdd)) {
    const timelineAdd = [];
    for (const raw of obj.timelineAdd.slice(0, 2)) {
      const entry = sanitizeTimelineEvent(raw);
      if (entry) timelineAdd.push(entry);
    }
    if (timelineAdd.length) delta.timelineAdd = timelineAdd;
  }

  if (typeof obj.summary === 'string' && obj.summary.trim()) {
    delta.summary = obj.summary.trim().slice(0, 220);
  }

  if (Array.isArray(obj.mapAdd)) {
    const list = [];
    for (const raw of obj.mapAdd.slice(0, 3)) {
      if (!raw || typeof raw !== 'object') continue;
      const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : '';
      if (!name) continue;
      const item = {
        name,
        type: Object.prototype.hasOwnProperty.call(MAP_TYPES, raw.type) ? raw.type : 'wilds'
      };
      if (typeof raw.desc === 'string' && raw.desc.trim()) item.desc = raw.desc.trim().slice(0, 200);
      if (Number.isFinite(Number(raw.danger))) {
        item.danger = clampInt(raw.danger, 0, 5);
      }
      if (Array.isArray(raw.links)) {
        item.links = raw.links
          .filter((value) => typeof value === 'string' && value.trim())
          .map((value) => value.trim().slice(0, 40))
          .slice(0, 6);
      }
      if (Number.isFinite(Number(raw.x))) item.x = Math.max(0, Math.min(100, Number(raw.x)));
      if (Number.isFinite(Number(raw.y))) item.y = Math.max(0, Math.min(100, Number(raw.y)));
      list.push(item);
    }
    if (list.length) delta.mapAdd = list;
  }

  if (Array.isArray(obj.mapUpdate)) {
    const list = [];
    for (const raw of obj.mapUpdate.slice(0, 4)) {
      if (!raw || typeof raw !== 'object') continue;
      const target = String(raw.target ?? raw.id ?? '').trim().slice(0, 40);
      if (!target) continue;
      const item = { target };
      if (typeof raw.name === 'string' && raw.name.trim()) item.name = raw.name.trim().slice(0, 40);
      if (typeof raw.desc === 'string' && raw.desc.trim()) item.desc = raw.desc.trim().slice(0, 200);
      if (Number.isFinite(Number(raw.danger))) item.danger = clampInt(raw.danger, 0, 5);
      if (typeof raw.status === 'string' && MAP_STATUS[raw.status]) item.status = raw.status;
      for (const [field, key] of [
        ['links', 'links'],
        ['unlink', 'unlink']
      ]) {
        if (!Array.isArray(raw[field])) continue;
        const values = raw[field]
          .filter((value) => typeof value === 'string' && value.trim())
          .map((value) => value.trim().slice(0, 40))
          .slice(0, 6);
        if (values.length) item[key] = values;
      }
      if (Object.keys(item).length > 1) list.push(item);
    }
    if (list.length) delta.mapUpdate = list;
  }

  if (Array.isArray(obj.mapDiscover)) {
    const list = obj.mapDiscover
      .filter((value) => typeof value === 'string' && value.trim())
      .map((value) => value.trim().slice(0, 40))
      .slice(0, 6);
    if (list.length) delta.mapDiscover = list;
  }

  if (typeof obj.mapMove === 'string' && obj.mapMove.trim()) {
    delta.mapMove = obj.mapMove.trim().slice(0, 40);
    if (['foot','mount','sword','ship','gate','blink'].includes(obj.travelMode)) delta.travelMode=obj.travelMode;
  }

  if (Array.isArray(obj.placeAdd)) {
    const list = [];
    for (const entry of obj.placeAdd.slice(0, 3)) {
      const node = typeof entry?.node === 'string' ? entry.node.trim().slice(0, 40) : '';
      if (!node || !Array.isArray(entry.places)) continue;
      const places = [];
      for (const raw of entry.places.slice(0, 4)) {
        const name = typeof raw?.name === 'string' ? raw.name.trim().slice(0, 20) : '';
        if (!name) continue;
        const place = {
          name,
          type: PLACE_TYPES[raw.type] ? raw.type : 'hall'
        };
        const desc = typeof raw.desc === 'string' ? raw.desc.trim().slice(0, 120) : '';
        if (desc) place.desc = desc;
        places.push(place);
      }
      if (places.length) list.push({ node, places });
    }
    if (list.length) delta.placeAdd = list;
  }

  if (typeof obj.encounter === 'string' && obj.encounter.trim()) {
    delta.encounter = { name: obj.encounter.trim().slice(0, 20), tier: 0, desc: '', enemies: [] };
  } else if (obj.encounter && typeof obj.encounter === 'object' && !Array.isArray(obj.encounter)) {
    const name = typeof obj.encounter.name === 'string' ? obj.encounter.name.trim().slice(0, 20) : '';
    if (name) {
      // 群敌遭遇：主敌之外最多再带 2 个同伙，名字去重
      const enemies = [];
      if (Array.isArray(obj.encounter.enemies)) {
        for (const raw of obj.encounter.enemies) {
          if (enemies.length >= 2) break;
          const rawName =
            typeof raw === 'string'
              ? raw.trim()
              : raw && typeof raw === 'object' && typeof raw.name === 'string'
                ? raw.name.trim()
                : '';
          const enemyName = rawName.slice(0, 20);
          if (!enemyName || enemyName === name || enemies.some((item) => item.name === enemyName)) {
            continue;
          }
          enemies.push({
            name: enemyName,
            tier: clampInt(raw?.tier, 0, 3),
            desc:
              typeof raw?.desc === 'string' ? raw.desc.trim().slice(0, 200) : ''
          });
        }
      }
      delta.encounter = {
        name,
        tier: clampInt(obj.encounter.tier, 0, 3),
        desc:
          typeof obj.encounter.desc === 'string'
            ? obj.encounter.desc.trim().slice(0, 200)
            : '',
        enemies
      };
    }
  }

  for (const key of Object.keys(obj)) {
    if (!KNOWN_KEYS.has(key)) warnings.push(`忽略未知字段 ${key}`);
  }

  return { delta, errors, warnings };
}

function normalizeItems(value, warnings, field, knownItemIds, names) {
  if (value === undefined) return null;
  if (!Array.isArray(value)) {
    warnings.push(`${field} 必须是数组，已忽略`);
    return null;
  }
  const items = [];
  for (const raw of value.slice(0, 32)) {
    let id = '';
    let qty = 1;
    if (typeof raw === 'string') {
      id = raw.trim();
    } else if (raw && typeof raw === 'object') {
      id = String(raw.id ?? raw.name ?? '').trim();
      qty = Math.round(Number(raw.qty ?? raw.count ?? 1));
      if (!Number.isFinite(qty) || qty <= 0) {
        warnings.push('忽略数量异常的物品 ' + id);
        continue;
      }
    }
    if (!knownItemIds.has(id)) id = names.get(id) || names.get(raw?.name) || id;
    if (!id || !knownItemIds.has(id)) {
      if (id) warnings.push(`忽略未知物品 ${id}`);
      continue;
    }
    if (qty <= 0) continue;
    const found = items.find((item) => item.id === id);
    if (found) found.qty = Math.min(99, found.qty + qty);
    else items.push({ id, qty: Math.min(99, qty) });
  }
  return items;
}

export function extractChoices(narrative) {
  const text = String(narrative ?? '');
  const marker = text.lastIndexOf('【抉择】');
  if (marker === -1) return { body: text.trim(), choices: [] };

  const tail = text.slice(marker + 4).trim();
  const choices = [];
  for (const line of tail.split(/\n+/)) {
    const parts = line
      .split(/(?=\s*(?:[1-5１-５一二三四五甲乙丙丁戊][.、:：)）]))/)
      .map((part) => part.trim())
      .filter(Boolean);
    if (parts.length > 1) {
      const parsedParts = parts.map((part) => parseChoiceLine(part)).filter(Boolean);
      if (parsedParts.length > 1) {
        choices.push(...parsedParts);
        continue;
      }
    }
    const single = parseChoiceLine(line);
    if (single) choices.push(single);
  }

  if (choices.length === 0) return { body: text.trim(), choices: [] };
  return {
    body: text.slice(0, marker).trim(),
    choices: choices.slice(0, 5)
  };
}

function parseChoiceLine(line) {
  const text = String(line).trim();
  const bullet = text.match(/^[-*·•]\s*(.+)$/);
  if (bullet) return bullet[1].trim();
  const match = text.match(
    /^(?:[1-5１-５一二三四五甲乙丙丁戊][.、:：)）]?\s*)(.+)$/
  );
  return match ? match[1].trim() : '';
}

/**
 * 解析独立的选项生成结果，兼容编号行、项目符号与 JSON 数组。
 */
export function parseChoiceList(text) {
  const source = String(text ?? '').trim();
  if (!source) return [];
  const cleaned = source
    .replace(/^```(?:json|text)?\s*/i, '')
    .replace(/\s*```$/, '')
    .trim();
  if (cleaned.startsWith('{') || cleaned.startsWith('[')) {
    try {
      const data = JSON.parse(cleaned);
      const list = Array.isArray(data)
        ? data
        : Array.isArray(data?.choices)
          ? data.choices
          : null;
      if (Array.isArray(list)) {
        const items = list
          .map((item) => (typeof item === 'string' ? item : item?.text || item?.label || ''))
          .map((item) => String(item).replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .slice(0, 5);
        if (items.length) return items;
      }
    } catch {
      /* 继续按文本解析 */
    }
  }
  const parsed = extractChoices(
    cleaned.includes('【抉择】') ? cleaned : `【抉择】\n${cleaned}`
  ).choices;
  if (parsed.length) return parsed;
  return cleaned
    .split(/\n+/)
    .map((line) => line.replace(/^[-*·•]\s*/, '').trim())
    .map((line) =>
      line.replace(/^(?:[1-5１-５一二三四五甲乙丙丁戊][.、:：)）]?\s*)+/, '').trim()
    )
    .filter((line) => line && line.length <= 40)
    .slice(0, 5);
}
