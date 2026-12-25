import { applyStudy } from './story-study.js';
import { boundItem, pillFactor, takePill } from './story-items.js';
import {
  REALMS,
  ROOTS,
  ITEMS,
  ITEM_SLOTS,
  SKILLS,
  TRAITS,
  ROOT_ELEMENT_KEYS,
  backgroundOf,
  getItemDef,
  itemKindOf,
  equipmentScore,
  equipmentCost,
  equipmentCapacity,
  equipmentLoad,
  maxHp,
  maxSpirit,
  normalizeRootElements,
  rootOf,
  stageNeed,
  realmTitle,
  maxStageOf,
  startRealmById,
  startRealmLifespan,
  findTrait,
  isReadyToBreakthrough,
  STAMINA_MAX,
  staminaOf,
  baselineCombat,
  ensureCombat,
  advanceCombat
} from './stats.js';
import { createRng } from '../util/rng.js';
import { clamp, clampInt, signed } from '../util/clamp.js';
import { uid } from '../util/id.js';
import { extractSpeakerNames } from '../util/dialogue.js';
import {
  BEAST_KINDS,
  normalizeBeasts,
  sanitizeBeast,
  beastStatusLabel
} from './beasts.js';
import {
  addProficiency,
  defaultProficiency,
  healingMultiplier,
  normalizeProficiency
} from './proficiency.js';
import {
  NPC_FIELDS,
  affinityForRelation,
  autoNpcSkills,
  autoNpcTraits,
  mergeNpcSkills,
  normalizeAffinity,
  normalizeNpcLife,
  normalizeNpcProfile,
  normalizeNpcSkills,
  normalizeNpcTraits,
  npcAffinity,
  relationForAffinity,
  npcRelationKind
} from './npcs.js';
import { normalizeMemory, addMemory, resolveMemory } from './memory.js';
import { applyCodexDelta, normalizeCodex, recordCodexItem } from './codex.js';
import { defaultCave, normalizeCave } from './cave.js';
import { defaultSkillDefFromName, extractLearnedSkills } from './skills.js';import {
  createInitialMap,
  currentMapNode,
  currentMapPlace,
  findMapNode,
  findMapPlace,
  normalizeMapPlaces,
  MAP_TYPES,
  MAP_STATUS,
  pickStartScene,
  startSceneById,
  startSceneFromNode
} from './map.js';
import { createWorldBirthMap } from './worldstart.js';
import {
  sanitizeQuest,
  sanitizeFaction,
  sanitizeSect,
  sanitizeTimelineEvent,
  rankForContribution,
  QUEST_KINDS,
  QUEST_STATUS,
  FACTION_TYPES
} from './quests.js';
import { LEGACY_BOONS } from './achievements.js';
import { cleanStoryNarrative } from './protocol.js';
import { addDays, formatDate, travelDays } from './time.js';
import {
  advanceWeather,
  initialWeather,
  normalizeWeather,
  weatherOf
} from './weather.js';
import { rollTravelEvent } from './travel-events.js';

export function createGameState({
  name,
  gender,
  rootId,
  rootElement,
  rootElements,
  backgroundId,
  traitId,
  traitIds,
  customTraits,
  presetId,
  legacyBoonId,
  startRealmId,
  startCombat,
  startSceneId,
  startScene: providedScene,
  lifePath
}) {
  const root = ROOTS.find((item) => item.id === rootId) || ROOTS[2];
  const bg = backgroundOf(backgroundId);
  const customTraitDefs = Array.isArray(customTraits) ? customTraits : [];
  const traitIdList = [
    ...new Set(
      (Array.isArray(traitIds) && traitIds.length ? traitIds : traitId ? [traitId] : []).filter(
        (id) => typeof id === 'string' && id
      )
    )
  ];
  const traits = traitIdList.map((id) => findTrait(id, customTraitDefs)).filter(Boolean);
  const startScene =
    providedScene ||
    startSceneById(startSceneId) ||
    startSceneFromNode(startSceneId) ||
    pickStartScene(bg.id);
  const elements = normalizeRootElements(
    root,
    Array.isArray(rootElements) ? rootElements : rootElement ? [rootElement] : []
  );
  const baseLuck = 5 + traits.reduce((sum, trait) => sum + (Number(trait.luck) || 0), 0);

  const player = {
    realm: 0,
    stage: 0,
    exp: 0,
    age: 16,
    lifespan: REALMS[0].lifespan,
    hp: 0,
    spirit: 0,
    stamina: STAMINA_MAX,
    stones: bg.stones,
    backgroundId: bg.id,
    roots: root.id,
    rootElement: elements[0] || '',
    rootElements: elements,
    rootAwakened: false,
    reputation:
      bg.reputation +
      traits.reduce((sum, trait) => sum + (Number(trait.reputation) || 0), 0),
    luck: baseLuck,
    charm: 5 + traits.reduce((sum, trait) => sum + (Number(trait.charm) || 0), 0),
    combat: baselineCombat(0, 0),
    combatDebuff: {},
    proficiency: defaultProficiency(),
    skills: [
      ...new Set([
        ...bg.skills,
        ...traits.flatMap((trait) => trait.skills || [])
      ])
    ],
    traits: traits.map((trait) => trait.id),
    customTraits: Object.fromEntries(
      traits.filter((trait) => trait.custom).map((trait) => [trait.id, trait])
    ),
    karma: [],
    heartDemon: 0,
    gender: gender || '男',
    rngSeed: Date.now() >>> 0,
    sect:
      bg.id === 'sect'
        ? { name: '七玄门', contribution: 0, rank: '记名弟子', note: '以记名弟子身份入山' }
        : { name: '', contribution: 0, rank: '', note: '' }
  };
  player.hp = maxHp(player);
  player.spirit = maxSpirit(player);

  const now = new Date().toISOString();
  const starterQuest = {
    id: uid('quest'),
    title: '仙途初启',
    desc: `在${startScene.region || '越国镜州'}站稳脚跟，寻一条属于自己的修行之路。`,
    kind: 'main',
    faction: bg.id === 'sect' ? '七玄门' : '',
    status: 'active',
    objectives: [
      { text: '熟悉所在之地', done: false },
      { text: '寻得第一份修行资源', done: false }
    ],
    rewards: {},
    note: '',
    createdTurn: 0,
    updatedTurn: 0,
    completedTurn: null
  };
  const state = {
    version: 1,
    id: uid('save'),
    name: (name || '无名散修').trim() || '无名散修',
    turn: 0,
    createdAt: now,
    updatedAt: now,
    presetId: presetId || '',
    player,
    npcs: [],
    beasts: [],
    location: `${startScene.region || '越国镜州'} · ${startScene.name}`,
    startScene: {
      id: startScene.id,
      name: startScene.name,
      title: startScene.title,
      world: startScene.world || null
    },
    visited: [startScene.id],
    time: { year: 1, month: 1, day: 1, hour: 8 },
    weather: initialWeather('春'),
    inventory: mergeItems([
      ...(bg.items || []),
      ...traits.flatMap((trait) => trait.items || [])
    ]),
    history: [],
    summary: '',
    log: [],
    flags: {
      ...(bg.flags || {}),
      ...Object.assign({}, ...traits.map((trait) => trait.flags || {}))
    },
    opening: {
      backgroundId: bg.id,
      backgroundName: bg.name,
      traitId: traits[0]?.id || '',
      traitName: traits.map((trait) => trait.name).join('、'),
      startSceneName: startScene.name
    },
    battle: null,
    map: startScene.world ? createWorldBirthMap(startScene) : createInitialMap(startScene.id),
    cave: defaultCave(),
    customSkills: {},
    codex: [],
    skillHistory: [],
    quests: [starterQuest],
    factions:
      bg.id === 'sect'
        ? [{ name: '七玄门', type: 'sect', reputation: 20, note: '你出身七玄门', updatedTurn: 0 }]
        : [],
    timeline: [],
    worldPulse: []
  };

  const boon = LEGACY_BOONS.find((item) => item.id === legacyBoonId);
  if (boon) {
    player.stones += Number(boon.stones) || 0;
    for (const name of boon.skills || []) {
      if (!player.skills.includes(name)) player.skills.push(name);
    }
    for (const item of boon.items || []) addItem(state, item.id, item.qty || 1);
    player.hp = maxHp(player, state);
    player.spirit = maxSpirit(player, state);
    state.flags.legacyBoon = boon.id;
    state.opening.legacyBoonName = boon.name;
  }

  const path = lifePath && typeof lifePath === 'object' ? lifePath : null;
  if (path) {
    player.stones += Math.max(0, Math.round(Number(path.stones) || 0));
    player.reputation += Math.round(Number(path.reputation) || 0);
    player.heartDemon = Math.max(
      0,
      Math.min(100, (player.heartDemon || 0) + Math.round(Number(path.heartDemon) || 0))
    );
    for (const item of path.items || []) {
      if (item?.id) addItem(state, item.id, item.qty || 1);
    }
    for (const name of path.skills || []) {
      if (name && !player.skills.includes(name)) player.skills.push(name);
    }
    if (!path.fields?.rootId || path.fields.rootId === root.id) {
      player.rootElements = normalizeRootElements(root, path.rootElements || player.rootElements);
      player.rootElement = player.rootElements[0] || '';
    }
    Object.assign(state.flags, path.flags || {});
    if (path.talent) state.talent = { ...path.talent };
    state.lifePath = {
      strategy: path.strategy || 'manual',
      summary: path.summary || '',
      talent: path.talent || null,
      startSceneId: path.startSceneId || '',
      choices: Array.isArray(path.choices) ? path.choices : []
    };
    state.lifeSummary = path.summary || '';
    state.flags.lifePathDone = true;
    state.opening.lifeTalentName = path.talent?.name || '';
    state.opening.lifeSummary = path.summary || '';
    for (const bond of path.bonds || []) upsertNpc(state, bond);
    player.hp = maxHp(player, state);
    player.spirit = maxSpirit(player, state);
  }

  const startRealm = startRealmById(startRealmId) || startRealmById('r0-0');
  applyStartRealm(state, startRealm);
  // 开局属性先在「上一层～下一层」之间随机，再由玩家加点，结果覆盖基准值
  if (startCombat && typeof startCombat === 'object') {
    const merged = { ...(player.combat || baselineCombat(player.realm, player.stage)) };
    for (const [key, value] of Object.entries(startCombat)) {
      if (!Number.isFinite(Number(value))) continue;
      merged[key] = Math.max(0, Math.round(Number(value)));
    }
    player.combat = merged;
    ensureCombat(player);
    player.hp = maxHp(player, state);
    player.spirit = maxSpirit(player, state);
  }
  // 命格、传承与前半生附带的属性，最后统一叠在开局属性之上
  ensureCombat(player);
  const bonusList = [
    ...traits.map((trait) => trait.combat || {}),
    boon?.combat || {},
    path?.combat || {},
    path?.talent?.combat || {}
  ];
  for (const bonus of bonusList) {
    for (const [key, value] of Object.entries(bonus)) {
      if (!(key in player.combat)) continue;
      player.combat[key] = Math.max(0, Math.round((player.combat[key] || 0) + (Number(value) || 0)));
    }
  }
  player.luck = clampInt(
    baseLuck +
      Math.round(Number(boon?.luck) || 0) +
      Math.round(Number(path?.luck) || 0) +
      Math.round(Number(path?.talent?.luck) || 0),
    1,
    60
  );
  player.hp = maxHp(player, state);
  player.spirit = maxSpirit(player, state);

  for (const item of state.inventory) recordCodexItem(state, item.id, 0);

  addLog(state, 'system', `你以${root.name}之资、${bg.name}之身，踏入仙途。`, {
    root: root.name,
    background: bg.name,
    trait: traits.map((trait) => trait.name).join('、')
  });
  addTimeline(state, {
    kind: 'world',
    title: '踏入仙途',
    text: `${root.name}之资，${bg.name}之身${
      traits.length ? `，命格「${traits.map((trait) => trait.name).join('、')}」` : ''
    }，落脚于${startScene.name}，仙途自此而始。`
  });
  if (path) {
    addLog(state, 'system', `前半生：${path.summary}`, {
      talent: path.talent?.name || '',
      startSceneId: path.startSceneId || ''
    });
    addTimeline(state, {
      kind: 'world',
      title: '前半生落定',
      text: path.summary
    });
  }
  return ensureStateDefaults(state);
}

/**
 * 开局直接给定境界：按 gainExp / 突破的规则补齐属性成长，再按境界重算寿元与气血灵力。
 * 凡人不设修为，仅保留 80 年寿元，由叙事引导其引气入体。
 */
function applyStartRealm(state, option) {
  const player = state.player;
  if (!option) return;
  player.exp = 0;
  if (option.mortal) {
    player.mortal = true;
    player.realm = 0;
    player.stage = 0;
    player.lifespan = 80;
  } else {
    player.mortal = false;
    player.realm = option.realm;
    player.stage = option.stage;
    player.lifespan = startRealmLifespan(option.realm, option.stage);
  }
  // 开局属性按「境界下限 + 每层晋阶增量」正向推演，不反向凑数
  player.combat = baselineCombat(player.realm, player.stage);
  player.hp = maxHp(player, state);
  player.spirit = maxSpirit(player, state);
  state.flags.startRealmId = option.id;
  if (option.mortal) state.flags.mortalStart = true;
  state.opening.startRealm = option.mortal ? '凡人' : realmTitle(player);
  if (option.id !== 'r0-0') {
    addLog(
      state,
      'system',
      option.mortal
        ? '开局为凡人，尚未引气入体，仙途需自寻门径。'
        : `开局即为${realmTitle(player)}，寿元约${player.lifespan}年。`
    );
  }
}

/**
 * 把新版内置地点补进旧存档，并为新增道路补齐反向连接。
 */
function mergeDefaultMapNodes(state) {
  if (!state?.map || !Array.isArray(state.map.nodes)) return;
  if (state.map.worldStart) return;
  const defaults = createInitialMap().nodes;
  const existingIds = new Set(state.map.nodes.map((node) => node.id));
  const existingNames = new Set(state.map.nodes.map((node) => node.name));
  for (const def of defaults) {
    if (existingIds.has(def.id) || existingNames.has(def.name)) continue;
    const node = JSON.parse(JSON.stringify(def));
    state.map.nodes.push(node);
    for (const linkId of node.links || []) {
      const other = state.map.nodes.find((item) => item.id === linkId);
      if (!other) continue;
      if (!Array.isArray(other.links)) other.links = [];
      if (!other.links.includes(node.id)) other.links.push(node.id);
    }
    existingIds.add(node.id);
    existingNames.add(node.name);
  }
}

/** 修正旧版世界开局存档“全图已探明”的问题：只保留出生点与直连地点。 */
function trimWorldStartDiscovery(state) {
  const map = state?.map;
  if (!map?.worldStart || !Array.isArray(map.nodes) || !map.nodes.length) return;
  if (!map.nodes.every((node) => node.discovered !== false)) return;
  const visited = Array.isArray(state.visited) ? state.visited : [];
  if (visited.length > 1) return;
  const start = map.nodes.find((node) => node.id === map.currentId);
  if (!start) return;
  const known = new Set([start.id, ...(start.links || [])]);
  for (const node of map.nodes) node.discovered = known.has(node.id);
}

export function ensureStateDefaults(state) {
  if (!state || typeof state !== 'object') return state;
  state.version = Math.max(1, Number(state.version) || 1);
  state.player = state.player || {};
  const player = state.player;
  player.realm = clampInt(player.realm, 0, REALMS.length - 1);
  player.stage = clampInt(player.stage, 0, maxStageOf(player.realm));
  player.exp = Math.max(0, Number(player.exp) || 0);
  player.stamina = clampInt(player.stamina ?? STAMINA_MAX, 0, STAMINA_MAX);
  player.age = Math.max(1, Number(player.age) || 16);
  player.lifespan = Math.max(player.age + 1, Number(player.lifespan) || REALMS[player.realm].lifespan);
  // 旧存档的六维「资质」不再保留，只把气运折算进属性，其余一律以 combat 为准
  const legacyLuck = Number(player.attrs?.luck);
  delete player.attrs;
  player.luck = clampInt(
    Number.isFinite(Number(player.luck)) ? Number(player.luck) : legacyLuck || 5,
    1,
    60
  );
  player.charm = clampInt(player.charm ?? 5, 0, 60);
  player.combatDebuff =
    player.combatDebuff && typeof player.combatDebuff === 'object' ? player.combatDebuff : {};
  ensureCombat(player);
  player.proficiency = normalizeProficiency(player.proficiency);
  if (player.skillStudy) {
    player.skillStudy = Object.fromEntries(Object.entries(player.skillStudy)
      .filter(([name,row])=>row && row.name===name && typeof row.progress==='number' &&
        (!row.parents || Array.isArray(row.parents)) && !player.skills?.includes?.(name)));
  }
  player.skills = Array.isArray(player.skills) ? player.skills.filter((name) => typeof name === 'string') : [];
  player.traits = Array.isArray(player.traits)
    ? player.traits.filter((id) => typeof id === 'string')
    : [];
  player.customTraits =
    player.customTraits && typeof player.customTraits === 'object' ? player.customTraits : {};
  const rootDef = rootOf(player);
  player.roots = rootDef.id;
  const rawElements = Array.isArray(player.rootElements)
    ? player.rootElements
    : player.rootElement
      ? [player.rootElement]
      : [];
  const validElements = rawElements.filter((key) => ROOT_ELEMENT_KEYS.includes(key));
  const elements = validElements.length
    ? validElements.slice(0, Math.max(1, Number(rootDef.elementSlots) || 1))
    : normalizeRootElements(rootDef, []);
  player.rootElements = elements;
  player.rootElement = elements[0] || '';
  player.rootAwakened = Boolean(player.rootAwakened);
  player.heartDemon = Math.max(0, Number(player.heartDemon) || 0);
  player.karma = Array.isArray(player.karma) ? player.karma.filter((entry) => typeof entry === 'string') : [];
  player.stones = Math.max(0, Math.round(Number(player.stones) || 0));
  player.reputation = clampInt(player.reputation, -999, 999);
  if (!Array.isArray(state.inventory)) state.inventory = [];
  state.inventory = mergeItems(
    state.inventory
      .filter((item) => item && typeof item.id === 'string' && item.id.trim())
      .map((item) => ({ id: item.id.trim(), qty: clampInt(item.qty, 1, 999) }))
  );
  if (!state.customItems || typeof state.customItems !== 'object' || Array.isArray(state.customItems)) {
    state.customItems = {};
  }
  for (const [id, def] of Object.entries(state.customItems)) {
    if (!def || typeof def !== 'object' || ITEMS[id]) {
      delete state.customItems[id];
      continue;
    }
    const name = typeof def.name === 'string' && def.name.trim() ? def.name.trim().slice(0, 16) : id;
    state.customItems[id] = {
      ...def,
      id,
      name,
      kind: itemKindOf(def),
      desc: typeof def.desc === 'string' ? def.desc.slice(0, 120) : ''
    };
  }
  mergeInventoryByName(state);
  player.equipment = {
    ...Object.fromEntries(ITEM_SLOTS.map((slot) => [slot, null])),
    ...(player.equipment && typeof player.equipment === 'object' ? player.equipment : {})
  };
  for (const slot of ITEM_SLOTS) {
    const id = player.equipment[slot];
    const def = id ? getItemDef(state, id) : null;
    if (!def || itemKindOf(def) !== 'equipment' || def.slot !== slot) {
      player.equipment[slot] = null;
    }
  }
  mergeInventoryByName(state);
  player.hp = clampInt(player.hp, 0, maxHp(player, state));
  player.spirit = clampInt(player.spirit, 0, maxSpirit(player, state));
  player.rngSeed = (Number(player.rngSeed) >>> 0) || (Date.now() >>> 0);
  if (!Array.isArray(state.history)) state.history = [];
  // 清理旧存档中由 SillyTavern 预设留下的 XML 包装，避免继续污染上下文
  state.history = state.history
    .filter((message) => message && typeof message.content === 'string')
    .slice(-200)
    .map((message) => {
      if (message.role !== 'assistant') return message;
      const content = cleanStoryNarrative(message.content);
      const next = { ...message, content: content || '（沉默）' };
      const choices = Array.isArray(message.choices)
        ? message.choices
            .filter((choice) => typeof choice === 'string' && choice.trim())
            .slice(0, 5)
            .map((choice) => choice.trim().slice(0, 60))
        : [];
      delete next.choices;
      if (choices.length) next.choices = choices;
      return next;
    });
  if (!Array.isArray(state.log)) state.log = [];
  if (!Array.isArray(state.npcs)) state.npcs = [];
  state.npcs = state.npcs
    .filter((npc) => npc && typeof npc.name === 'string' && npc.name.trim())
    .slice(0, 60)
    .map((npc) => {
      const next = {
        ...npc,
        name: String(npc.name).trim().slice(0, 40),
        id: npc.id || uid('npc')
      };
      for (const key of NPC_FIELDS) {
        if (key === 'age') {
          const age = Number(next.age);
          if (Number.isFinite(age)) next.age = Math.max(0, Math.round(age));
          else delete next.age;
        } else if (key === 'traits' || key === 'life') {
          continue;
        } else if (typeof next[key] === 'string') {
          next[key] = next[key].slice(0, 200);
        }
      }
      Object.assign(next, normalizeNpcProfile(next));
      if (next.firstMetTurn !== undefined) next.firstMetTurn = Math.max(0, Number(next.firstMetTurn) || 0);
      // 读档只保留存档里已有的本领与命格，缺了也不补，避免老人物被凭空改写
      next.skills = normalizeNpcSkills(next.skills);
      if (next.updatedTurn !== undefined) next.updatedTurn = Math.max(0, Number(next.updatedTurn) || 0);
      next.affinity = npcAffinity(next);
      next.companion = Boolean(next.companion);
      if (next.lastInteractTurn !== undefined) {
        next.lastInteractTurn = Number.isFinite(Number(next.lastInteractTurn))
          ? Math.max(0, Math.round(Number(next.lastInteractTurn)))
          : undefined;
      }
      if (npc.actionTurns && typeof npc.actionTurns === 'object') {
        next.actionTurns = {};
        for (const key of ['talk', 'gift', 'learn', 'offend']) {
          const value = Number(npc.actionTurns[key]);
          if (Number.isFinite(value)) next.actionTurns[key] = Math.max(0, Math.round(value));
        }
      }
      return next;
    });
  let companionCount = 0;
  for (const npc of state.npcs) {
    if (!npc.companion) continue;
    if (companionCount >= 2 || npcRelationKind(npc.relationship) === 'bad') {
      npc.companion = false;
      continue;
    }
    companionCount += 1;
    if (state.location) npc.location = state.location;
  }
  state.beasts = normalizeBeasts(state.beasts, state.turn);
  state.codex = normalizeCodex(state.codex);
  state.cave = normalizeCave(state.cave);
  state.flags = state.flags && typeof state.flags === 'object' ? state.flags : {};
  if (typeof state.flags.autoEquip !== 'boolean') state.flags.autoEquip = false;
  const opening = state.opening && typeof state.opening === 'object' ? state.opening : {};
  state.opening = {};
  for (const key of [
    'backgroundId',
    'backgroundName',
    'traitId',
    'traitName',
    'fortuneId',
    'fortuneName',
    'startSceneName',
    'startRealm'
  ]) {
    if (typeof opening[key] === 'string') state.opening[key] = opening[key].slice(0, 60);
  }
  state.time = {
    year: Math.max(1, clampInt(state.time?.year, 1, 99999)),
    month: clampInt(state.time?.month, 1, 12),
    day: clampInt(state.time?.day, 1, 30),
    hour: Number.isFinite(Number(state.time?.hour)) ? clampInt(state.time.hour, 0, 23) : 8
  };
  normalizeWeather(state);
  state.summary = typeof state.summary === 'string' ? state.summary : '';
  state.turn = Math.max(0, Number(state.turn) || 0);
  if (!state.map || !Array.isArray(state.map.nodes) || state.map.nodes.length === 0) {
    state.map = createInitialMap();
    if (state.location) {
      const match = state.map.nodes.find((node) => state.location.includes(node.name));
      if (match) state.map.currentId = match.id;
    }
  } else {
    state.map.nodes = state.map.nodes.filter((node) => node && node.id && node.name);
    for (const node of state.map.nodes) {
      if (!Array.isArray(node.links)) node.links = [];
      if (typeof node.discovered !== 'boolean') node.discovered = true;
      if (!MAP_TYPES[node.type]) node.type = 'wilds';
      if (!MAP_STATUS[node.status]) node.status = 'normal';
      node.danger = clampInt(node.danger ?? 0, 0, 5);
      node.x = clamp(Number(node.x) || 50, 0, 100);
      node.y = clamp(Number(node.y) || 50, 0, 100);
      if (node.changedTurn !== undefined) {
        node.changedTurn = Number.isFinite(Number(node.changedTurn))
          ? Math.max(0, Math.round(Number(node.changedTurn)))
          : undefined;
      }
    }
    if (!findMapNode(state.map, state.map.currentId)) {
      state.map.currentId = state.map.nodes[0].id;
    }
  }
  trimWorldStartDiscovery(state);
  mergeDefaultMapNodes(state);
  for (const node of state.map.nodes) normalizeMapPlaces(node);
  collapseSubordinateMapNodes(state);
  const currentNode = currentMapNode(state.map);
  const currentNodePlace = state.map.currentPlaceId
    ? findMapPlace(currentNode, state.map.currentPlaceId)
    : null;
  if (!currentNodePlace) state.map.currentPlaceId = null;
  else if (currentNode) state.location = `${currentNode.name} · ${currentNodePlace.name}`;

  if (!state.customSkills || typeof state.customSkills !== 'object' || Array.isArray(state.customSkills)) {
    state.customSkills = {};
  }
  if (!Array.isArray(state.skillHistory)) state.skillHistory = [];
  state.skillHistory = state.skillHistory
    .filter((entry) => entry && typeof entry.name === 'string')
    .slice(-60);

  player.sect = player.sect && typeof player.sect === 'object' ? player.sect : {};
  player.sect.name =
    typeof player.sect.name === 'string' ? player.sect.name.trim().slice(0, 24) : '';
  player.sect.contribution = Math.max(0, Math.round(Number(player.sect.contribution) || 0));
  player.sect.rank =
    typeof player.sect.rank === 'string' && player.sect.rank.trim()
      ? player.sect.rank.trim().slice(0, 16)
      : player.sect.name
        ? rankForContribution(player.sect.contribution)
        : '';
  player.sect.note =
    typeof player.sect.note === 'string' ? player.sect.note.slice(0, 160) : '';

  if (!Array.isArray(state.quests)) state.quests = [];
  state.quests = state.quests
    .filter((quest) => quest && typeof quest.title === 'string' && quest.title.trim())
    .slice(-80)
    .map((quest) => {
      const rewards = {};
      for (const [key, max] of [
        ['exp', 5000],
        ['stones', 5000],
        ['contribution', 500],
        ['reputation', 300]
      ]) {
        const value = Math.max(0, Math.min(max, Math.round(Number(quest.rewards?.[key]) || 0)));
        if (value) rewards[key] = value;
      }
      return {
        id: quest.id || uid('quest'),
        title: quest.title.trim().slice(0, 30),
        desc: typeof quest.desc === 'string' ? quest.desc.slice(0, 180) : '',
        kind: QUEST_KINDS[quest.kind] ? quest.kind : 'side',
        faction: typeof quest.faction === 'string' ? quest.faction.slice(0, 24) : '',
        status: QUEST_STATUS[quest.status] ? quest.status : 'active',
        objectives: Array.isArray(quest.objectives)
          ? quest.objectives
              .filter((item) => item && typeof item.text === 'string' && item.text.trim())
              .slice(0, 6)
              .map((item) => ({ text: item.text.trim().slice(0, 60), done: Boolean(item.done) }))
          : [],
        rewards,
        note: typeof quest.note === 'string' ? quest.note.slice(0, 160) : '',
        createdTurn: Math.max(0, Math.round(Number(quest.createdTurn) || 0)),
        updatedTurn: Math.max(0, Math.round(Number(quest.updatedTurn) || 0)),
        completedTurn:
          quest.completedTurn === null || quest.completedTurn === undefined
            ? null
            : Math.max(0, Math.round(Number(quest.completedTurn) || 0))
      };
    });

  if (!Array.isArray(state.factions)) state.factions = [];
  const factionMap = new Map();
  for (const raw of state.factions.slice(0, 40)) {
    const entry = sanitizeFaction(raw);
    if (!entry || factionMap.has(entry.name)) continue;
    factionMap.set(entry.name, {
      name: entry.name,
      type: entry.type || 'other',
      reputation: clampInt(entry.reputation ?? 0, -999, 999),
      note: entry.note || '',
      updatedTurn: Math.max(0, Math.round(Number(raw.updatedTurn) || 0))
    });
  }
  state.factions = [...factionMap.values()];
  if (player.sect.name && !factionMap.has(player.sect.name)) {
    state.factions.push({
      name: player.sect.name,
      type: 'sect',
      reputation: 0,
      note: player.sect.note || '',
      updatedTurn: 0
    });
  }

  if (!Array.isArray(state.timeline)) state.timeline = [];
  state.timeline = state.timeline
    .filter((entry) => entry && typeof entry.title === 'string' && entry.title.trim())
    .slice(-200)
    .map((entry) => ({
      id: entry.id || uid('timeline'),
      kind: entry.kind || 'event',
      title: entry.title.trim().slice(0, 40),
      text: typeof entry.text === 'string' ? entry.text.slice(0, 200) : '',
      turn: Math.max(0, Math.round(Number(entry.turn) || 0)),
      time: { year: 1, month: 1, day: 1, ...(entry.time || {}) },
      at: entry.at || new Date().toISOString()
    }));

  if (!Array.isArray(state.worldPulse)) state.worldPulse = [];
  state.worldPulse = state.worldPulse
    .filter((entry) => entry && typeof entry.text === 'string' && entry.text.trim())
    .slice(-30)
    .map((entry) => ({
      id: entry.id || uid('pulse'),
      kind: typeof entry.kind === 'string' && entry.kind ? entry.kind.slice(0, 16) : 'world',
      text: entry.text.trim().slice(0, 120),
      npc: typeof entry.npc === 'string' ? entry.npc.slice(0, 40) : '',
      location: typeof entry.location === 'string' ? entry.location.slice(0, 40) : '',
      turn: Math.max(0, Math.round(Number(entry.turn) || 0)),
      time: { year: 1, month: 1, day: 1, ...(entry.time || {}) },
      at: entry.at || new Date().toISOString()
    }));

  if (!Array.isArray(state.achievements)) state.achievements = [];
  state.achievements = state.achievements
    .filter((item) => item && typeof item.id === 'string' && item.id.trim())
    .slice(-60)
    .map((item) => ({
      id: item.id.trim().slice(0, 40),
      name: String(item.name || item.id).slice(0, 24),
      desc: String(item.desc || '').slice(0, 120),
      points: Math.max(0, Math.min(50, Math.round(Number(item.points) || 0))),
      turn: Math.max(0, Math.round(Number(item.turn) || 0)),
      at: item.at || new Date().toISOString()
    }));

  if (state.ending && typeof state.ending === 'object') {
    state.ending = {
      type: String(state.ending.type || 'lifespan').slice(0, 20),
      title: String(state.ending.title || '此局已终').slice(0, 24),
      text: String(state.ending.text || '').slice(0, 200),
      turn: Math.max(0, Math.round(Number(state.ending.turn) || 0)),
      legacyEarned: Math.max(0, Math.round(Number(state.ending.legacyEarned) || 0)),
      legacyTotal: Math.max(0, Math.round(Number(state.ending.legacyTotal) || 0))
    };
  } else {
    delete state.ending;
  }

  if (!state.sectBoard || typeof state.sectBoard !== 'object' || !Array.isArray(state.sectBoard.missions)) {
    state.sectBoard = { turn: -999, missions: [] };
  } else {
    state.sectBoard.turn = Math.max(-999, Math.round(Number(state.sectBoard.turn) || 0));
    state.sectBoard.missions = state.sectBoard.missions
      .filter((mission) => mission && typeof mission.boardId === 'string' && mission.title)
      .slice(0, 6)
      .map((mission) => ({
        boardId: mission.boardId.slice(0, 40),
        title: String(mission.title).slice(0, 30),
        desc: String(mission.desc || '').slice(0, 160),
        rank: Math.max(0, Math.min(5, Math.round(Number(mission.rank) || 0))),
        contribution: Math.max(0, Math.round(Number(mission.contribution) || 0)),
        stones: Math.max(0, Math.round(Number(mission.stones) || 0)),
        exp: Math.max(0, Math.round(Number(mission.exp) || 0))
      }));
  }

  if (!Array.isArray(state.visited)) state.visited = [];
  state.visited = [...new Set(state.visited.filter((id) => typeof id === 'string' && id.trim()))].slice(
    -100
  );
  if (!state.visited.length && state.map?.currentId) state.visited.push(state.map.currentId);

  if (state.dungeon && typeof state.dungeon === 'object' && Array.isArray(state.dungeon.floors)) {
    state.dungeon.floor = Math.max(0, Math.round(Number(state.dungeon.floor) || 0));
    state.dungeon.status = ['active', 'cleared', 'failed'].includes(state.dungeon.status)
      ? state.dungeon.status
      : 'active';
    state.dungeon.rewards = {
      stones: Math.max(0, Math.round(Number(state.dungeon.rewards?.stones) || 0)),
      exp: Math.max(0, Math.round(Number(state.dungeon.rewards?.exp) || 0)),
      items: Array.isArray(state.dungeon.rewards?.items)
        ? state.dungeon.rewards.items.filter((item) => typeof item === 'string').slice(0, 20)
        : []
    };
  } else if (state.dungeon !== undefined && state.dungeon !== null) {
    delete state.dungeon;
  }

  if (!state.flags.proficiencyZeroBaseline) {
    for (const id of ['talisman', 'alchemy', 'forge']) {
      if (player.proficiency[id] === 10) player.proficiency[id] = 0;
    }
    state.flags.proficiencyZeroBaseline = true;
  }

  if (!state.flags.autoSpeakersMigrated) {
    const counts = new Map();
    for (const message of state.history) {
      if (message.role !== 'assistant') continue;
      for (const { name, count } of extractSpeakerNames(message.content)) {
        counts.set(name, (counts.get(name) || 0) + count);
      }
    }
    let added = 0;
    for (const [name, count] of [...counts.entries()].sort((a, b) => b[1] - a[1])) {
      if (count < 2 || name === state.name) continue;
      if (state.npcs.some((npc) => npc.name === name)) continue;
      if (
        upsertNpc(state, {
          name,
          note: '剧情中已相识，并非初次见面',
          relationship: '陌生',
          affinity: 0
        })
      ) {
        added += 1;
      }
      if (added >= 12) break;
    }
    state.flags.autoSpeakersMigrated = true;
  }

  if (!state.flags.autoSkillsMigrated) {
    let added = 0;
    for (let index = 0; index < state.history.length && added < 3; index += 1) {
      const message = state.history[index];
      if (message.role !== 'assistant') continue;
      for (const name of extractLearnedSkills(message.content,state.name)) {
        if (added >= 3) break;
        if (state.player.skills.includes(name)) continue;
        if (SKILLS[name]) {
          state.player.skills.push(name);
          added += 1;
          continue;
        }
        if (state.customSkills[name]) continue;
        if (Object.keys(state.customSkills).length >= 120) break;
        const def = defaultSkillDefFromName(name, '剧情中研习有得，已能勉强施展。');
        if (!def) continue;
        state.customSkills[name] = def;
        state.player.skills.push(name);
        added += 1;
      }
    }
    state.flags.autoSkillsMigrated = true;
  }

  normalizeMemory(state);
  const backup = state.lastTurn;
  if (backup !== undefined) {
    const valid =
      backup &&
      typeof backup === 'object' &&
      backup.state &&
      typeof backup.state === 'object' &&
      typeof backup.userText === 'string';
    if (!valid) {
      delete state.lastTurn;
    } else {
      backup.turn = Math.max(0, Number(backup.turn) || 0);
    }
  }
  // 旧存档：正文已写到更高境界而数值没跟上时，按最近一段正文对齐一次
  const lastAssistant = [...state.history].reverse().find((message) => message?.role === 'assistant');
  if (lastAssistant?.content) syncRealmFromNarration(state, lastAssistant.content);
  return state;
}

function mergeItems(items) {
  const result = [];
  for (const item of items || []) {
    const id = typeof item === 'string' ? item : item?.id;
    const qty = Math.max(1, Math.round(Number(item?.qty) || 1));
    if (!id) continue;
    const found = result.find((entry) => entry.id === id);
    if (found) found.qty += qty;
    else result.push({ id, qty });
  }
  return result;
}

/**
 * 把同名的多堆物品并作一堆：模型常给同一物品换 id，避免越积越多。
 */
function mergeInventoryByName(state) {
  if (!Array.isArray(state.inventory) || !state.inventory.length) return;
  const byName = new Map();
  const kept = [];
  for (const entry of state.inventory) {
    const def = getItemDef(state, entry.id);
    // 同名本命法宝的温养进度按物品 ID 独立记录。
    if (def?.slot === 'natal') {
      kept.push(entry);
      continue;
    }
    const name = def?.name;
    if (!name) {
      kept.push(entry);
      continue;
    }
    const exist = byName.get(name);
    if (!exist) {
      byName.set(name, entry);
      kept.push(entry);
      continue;
    }
    exist.qty = Math.min(999, exist.qty + entry.qty);
    const equipment = state.player?.equipment;
    if (equipment) {
      for (const slot of ITEM_SLOTS) {
        if (equipment[slot] === entry.id) equipment[slot] = exist.id;
      }
    }
  }
  state.inventory = kept;
}

export function addItem(state, id, qty = 1) {
  const amount = Math.max(1, Math.round(Number(qty) || 1));
  const found = state.inventory.find((item) => item.id === id);
  if (found) found.qty += amount;
  else state.inventory.push({ id, qty: amount });
}

export function removeItem(state, id, qty = 1) {
  const amount = Math.max(1, Math.round(Number(qty) || 1));
  const found = state.inventory.find((item) => item.id === id);
  if (!found || found.qty < amount) return false;
  found.qty -= amount;
  if (found.qty <= 0) state.inventory = state.inventory.filter((item) => item.id !== id);
  return true;
}

export function countItem(state, id) {
  return state.inventory.find((item) => item.id === id)?.qty || 0;
}

export function inventoryList(state) {
  return state.inventory.map((item) => {
    const def = getItemDef(state, item.id) || {};
    return {
      ...item,
      name: def.name || item.id,
      desc: def.desc || '来路不明之物。',
      type: def.type || 'misc',
      kind: itemKindOf(def),
      value: def.value || 0,
      slot: def.slot || '',
      bonus: def.bonus || null,
      effect: def.effect || null,
      def
    };
  });
}

export function addTimeline(state, { kind = 'event', title, text = '' } = {}) {
  if (!state || !title) return null;
  if (!Array.isArray(state.timeline)) state.timeline = [];
  const entry = {
    id: uid('timeline'),
    kind: typeof kind === 'string' && kind ? kind : 'event',
    title: String(title).trim().slice(0, 40),
    text: String(text || '').trim().slice(0, 200),
    turn: Math.max(0, Number(state.turn) || 0),
    time: { year: 1, month: 1, day: 1, ...(state.time || {}) },
    at: new Date().toISOString()
  };
  state.timeline.push(entry);
  if (state.timeline.length > 200) {
    state.timeline.splice(0, state.timeline.length - 200);
  }
  return entry;
}

function ensureFaction(state, name, type = 'other') {
  if (!name) return null;
  if (!Array.isArray(state.factions)) state.factions = [];
  let faction = state.factions.find((item) => item.name === name);
  if (!faction) {
    faction = {
      name,
      type: FACTION_TYPES[type] ? type : 'other',
      reputation: 0,
      note: '',
      updatedTurn: state.turn || 0
    };
    state.factions.push(faction);
    if (state.factions.length > 40) state.factions.shift();
  }
  return faction;
}

function addSectContribution(state, amount) {
  const sect = state.player.sect;
  if (!sect?.name || !amount) return { actual: 0, rankChanged: false, rank: sect?.rank || '' };
  const before = sect.contribution || 0;
  sect.contribution = Math.max(0, before + Math.round(amount));
  const actual = sect.contribution - before;
  const rank = rankForContribution(sect.contribution);
  const rankChanged = Boolean(sect.rank) && sect.rank !== rank;
  sect.rank = rank;
  return { actual, before, after: sect.contribution, rank, rankChanged };
}

function grantQuestRewards(state, quest) {
  const rewards = quest.rewards || {};
  const events = [];
  if (rewards.exp) events.push(...gainExp(state, rewards.exp));
  if (rewards.stones) {
    state.player.stones += Math.round(rewards.stones);
    events.push(`灵石 +${rewards.stones}`);
  }
  if (rewards.contribution) {
    const result = addSectContribution(state, rewards.contribution);
    if (result.actual) events.push(`门派贡献 ${signed(result.actual)}`);
    if (result.rankChanged) {
      addTimeline(state, {
        kind: 'sect',
        title: `晋升${result.rank}`,
        text: `${state.player.sect.name}贡献已达 ${result.after}。`
      });
    }
  }
  if (rewards.reputation) {
    state.player.reputation = clampInt(state.player.reputation + rewards.reputation, -999, 999);
    if (quest.faction) {
      const faction = ensureFaction(state, quest.faction);
      faction.reputation = clampInt(faction.reputation + rewards.reputation, -999, 999);
      faction.updatedTurn = state.turn || 0;
    }
    events.push(`声望 ${signed(rewards.reputation)}`);
  }
  return events;
}

export function upsertQuest(state, raw) {
  const input = sanitizeQuest(raw);
  if (!input) return null;
  if (!Array.isArray(state.quests)) state.quests = [];
  let quest = state.quests.find(
    (item) => (input.id && item.id === input.id) || item.title === input.title
  );
  let created = false;
  let previousStatus = quest?.status || '';
  if (!quest) {
    quest = {
      id: uid('quest'),
      title: input.title,
      desc: input.desc || '',
      kind: input.kind || 'side',
      faction: input.faction || '',
      status: input.status || 'active',
      objectives: input.objectives || [],
      rewards: input.rewards || {},
      note: input.note || '',
      createdTurn: Math.max(0, Number(state.turn) || 0),
      updatedTurn: Math.max(0, Number(state.turn) || 0),
      completedTurn: null
    };
    state.quests.push(quest);
    if (state.quests.length > 80) state.quests.shift();
    created = true;
    addTimeline(state, {
      kind: 'quest',
      title: `接取任务「${quest.title}」`,
      text: quest.desc || ''
    });
    addLog(state, 'quest', `接取任务「${quest.title}」。`);
  } else {
    if (input.desc) quest.desc = input.desc;
    if (input.kind) quest.kind = input.kind;
    if (input.faction) quest.faction = input.faction;
    if (input.note) quest.note = input.note;
    if (input.rewards) quest.rewards = { ...(quest.rewards || {}), ...input.rewards };
    if (input.objectives) {
      for (const item of input.objectives) {
        const found = (quest.objectives || []).find((entry) => entry.text === item.text);
        if (found) found.done = found.done || item.done;
        else quest.objectives.push({ ...item });
      }
    }
    if (input.status) quest.status = input.status;
    quest.updatedTurn = Math.max(0, Number(state.turn) || 0);
  }

  if (quest.status === 'done') {
    for (const objective of quest.objectives || []) objective.done = true;
  }
  const statusChanged = quest.status !== previousStatus;
  const events = [];
  if (quest.status === 'done' && statusChanged && !quest.completedTurn) {
    quest.completedTurn = Math.max(0, Number(state.turn) || 0);
    events.push(...grantQuestRewards(state, quest));
    const rewardText = events.length ? `：${events.join('、')}` : '';
    addTimeline(state, {
      kind: 'quest',
      title: `完成任务「${quest.title}」`,
      text: quest.desc || ''
    });
    addLog(state, 'quest', `完成任务「${quest.title}」${rewardText}。`);
  } else if (quest.status === 'failed' && statusChanged) {
    addTimeline(state, {
      kind: 'quest',
      title: `任务失败「${quest.title}」`,
      text: quest.note || quest.desc || ''
    });
    addLog(state, 'danger', `任务失败「${quest.title}」。`);
  }

  return { quest, created, statusChanged, events };
}

export function upsertSect(state, raw) {
  const input = sanitizeSect(raw);
  if (!input) return null;
  if (!state.player.sect) {
    state.player.sect = { name: '', contribution: 0, rank: '', note: '' };
  }
  const sect = state.player.sect;
  if (input.name) sect.name = input.name;
  if (input.note) sect.note = input.note;
  const before = sect.contribution || 0;
  if (input.contribution) {
    sect.contribution = Math.max(0, before + input.contribution);
  }
  const previousRank = sect.rank;
  if (input.rank) sect.rank = input.rank;
  else if (sect.name) sect.rank = rankForContribution(sect.contribution);
  const actual = (sect.contribution || 0) - before;
  const rankChanged = Boolean(previousRank) && previousRank !== sect.rank;
  if (sect.name) {
    const faction = ensureFaction(state, sect.name, 'sect');
    faction.type = 'sect';
    if (input.note) faction.note = input.note;
    faction.updatedTurn = Math.max(0, Number(state.turn) || 0);
  }
  if (actual) {
    addTimeline(state, {
      kind: 'sect',
      title: `门派贡献 ${signed(actual)}`,
      text: `${sect.name || '门派'}，现有贡献 ${sect.contribution}。`
    });
    addLog(state, 'quest', `${sect.name || '门派'}贡献 ${signed(actual)}，现有 ${sect.contribution}。`);
  }
  if (rankChanged) {
    addTimeline(state, {
      kind: 'sect',
      title: `晋升${sect.rank}`,
      text: `${sect.name || '门派'}贡献已达 ${sect.contribution}。`
    });
  }
  return { sect, actual, rankChanged, previousRank };
}

export function upsertFaction(state, raw) {
  const input = sanitizeFaction(raw);
  if (!input) return null;
  if (!Array.isArray(state.factions)) state.factions = [];
  let faction = state.factions.find((item) => item.name === input.name);
  let created = false;
  if (!faction) {
    faction = {
      name: input.name,
      type: input.type || 'other',
      reputation: 0,
      note: '',
      updatedTurn: Math.max(0, Number(state.turn) || 0)
    };
    state.factions.push(faction);
    if (state.factions.length > 40) state.factions.shift();
    created = true;
  }
  if (input.type) faction.type = input.type;
  if (input.note) faction.note = input.note;
  const before = faction.reputation || 0;
  if (input.reputation) {
    faction.reputation = clampInt(before + input.reputation, -999, 999);
  }
  faction.updatedTurn = Math.max(0, Number(state.turn) || 0);
  const actual = (faction.reputation || 0) - before;
  if (actual) {
    addTimeline(state, {
      kind: 'faction',
      title: `与${faction.name}声望 ${signed(actual)}`,
      text: `现有声望 ${faction.reputation}。`
    });
    addLog(state, 'quest', `与${faction.name}声望 ${signed(actual)}，现有 ${faction.reputation}。`);
  }
  return { faction, created, delta: actual };
}

export function addLog(state, type, text, meta = {}) {
  state.log.unshift({
    id: uid('log'),
    type,
    text,
    meta,
    turn: state.turn,
    at: new Date().toISOString()
  });
  if (state.log.length > 240) state.log.length = 240;
}

export function touch(state) {
  state.updatedAt = new Date().toISOString();
}

export function spendStamina(state, amount) {
  const player = state.player;
  const cost = Math.max(0, Math.round(Number(amount) || 0));
  if (!cost) return 0;
  const before = staminaOf(player);
  player.stamina = Math.max(0, before - cost);
  return before - player.stamina;
}

export function restoreStamina(state, amount) {
  const player = state.player;
  const gain = Math.max(0, Math.round(Number(amount) || 0));
  if (!gain) return 0;
  const before = staminaOf(player);
  player.stamina = Math.min(STAMINA_MAX, before + gain);
  return player.stamina - before;
}

export function gainExp(state, amount) {
  const player = state.player;
  const root = ROOTS.find((item) => item.id === player.roots) || ROOTS[2];
  const tired = staminaOf(player) < 20;
  const gained = Math.round(
    (Number(amount) || 0) * (root.exp || 1) * (tired ? 0.6 : 1)
  );
  const events = [];
  if (gained <= 0) return events;
  if (player.mortal) {
    player.mortal = false;
    player.lifespan = Math.max(player.lifespan, REALMS[player.realm]?.lifespan || 100);
    events.push('引气入体，正式踏入修行。');
  }
  const wasReady = isReadyToBreakthrough(player);
  player.exp += gained;
  events.push(`修为 +${gained}`);

  let guard = 0;
  while (guard < 30) {
    guard += 1;
    const need = stageNeed(player);
    if (player.exp < need) break;
    if (player.stage < maxStageOf(player.realm)) {
      player.exp -= need;
      player.stage += 1;
      player.rngSeed = ((player.rngSeed || 1) + 1) >>> 0;
      advanceCombat(player, createRng(player.rngSeed));
      player.hp = Math.min(maxHp(player, state), player.hp + Math.round(maxHp(player, state) * 0.2));
      player.spirit = Math.min(
        maxSpirit(player, state),
        player.spirit + Math.round(maxSpirit(player, state) * 0.2)
      );
      events.push(`修为精进，晋入${realmTitle(player)}（诸项属性随境界增长）`);
    } else {
      player.exp = need;
      if (!wasReady) events.push('修为已至圆满，可尝试突破');
      break;
    }
  }
  return events;
}

const REALM_MENTION =
  /(炼气|练气|筑基|结丹|金丹|元婴|化神|炼虚|合体|大乘|渡劫)[期境]?(大圆满|初期|中期|后期|十三层|十二层|十一层|十层|九层|八层|七层|六层|五层|四层|三层|二层|一层)/g;

const REALM_ADVANCE_HINTS = [
  '晋入',
  '晋阶',
  '晋升',
  '进阶',
  '进境',
  '突破至',
  '踏入',
  '步入',
  '迈入',
  '臻至',
  '已至',
  '已达',
  '已是',
  '已到',
  '修为至',
  '修为已',
  '修为到',
  '结成金丹'
];

const REALM_MENTION_BLOCKS = [
  '未',
  '没有',
  '不到',
  '未到',
  '差',
  '若',
  '待',
  '等到',
  '将',
  '即将',
  '欲',
  '试图',
  '尝试',
  '距',
  '冲击',
  '期望',
  '盼'
];

function realmIndexOf(name) {
  if (name === '练气') return 0;
  if (name === '金丹') return 2;
  const index = REALMS.findIndex((realm) => realm.name === name);
  return Math.max(0, index);
}

function stageIndexOf(name) {
  const layer = REALMS[0].stageNames.indexOf(name);
  if (layer >= 0) return layer;
  return Math.max(0, ['初期', '中期', '后期', '大圆满'].indexOf(name));
}

/** 判断这条境界描述是否在讲主角自身的进境，而非旁人或假设。 */
function isAdvanceMention(text, start, length) {
  const before = text.slice(Math.max(0, start - 16), start);
  if (REALM_MENTION_BLOCKS.some((word) => before.includes(word))) return false;
  if (REALM_ADVANCE_HINTS.some((word) => before.includes(word))) return true;
  const lineStart = text.lastIndexOf('\n', start) + 1;
  const lineEnd = text.indexOf('\n', start + length);
  const line = text
    .slice(lineStart, lineEnd === -1 ? text.length : lineEnd)
    .replace(/[\s。！？；、，,.!?;:：""''「」『』【】（）()—…·]+/g, '');
  return line === text.slice(start, start + length).replace(/\s+/g, '');
}

/**
 * 从叙事文本里识别境界提升（如「炼气三层」），只升不降。
 */
export function syncRealmFromNarration(state, text) {
  const player = state?.player;
  if (!player || typeof text !== 'string' || !text) return [];
  let best = null;
  REALM_MENTION.lastIndex = 0;
  let matched = REALM_MENTION.exec(text);
  while (matched) {
    const realm = realmIndexOf(matched[1]);
    const stage = stageIndexOf(matched[2]);
    const isLayer = REALMS[0].stageNames.includes(matched[2]);
    if (!(isLayer && realm !== 0) && isAdvanceMention(text, matched.index, matched[0].length)) {
      if (!best || realm > best.realm || (realm === best.realm && stage > best.stage)) {
        best = { realm, stage };
      }
    }
    matched = REALM_MENTION.exec(text);
  }
  if (!best) return [];
  if (player.mortal && best.realm === 0 && best.stage === 0) {
    // 凡人首次引气入体：炼气一层与当前层级相同，也要摘掉凡人标记
    player.mortal = false;
    player.lifespan = Math.max(player.lifespan, startRealmLifespan(0, 0));
    return ['引气入体，正式踏入炼气期一层。'];
  }
  player.mortal = false;
  const currentRealm = Number(player.realm) || 0;
  const currentStage = Number(player.stage) || 0;
  if (best.realm < currentRealm) return [];
  if (best.realm === currentRealm && best.stage <= currentStage) return [];

  const before = realmTitle(player);
  if (best.realm > currentRealm) {
    player.realm = best.realm;
    player.stage = clampInt(best.stage, 0, maxStageOf(best.realm));
    player.exp = 0;
    player.lifespan = Math.max(player.age + 1, REALMS[best.realm].lifespan);
    player.rngSeed = ((player.rngSeed || 1) + 1) >>> 0;
    const rng = createRng(player.rngSeed);
    for (let step = 0; step <= player.stage; step += 1) advanceCombat(player, rng);
    player.hp = maxHp(player, state);
    player.spirit = maxSpirit(player, state);
  } else {
    player.rngSeed = ((player.rngSeed || 1) + 1) >>> 0;
    const rng = createRng(player.rngSeed);
    while (player.stage < best.stage) {
      player.stage += 1;
      advanceCombat(player, rng);
    }
    player.hp = Math.min(
      maxHp(player, state),
      player.hp + Math.round(maxHp(player, state) * 0.2 * Math.max(1, best.stage - currentStage))
    );
    player.spirit = Math.min(
      maxSpirit(player, state),
      player.spirit +
        Math.round(maxSpirit(player, state) * 0.2 * Math.max(1, best.stage - currentStage))
    );
  }
  return [`修为精进，晋入${realmTitle(player)}（原${before}）`];
}

export function advanceTime(state, days, { onRoad = false } = {}) {
  const totalDays = clampInt(days, 0, 365);
  if (totalDays <= 0) return [];
  const events = [];
  const player = state.player;
  const roll = addDays(state.time, totalDays);
  if (state.player.pillToxicity) state.player.pillToxicity = Math.max(0,state.player.pillToxicity - totalDays*5);
  for (const weather of advanceWeather(state, totalDays)) {
    addLog(state, 'world', `天色转${weather.name}。${weather.desc}`);
    events.push(`天气转${weather.name}`);
  }

  if (!state.flags?.dead && !state.flags?.ascended) {
    const hpMax = maxHp(player, state);
    const spiritMax = maxSpirit(player, state);
    const hpGain = Math.round(hpMax * 0.03 * totalDays);
    const spiritGain = Math.round(spiritMax * 0.03 * totalDays);
    const hpBefore = player.hp;
    const spiritBefore = player.spirit;
    player.hp = Math.min(hpMax, player.hp + hpGain);
    player.spirit = Math.min(spiritMax, player.spirit + spiritGain);
    if (player.hp > hpBefore || player.spirit > spiritBefore) {
      events.push(`静养 ${totalDays} 日，气血与灵力有所恢复。`);
    }
    if (!onRoad) restoreStamina(state, totalDays * 10);
  }

  if (roll.seasonChanged) {
    const text = `时节流转，已是${formatDate(state.time)}，入${roll.season}季。`;
    addLog(state, 'world', text);
    addTimeline(state, { kind: 'world', title: `入${roll.season}季`, text });
    events.push(`时节入${roll.season}`);
  }

  if (roll.years > 0) {
    player.age += roll.years;
    events.push(`光阴流转，你已 ${player.age} 岁`);
    if (player.age >= player.lifespan && !state.flags.dead) {
      state.flags.dead = true;
      addLog(state, 'danger', '寿元已尽，你的意识沉入无边黑暗……');
      events.push('寿元已尽');
    }
  }
  return events;
}

/** 推进时辰（小时），跨日时再走按天结算。 */
export function advanceHours(state, hours) {
  const total = clampInt(hours, 0, 240);
  if (total <= 0) return [];
  const time = state.time;
  time.hour = Number.isFinite(Number(time.hour)) ? clampInt(time.hour, 0, 23) : 8;
  const next = time.hour + total;
  const days = Math.floor(next / 24);
  time.hour = next % 24;
  if (days <= 0) {
    restoreStamina(state, Math.max(0, Math.round(total / 3)));
    return [];
  }
  return advanceTime(state, days);
}

export function herbYield(def) {
  if (def?.subtype !== 'herb' || def.kind !== 'material') return 0;
  return 1 + [100, 500, 1000].filter(years => def.years >= years).length;
}

// 由玩家主动炮制，避免普通丹方自动消耗珍稀药材。
export function processHerb(state,id) {
  const def = getItemDef(state,id);
  const qty = herbYield(def);
  if (!qty || !removeItem(state,id,1)) return {ok:false,message:'没有可炮制的灵草。'};
  addItem(state,'spirit_herb',qty);
  const message = '炮制' + def.name + '一株，折合凝露草×' + qty + '，可用于炼制。';
  addLog(state,'story',message);
  return {ok:true,message};
}

export function useItem(state, id) {
  const def = getItemDef(state, id);
  if (!def) return { ok: false, message: '此物来历不明，无法使用。' };
  if (countItem(state, id) <= 0) return { ok: false, message: `你身上没有${def.name}。` };
  const kind = itemKindOf(def);
  if (kind === 'material') {
    return { ok: false, message: `${def.name}是炼制材料，需在炼丹或炼器中取用。` };
  }
  if (kind === 'equipment') {
    return { ok: false, message: `${def.name}需先装备，方可发挥效用。` };
  }
  const heal = Number(def.effect?.heal ?? (def.type === 'heal' ? def.value : 0));
  const spirit = Number(def.effect?.spirit ?? (def.type === 'spirit' ? def.value : 0));
  if (heal > 0 || spirit > 0) {
    const p = state.player;
    const rate = healingMultiplier(state) * (def.toxicity ? pillFactor(p) : 1);
    const gains = [];
    for (const [key,base,limit,label] of [['hp',heal,maxHp(p,state),'气血'],['spirit',spirit,maxSpirit(p,state),'灵力']]) {
      if (!(base > 0) || p[key] >= limit) continue;
      const gain = Math.min(limit-p[key], Math.max(1,Math.round(base*rate)));
      p[key] += gain;
      gains.push(label + '恢复 ' + gain + ' 点');
    }
    if (!gains.length) return {ok:false,message:'无需服用，药物已保留。'};
    removeItem(state,id,1);
    takePill(p,def);
    return {ok:true,message:'服下' + def.name + '，' + gains.join('，') + (def.toxicity ? '，丹毒升至 ' + p.pillToxicity : '') + '。'};
  }
  if (def.type === 'sell') {
    removeItem(state, id, 1);
    state.player.stones += Math.max(1, Math.round(Number(def.value) || 0));
    return { ok: true, message: `将${def.name}卖掉，得 ${def.value || 0} 枚下品灵石。` };
  }
  if (def.type === 'breakthrough' || def.effect?.breakthrough) {
    return { ok: false, message: `${def.name}需在突破时服用。` };
  }
  return { ok: false, message: `${def.name}需在战斗中使用。` };
}

export function equipItem(state, id) {
  const def = getItemDef(state, id);
  if (!def) return { ok: false, message: '此物来历不明，无法装备。' };
  if (itemKindOf(def) !== 'equipment' || !ITEM_SLOTS.includes(def.slot)) {
    return { ok: false, message: `${def.name}并非可装备之物。` };
  }
  if (countItem(state, id) <= 0) return { ok: false, message: `你身上没有${def.name}。` };
  if (!state.player.equipment) {
    state.player.equipment = Object.fromEntries(ITEM_SLOTS.map((slot) => [slot, null]));
  }
  const current = state.player.equipment[def.slot];
  if (current === id) return { ok: false, message: `${def.name}已装备。` };
  const replaced = current ? getItemDef(state, current) : null;
  const capacity = equipmentCapacity(state.player);
  const currentLoad = equipmentLoad(state.player, state);
  const nextLoad = currentLoad - equipmentCost(replaced) + equipmentCost(def);
  if (nextLoad > capacity) {
    const available = capacity - (currentLoad - equipmentCost(replaced));
    return {
      ok: false,
      message: `神识不足，驾驭${def.name}需 ${equipmentCost(def)} 点，当前仅余 ${Math.max(
        0,
        available
      )} 点。`
    };
  }
  if (current) addItem(state, current, 1);
  removeItem(state, id, 1);
  state.player.equipment[def.slot] = id;
  state.player.hp = Math.min(state.player.hp, maxHp(state.player, state));
  state.player.spirit = Math.min(state.player.spirit, maxSpirit(state.player, state));
  return {
    ok: true,
    message: replaced
      ? `你换上${def.name}，将${replaced.name}收回储物袋。`
      : `你装备了${def.name}。`,
    slot: def.slot,
    replacedId: replaced?.id || ''
  };
}

/**
 * 为每个栏位挑选并装备背包中评分最高的装备，返回换装结果。
 */
export function autoEquipBest(state) {
  const changes = [];
  if (!state?.player) return { ok: false, messages: changes };
  const candidates = [];
  for (const slot of ITEM_SLOTS) {
    const current = getItemDef(state, state.player.equipment?.[slot]);
    const currentScore = equipmentScore(current);
    let best = null;
    for (const entry of state.inventory || []) {
      if ((entry.qty || 0) <= 0) continue;
      const def = getItemDef(state, entry.id);
      if (itemKindOf(def) !== 'equipment' || def.slot !== slot) continue;
      const score = equipmentScore(def);
      if (!best || score > best.score) best = { id: entry.id, def, score };
    }
    if (!best || best.score <= currentScore) continue;
    const gain = best.score - currentScore;
    candidates.push({
      id: best.id,
      gain,
      efficiency: gain / Math.max(1, equipmentCost(best.def))
    });
  }
  candidates.sort((a, b) => b.efficiency - a.efficiency || b.gain - a.gain);
  for (const candidate of candidates) {
    const result = equipItem(state, candidate.id);
    if (result.ok) changes.push(result.message);
  }
  return { ok: changes.length > 0, messages: changes };
}

export function unequipItem(state, slot) {
  if (!ITEM_SLOTS.includes(slot)) return { ok: false, message: '该处并无装备。' };
  const id = state.player.equipment?.[slot];
  const def = getItemDef(state, id);
  if (!id || !def) return { ok: false, message: '该处并无装备。' };
  state.player.equipment[slot] = null;
  addItem(state, id, 1);
  state.player.hp = Math.min(state.player.hp, maxHp(state.player, state));
  state.player.spirit = Math.min(state.player.spirit, maxSpirit(state.player, state));
  return { ok: true, message: `你卸下了${def.name}。` };
}

export function addSkill(state, name) {
  if (!name || state.player.skills.includes(name)) return false;
  state.player.skills.push(name);
  if (state.player.skillStudy) delete state.player.skillStudy[name];
  return true;
}

export function diffSkillDefs(before, after) {
  const changes = [];
  const add = (field, from, to) => {
    if (JSON.stringify(from) !== JSON.stringify(to)) changes.push({ field, from, to });
  };
  add('element', before?.element, after?.element);
  add('cost', before?.active?.cost, after?.active?.cost);
  add('power', before?.active?.power, after?.active?.power);
  add('visual', before?.visual, after?.visual);
  for (const key of ['circle', 'path', 'residue', 'accent']) {
    add(key, before?.choreography?.[key], after?.choreography?.[key]);
  }
  add('preset', before?.effect?.preset, after?.effect?.preset);
  add('projectile', before?.effect?.projectile, after?.effect?.projectile);
  add('color', before?.effect?.color, after?.effect?.color);
  add('desc', before?.desc, after?.desc);
  return changes;
}

export function recordSkillHistory(state, action, name, def, changes = []) {
  if (!Array.isArray(state.skillHistory)) state.skillHistory = [];
  let snapshot = null;
  try {
    snapshot = def ? JSON.parse(JSON.stringify(def)) : null;
  } catch {
    snapshot = null;
  }
  state.skillHistory.push({
    action,
    name,
    def: snapshot,
    changes,
    at: { ...state.time },
    turn: state.turn
  });
  if (state.skillHistory.length > 60) {
    state.skillHistory.splice(0, state.skillHistory.length - 60);
  }
}

export function upsertNpc(state, npc) {
  if (!npc?.name) return false;
  const name = String(npc.name).trim().slice(0, 40);
  if (!name) return false;
  const found = state.npcs.find((item) => item.name === name);
  if (found) {
    for (const key of NPC_FIELDS) {
      if (['skills', 'traits', 'life'].includes(key)) continue;
      if (npc[key] === undefined || npc[key] === '') continue;
      found[key] = key === 'age' ? Math.round(Number(npc.age)) : npc[key];
    }
    // 人物会自己长进：新本领并入旧本领，同名以新数据覆盖
    if (npc.skills !== undefined) found.skills = mergeNpcSkills(found.skills, npc.skills);
    if (npc.traits !== undefined) {
      const merged = [
        ...normalizeNpcTraits(found.traits),
        ...normalizeNpcTraits(Array.isArray(npc.traits) ? npc.traits : [])
      ];
      found.traits = [...new Set(merged)].slice(0, 3);
    }
    if (npc.life && typeof npc.life === 'object') {
      found.life = normalizeNpcLife({ ...found.life, ...npc.life });
    }
    Object.assign(found, normalizeNpcProfile(found));
    if (npc.affinity !== undefined) {
      found.affinity = normalizeAffinity(npc.affinity);
      if (npc.relationship === undefined) {
        found.relationship = relationForAffinity(found.affinity, found.relationship);
      }
    } else if (npc.relationship !== undefined) {
      found.affinity = affinityForRelation(npc.relationship);
    }
    if (npcRelationKind(found.relationship) === 'bad') found.companion = false;
    if (found.companion && state.location) found.location = state.location;
    found.updatedAt = new Date().toISOString();
    found.updatedTurn = state.turn;
    return true;
  }
  if (state.npcs.length >= 60) return false;
  const next = {
    id: uid('npc'),
    name,
    firstMetTurn: state.turn,
    updatedTurn: state.turn,
    updatedAt: new Date().toISOString()
  };
  for (const key of NPC_FIELDS) {
    if (['skills', 'traits', 'life'].includes(key)) continue;
    if (npc[key] === undefined || npc[key] === '') continue;
    next[key] = key === 'age' ? Math.round(Number(npc.age)) : npc[key];
  }
  next.skills = normalizeNpcSkills(npc.skills);
  next.traits = normalizeNpcTraits(npc.traits);
  // 首次登场的人物才补默认命格与本领；已收录的人物读档时一律不补
  if (!next.skills.length) next.skills = autoNpcSkills(next);
  if (!next.traits.length) next.traits = autoNpcTraits(next);
  next.life = normalizeNpcLife(npc.life);
  Object.assign(next, normalizeNpcProfile(next));
  next.affinity =
    npc.affinity !== undefined ? normalizeAffinity(npc.affinity) : affinityForRelation(next.relationship);
  next.companion = false;
  state.npcs.push(next);
  return true;
}

/**
 * 收录或更新灵兽/傀儡。返回 { beast, created, statusChanged, previousStatus }。
 */
export function upsertBeast(state, raw) {
  if (!state || !raw) return null;
  if (!Array.isArray(state.beasts)) state.beasts = [];
  const name = String(raw.name || '').trim().slice(0, 40);
  if (!name) return null;
  const found = state.beasts.find((item) => item.name === name);
  if (found) {
    const previousStatus = found.status;
    const next = sanitizeBeast(raw, found);
    if (!next) return null;
    Object.assign(found, next, { updatedTurn: state.turn });
    if (found.status === 'bonded' && state.location) found.location = state.location;
    return {
      beast: found,
      created: false,
      statusChanged: found.status !== previousStatus,
      previousStatus
    };
  }
  if (state.beasts.length >= 40) return null;
  const beast = sanitizeBeast(raw);
  if (!beast) return null;
  const entry = {
    ...beast,
    id: uid('beast'),
    firstMetTurn: state.turn,
    updatedTurn: state.turn
  };
  state.beasts.push(entry);
  return { beast: entry, created: true, statusChanged: true, previousStatus: null };
}

export function removeBeast(state, idOrName) {
  if (!state || !Array.isArray(state.beasts)) return null;
  const index = state.beasts.findIndex(
    (item) => item.id === idOrName || item.name === idOrName
  );
  if (index < 0) return null;
  return state.beasts.splice(index, 1)[0] || null;
}

const SUB_LOCATION_SUFFIX = /(峰|山|岭|崖|谷|泉|潭|涧|洞)$/;
const SUB_LOCATION_PLACE_TYPES = {
  sect: 'courtyard',
  town: 'shop',
  market: 'shop',
  wilds: 'wild',
  secret: 'cave',
  ruin: 'wild'
};

/**
 * AI 动态新增、却实际隶属某宗门的从属地点（如剑鸣峰）会收进宗门的内部地点，
 * 避免它与宗门并列为顶层地点。只处理 mapAdd 生成的节点，不改世界地图。
 */
export function collapseSubordinateMapNodes(state) {
  const map = state?.map;
  if (!map || !Array.isArray(map.nodes) || map.nodes.length < 2) return;
  let collapsed = true;
  while (collapsed) {
    collapsed = false;
    for (const node of [...map.nodes]) {
      if (!node || !String(node.id || '').startsWith('map_')) continue;
      if (!SUB_LOCATION_SUFFIX.test(String(node.name || ''))) continue;
      const linked = (node.links || [])
        .filter((id) => id !== node.id)
        .map((id) => findMapNode(map, id))
        .filter(Boolean);
      const parents = linked.filter((item) => item.type === 'sect');
      if (parents.length !== 1) continue;
      const parent = parents[0];
      if (!Array.isArray(parent.links) || !parent.links.includes(node.id)) continue;
      if (!Array.isArray(parent.places)) normalizeMapPlaces(parent);
      if (parent.places.some((place) => place.name === node.name)) continue;
      if (parent.places.length >= 12) continue;

      parent.places.push({
        id: `${node.id}_place`,
        name: node.name,
        type: SUB_LOCATION_PLACE_TYPES[node.type] || 'hall',
        desc: String(node.desc || '').slice(0, 120),
        discovered: node.discovered !== false
      });
      parent.discovered = true;
      parent.links = parent.links.filter((id) => id !== node.id);

      for (const other of map.nodes) {
        if (!other || other === node || other === parent) continue;
        if (!Array.isArray(other.links) || !other.links.includes(node.id)) continue;
        other.links = other.links.filter((id) => id !== node.id);
        if (!other.links.includes(parent.id)) other.links.push(parent.id);
      }
      for (const linkId of node.links || []) {
        if (linkId === parent.id || linkId === node.id) continue;
        const target = findMapNode(map, linkId);
        if (!target || target === node) continue;
        if (!parent.links.includes(target.id)) parent.links.push(target.id);
        if (!Array.isArray(target.links)) target.links = [];
        if (!target.links.includes(parent.id)) target.links.push(parent.id);
      }

      map.nodes = map.nodes.filter((item) => item !== node);
      if (map.currentId === node.id) {
        map.currentId = parent.id;
        map.currentPlaceId = `${node.id}_place`;
        state.location = `${parent.name} · ${node.name}`;
      }
      if (Array.isArray(state.visited)) {
        const seen = new Set();
        state.visited = state.visited
          .map((id) => (id === node.id ? parent.id : id))
          .filter((id) => {
            if (!id || seen.has(id)) return false;
            seen.add(id);
            return true;
          });
      }
      collapsed = true;
      break;
    }
  }
}

function addMapNodes(state, list) {
  const changes = [];
  const map = state.map;
  const current = currentMapNode(map);
  for (const item of list || []) {
    if (!item?.name || findMapNode(map, item.name)) continue;
    const id = `map_${state.turn}_${map.nodes.length}`;
    const links = [];
    for (const key of item.links || []) {
      const linked = findMapNode(map, key);
      if (linked && linked.id !== id && !links.includes(linked.id)) links.push(linked.id);
    }
    if (!links.length && current) links.push(current.id);
    const anchor = links.length ? findMapNode(map, links[0]) : current;
    const offset = ((map.nodes.length % 4) - 1.5) * 7;
    const hasX = Number.isFinite(Number(item.x));
    const hasY = Number.isFinite(Number(item.y));
    const node = {
      id,
      name: String(item.name).slice(0, 40),
      type: MAP_TYPES[item.type] ? item.type : 'wilds',
      desc: String(item.desc || '方才显露的一处所在。').slice(0, 200),
      danger: clampInt(item.danger ?? 1, 0, 5),
      status: 'normal',
      discovered: true,
      changedTurn: state.turn,
      x: hasX ? clamp(Number(item.x), 5, 95) : clamp((anchor?.x ?? 50) + offset, 5, 95),
      y: hasY ? clamp(Number(item.y), 5, 95) : clamp((anchor?.y ?? 50) + offset, 5, 95),
      links
    };
    normalizeMapPlaces(node);
    map.nodes.push(node);
    for (const linkId of links) {
      const linked = findMapNode(map, linkId);
      if (linked && !linked.links.includes(id)) linked.links.push(id);
    }
    changes.push(`舆图新增「${node.name}」`);
  }
  return changes;
}

function updateMapNodes(state, list) {
  const changes = [];
  const map = state.map;
  for (const item of list || []) {
    const node = findMapNode(map, item?.target);
    if (!node) continue;
    let touched = false;
    if (item.name && item.name !== node.name && !findMapNode(map, item.name)) {
      node.name = String(item.name).slice(0, 40);
      if (state.map.currentId === node.id) {
        const place = state.map.currentPlaceId
          ? findMapPlace(node, state.map.currentPlaceId)
          : null;
        state.location = place ? `${node.name} · ${place.name}` : node.name;
        syncCompanionLocations(state);
      }
      touched = true;
    }
    if (item.desc && item.desc !== node.desc) {
      node.desc = String(item.desc).slice(0, 200);
      touched = true;
    }
    if (Number.isFinite(item.danger) && item.danger !== node.danger) {
      node.danger = clampInt(item.danger, 0, 5);
      touched = true;
    }
    if (MAP_STATUS[item.status] && item.status !== node.status) {
      node.status = item.status;
      touched = true;
    }
    for (const key of item.links || []) {
      const linked = findMapNode(map, key);
      if (!linked || linked.id === node.id) continue;
      let linkedChanged = false;
      if (!node.links.includes(linked.id)) {
        node.links.push(linked.id);
        touched = true;
        linkedChanged = true;
      }
      if (!linked.links.includes(node.id)) {
        linked.links.push(node.id);
        linked.changedTurn = state.turn;
        linkedChanged = true;
      }
      if (linkedChanged) changes.push(`舆图连通「${node.name}」与「${linked.name}」`);
    }
    for (const key of item.unlink || []) {
      const linked = findMapNode(map, key);
      if (!linked || linked.id === node.id) continue;
      const had = node.links.includes(linked.id) || linked.links.includes(node.id);
      node.links = node.links.filter((id) => id !== linked.id);
      linked.links = linked.links.filter((id) => id !== node.id);
      if (had) {
        touched = true;
        linked.changedTurn = state.turn;
        changes.push(`舆图阻断「${node.name}」与「${linked.name}」`);
      }
    }
    if (touched) {
      node.changedTurn = state.turn;
      changes.push(`舆图变化「${node.name}」`);
    }
  }
  return changes;
}

function discoverMapNodes(state, list) {
  const changes = [];
  for (const key of list || []) {
    const node = findMapNode(state.map, key);
    if (!node || node.discovered !== false) continue;
    node.discovered = true;
    node.changedTurn = state.turn;
    changes.push(`舆图发现「${node.name}」`);
  }
  return changes;
}

function addMapPlaces(state, entries) {
  const changes = [];
  for (const entry of entries || []) {
    const node = findMapNode(state.map, entry?.node);
    if (!node) continue;
    if (!Array.isArray(node.places)) normalizeMapPlaces(node);
    for (const raw of (entry.places || []).slice(0, 4)) {
      const name = String(raw?.name || '').trim().slice(0, 20);
      if (!name) continue;
      const existing = findMapPlace(node, name);
      if (existing) {
        if (raw.desc) existing.desc = String(raw.desc).slice(0, 120);
        if (raw.type) existing.type = raw.type;
        existing.discovered = true;
        continue;
      }
      const place = {
        id: `place_${node.id}_${(node.places || []).length}`,
        name,
        type: typeof raw.type === 'string' && raw.type ? raw.type : 'hall',
        desc: typeof raw.desc === 'string' ? raw.desc.slice(0, 120) : '',
        discovered: true
      };
      node.places.push(place);
      node.changedTurn = state.turn;
      changes.push(`发现「${node.name} · ${place.name}」`);
    }
  }
  return changes;
}

function syncCompanionLocations(state) {
  for (const npc of state.npcs || []) {
    if (npc.companion) npc.location = state.location;
  }
}

function moveMapTo(state, key) {
  const map = state.map;
  let node = findMapNode(map, key);
  let place = null;
  if (!node) {
    for (const candidate of map.nodes || []) {
      const found = (candidate.places || []).find(
        (item) => item.name === key || `${candidate.name} · ${item.name}` === key
      );
      if (!found) continue;
      node = candidate;
      place = found;
      break;
    }
  }
  if (!node) return null;
  const from = currentMapNode(map);
  node.discovered = true;
  node.changedTurn = state.turn;
  if (place) place.discovered = true;
  map.currentId = node.id;
  map.currentPlaceId = place ? place.id : null;
  state.location = place ? `${node.name} · ${place.name}` : node.name;
  if (!Array.isArray(state.visited)) state.visited = [];
  if (!state.visited.includes(node.id)) state.visited.push(node.id);
  const distance =
    from && from !== node
      ? Math.hypot((Number(from.x) || 0) - (Number(node.x) || 0), (Number(from.y) || 0) - (Number(node.y) || 0))
      : 0;
  const staminaCost = Math.min(25, 6 + Math.round(distance / 5));
  const staminaSpent = spendStamina(state, staminaCost);
  syncCompanionLocations(state);
  addLog(
    state,
    'map',
    `你来到${state.location}${staminaSpent ? `（精力 -${staminaSpent}）` : ''}。`
  );
  return { node, from, place, staminaCost: staminaSpent };
}

function applyTravelEvent(state, event) {
  const player = state.player;
  for (const item of event.items || []) {
    addItem(state, item.id, item.qty || 1);
  }
  if (event.stones) player.stones += event.stones;
  if (event.hpRatio) {
    player.hp = Math.min(maxHp(player, state), player.hp + Math.round(maxHp(player, state) * event.hpRatio));
  }
  if (event.spiritRatio) {
    player.spirit = Math.min(
      maxSpirit(player, state),
      player.spirit + Math.round(maxSpirit(player, state) * event.spiritRatio)
    );
  }
  if (event.reputation) player.reputation += event.reputation;
  addLog(state, 'map', event.text);
}

export function travelTo(state, targetId) {
  const map = state.map;
  const current = currentMapNode(map);
  const target = findMapNode(map, targetId);
  if (!current) return { ok: false, message: '舆图尚未记录你所在之处。' };
  if (!target) return { ok: false, message: '舆图上没有这处地方。' };
  if (target.discovered === false) return { ok: false, message: '此地尚未被发现。' };
  if (!(current.links || []).includes(target.id)) {
    return { ok: false, message: `从${current.name}无法直接前往${target.name}。` };
  }
  const baseDays = travelDays(current, target);
  const weather = weatherOf(state);
  const days = Math.max(1, Math.min(7, Math.round(baseDays * (weather.travel || 1))));
  const staminaCost = Math.min(30, 6 + days * 3);
  if (staminaOf(state.player) <= 0) {
    return { ok: false, message: '精力耗尽，先打坐调息或住店歇息，再启程。' };
  }
  map.currentId = target.id;
  map.currentPlaceId = null;
  state.location = target.name;
  if (!Array.isArray(state.visited)) state.visited = [];
  if (!state.visited.includes(target.id)) state.visited.push(target.id);
  syncCompanionLocations(state);
  const events = advanceTime(state, days, { onRoad: true });
  spendStamina(state, staminaCost);
  addLog(
    state,
    'map',
    `你从${current.name}启程，耗时 ${days} 日抵达${target.name}（精力 -${staminaCost}）。`
  );
  const travelEvent = rollTravelEvent({ from: current, to: target, weather: weatherOf(state) });
  if (travelEvent) {
    applyTravelEvent(state, travelEvent);
    events.push(travelEvent.text);
  }
  touch(state);
  return {
    ok: true,
    message: `你来到${target.name}，路上耗时 ${days} 日，精力 -${staminaCost}。`,
    days,
    events,
    event: travelEvent,
    node: target
  };
}

/** 进入当前地点内部的某个小地点，不额外耗时。 */
export function enterMapPlace(state, key) {
  const map = state.map;
  const node = currentMapNode(map);
  if (!node) return { ok: false, message: '舆图尚未记录你所在之处。' };
  if (!Array.isArray(node.places)) normalizeMapPlaces(node);
  const place = findMapPlace(node, key);
  if (!place) return { ok: false, message: `此处没有名为「${key}」的地方。` };
  place.discovered = true;
  map.currentPlaceId = place.id;
  state.location = `${node.name} · ${place.name}`;
  syncCompanionLocations(state);
  addLog(state, 'map', `你走进${node.name}的${place.name}。`);
  touch(state);
  return {
    ok: true,
    message: `你来到${node.name} · ${place.name}。`,
    node,
    place
  };
}

/** 离开当前小地点，回到地点本身。 */
export function leaveMapPlace(state) {
  const map = state.map;
  const node = currentMapNode(map);
  if (!map?.currentPlaceId) return { ok: false, message: '你并不在内部地点。' };
  const place = currentMapPlace(map);
  map.currentPlaceId = null;
  if (node) state.location = node.name;
  syncCompanionLocations(state);
  if (node) addLog(state, 'map', `你离开${place?.name || '内处'}，回到${node.name}。`);
  touch(state);
  return {
    ok: true,
    message: `你回到${node?.name || '原处'}。`,
    node,
    place
  };
}

/**
 * 应用模型返回的数值增量（已通过 protocol 白名单校验）。
 */
export function applyStateDelta(state, delta) {
  const player = state.player;
  const changes = [];
  const events = [];

  if (Number.isFinite(delta.hp) && delta.hp !== 0) {
    const before = player.hp;
    player.hp = clamp(player.hp + delta.hp, 0, maxHp(player, state));
    const diff = Math.round(player.hp - before);
    if (diff !== 0) changes.push(`气血 ${signed(diff)}`);
  }
  if (Number.isFinite(delta.spirit) && delta.spirit !== 0) {
    const before = player.spirit;
    player.spirit = clamp(player.spirit + delta.spirit, 0, maxSpirit(player, state));
    const diff = Math.round(player.spirit - before);
    if (diff !== 0) changes.push(`灵力 ${signed(diff)}`);
  }
  if (Number.isFinite(delta.stones) && delta.stones !== 0) {
    const actual = Math.max(-player.stones, Math.round(delta.stones));
    player.stones += actual;
    if (actual) changes.push('灵石 ' + signed(actual));
  }
  if (Number.isFinite(delta.reputation) && delta.reputation !== 0) {
    player.reputation = clampInt(player.reputation + delta.reputation, -999, 999);
    changes.push(`声望 ${signed(delta.reputation)}`);
  }
  if (Number.isFinite(delta.exp) && delta.exp > 0) {
    const cap = Math.max(1, Math.round(stageNeed(player) * 0.3));
    events.push(...gainExp(state, Math.min(Math.round(delta.exp), cap)));
  }
  if (Number.isFinite(delta.age) && delta.age > 0 && !(delta.timeAdvance > 0 || delta.timeHours > 0)) {
    player.age += clampInt(delta.age, 0, 10);
    changes.push(`年岁 ${signed(delta.age)}`);
  }
  if (delta.proficiency && typeof delta.proficiency === 'object') {
    for (const [id, value] of Object.entries(delta.proficiency)) {
      const result = addProficiency(state, id, value);
      if (!result) continue;
      changes.push(
        `百艺·${result.name} ${signed(result.gained)}${
          result.levelChanged ? `（${result.levelName}）` : ''
        }`
      );
    }
  }
  // 同名物品只保留一个 id，避免模型换 id 导致同一物品反复堆叠
  const idByName = new Map();
  for (const [id, def] of Object.entries(ITEMS)) {
    if (def?.name) idByName.set(def.name, id);
  }
  for (const [id, def] of Object.entries(state.customItems || {})) {
    if (def?.name && !idByName.has(def.name)) idByName.set(def.name, id);
  }
  const aliasedIds = new Map();
  for (const def of delta.itemDefs || []) {
    if (!def?.id || !def.name || ITEMS[def.id] || state.customItems[def.id]) continue;
    const known = idByName.get(def.name);
    if (known) {
      aliasedIds.set(def.id, known);
      continue;
    }
    if (Object.keys(state.customItems).length >= 400) {
      events.push('物品图鉴已满，无法记录「' + def.name + '」。');
      continue;
    }
    state.customItems[def.id] = boundItem(def,state);
    idByName.set(def.name, def.id);
    changes.push(`识得「${def.name}」`);
  }
  for (const item of delta.addItems || []) {
    const id = aliasedIds.get(item.id) || item.id;
    if (!getItemDef(state,id)) continue;
    const def = state.customItems?.[id];
    if (def && !def.acquired) def.acquired = {turn:state.turn,location:delta.mapMove || state.location};
    addItem(state, id, item.qty || 1);
    changes.push(`获得${getItemDef(state, id)?.name || id}×${item.qty || 1}`);
    recordCodexItem(state, id, state.turn);
  }
  if (Array.isArray(delta.codexAdd) && delta.codexAdd.length) {
    const result = applyCodexDelta(state, delta.codexAdd, state.turn);
    changes.push(...result.changes);
  }
  for (const item of delta.removeItems || []) {
    const id = aliasedIds.get(item.id) || item.id;
    if (removeItem(state, id, item.qty || 1)) {
      const consumed = (delta.pillsTaken || []).filter(p => p.id === id).reduce((n,p)=> n+p.qty,0);
      if (consumed) takePill(player,getItemDef(state,id),Math.min(item.qty,consumed));
      changes.push(`失去${getItemDef(state, id)?.name || id}×${item.qty || 1}`);
    } else events.push("库存不足，未扣除" + (getItemDef(state,id)?.name || id));
  }
  if (state.flags?.autoEquip && Array.isArray(delta.addItems) && delta.addItems.length) {
    const auto = autoEquipBest(state);
    if (auto.ok) changes.push(...auto.messages);
  }
  applyStudy(state,delta,changes);
  for (const name of delta.skills || []) {
    if (delta.skillDefs?.some(def => def.name === name)) continue;
    state.customSkills = state.customSkills || {};
    if (
      !SKILLS[name] &&
      !state.customSkills[name] &&
      Object.keys(state.customSkills).length < 120
    ) {
      const def = defaultSkillDefFromName(name, '剧情中习得的术法。');
      if (def) state.customSkills[name] = def;
    }
    if (!SKILLS[name] && !state.customSkills[name]) {
      events.push('未能建立技能「' + name + '」，请检查名称或技能容量。');
      continue;
    }
    if (addSkill(state, name)) {
      changes.push(`习得「${SKILLS[name]?.name || name}」`);
      recordSkillHistory(state, 'learn', name, SKILLS[name] || state.customSkills[name] || null);
    }
  }
  for (const def of delta.skillDefs || []) {
    if (!def?.name) continue;
    const before = state.customSkills[def.name] || null;
    const isNew = !before;
    if (isNew && Object.keys(state.customSkills).length >= 120) {
      events.push('技能库已满，无法记录「' + def.name + '」。');
      continue;
    }
    const wasKnown = state.player.skills.includes(def.name);
    state.customSkills[def.name] = before?.lineage && def.active
      ? { ...def, lineage:before.lineage } : def;
    if (addSkill(state, def.name)) {
      const label = def.category === 'art' ? '功法' : def.active ? '技能' : '被动技能';
      changes.push(`习得${label}「${def.name}」`);
    }
    if (isNew) {
      recordSkillHistory(state, wasKnown ? 'define' : 'grant', def.name, def);
    } else {
      const diff = diffSkillDefs(before, def);
      if (diff.length) recordSkillHistory(state, 'update', def.name, def, diff);
    }
  }
  if (delta.flags && typeof delta.flags === 'object') {
    Object.assign(state.flags, delta.flags);
    changes.push('心境有所变化');
  }
  for (const npc of delta.npcs || []) {
    const existed = state.npcs.some((item) => item.name === npc.name);
    if (upsertNpc(state, npc)) changes.push(existed ? `人物近况「${npc.name}」` : `结识「${npc.name}」`);
  }
  for (const raw of delta.beasts || []) {
    const result = upsertBeast(state, raw);
    if (!result) continue;
    const { beast, created, statusChanged, previousStatus } = result;
    if (created) {
      changes.push(`收录${BEAST_KINDS[beast.kind]}「${beast.name}」`);
    } else if (statusChanged) {
      const before = beastStatusLabel({ ...beast, status: previousStatus });
      changes.push(`${beast.name}：${before} → ${beastStatusLabel(beast)}`);
    } else {
      changes.push(`${BEAST_KINDS[beast.kind]}「${beast.name}」近况更新`);
    }
    if (beast.status === 'bonded') {
      const artId = beast.kind === 'puppet' ? 'puppet' : 'beast';
      const gained = addProficiency(state, artId, created ? 2 : 3);
      if (gained) changes.push(`百艺·${gained.name} ${signed(gained.gained)}`);
    }
  }
  for (const keyword of delta.memoryResolve || []) {
    const removed = resolveMemory(state, keyword);
    if (removed.length) changes.push(`了却「${removed[0].slice(0, 18)}」`);
  }
  for (const entry of delta.memoryAdd || []) {
    // 只有正文有此人且已收录时，才采纳模型明确给出的知情标记。
    const story = state.history?.at(-1);
    const witnesses = Array.isArray(entry?.witnesses) ? entry.witnesses.filter(name =>
      story?.role === 'assistant' && story.content?.includes(name) && state.npcs.some(n=>n.name === name)) : [];
    const record = addMemory(state, { ...entry, witnesses });
    if (!record) continue;
    const label = record.kind === 'event' ? '记下' : record.kind === 'promise' ? '记下承诺' : '记下伏笔';
    changes.push(`${label}「${record.text.slice(0, 18)}」`);
  }
  if (Array.isArray(delta.karma) && delta.karma.length) {
    state.player.karma = Array.isArray(state.player.karma) ? state.player.karma : [];
    for (const entry of delta.karma) {
      state.player.karma.push(entry);
      changes.push(`因果：${entry}`);
    }
    if (state.player.karma.length > 20) {
      state.player.karma = state.player.karma.slice(-20);
    }
  }
  for (const raw of delta.quests || []) {
    const result = upsertQuest(state, raw);
    if (!result) continue;
    if (result.created) changes.push(`接取「${result.quest.title}」`);
    if (result.statusChanged && result.quest.status === 'done') {
      changes.push(`完成「${result.quest.title}」`);
    } else if (result.statusChanged && result.quest.status === 'failed') {
      changes.push(`「${result.quest.title}」失败`);
    } else if (!result.created) {
      changes.push(`任务「${result.quest.title}」有变`);
    }
    events.push(...result.events);
  }
  if (delta.sect) {
    const result = upsertSect(state, delta.sect);
    if (result) {
      if (result.actual) changes.push(`门派贡献 ${signed(result.actual)}`);
      if (result.rankChanged) changes.push(`晋升「${result.sect.rank}」`);
    }
  }
  for (const raw of delta.factions || []) {
    const result = upsertFaction(state, raw);
    if (result?.delta) changes.push(`${result.faction.name}声望 ${signed(result.delta)}`);
  }
  for (const raw of delta.timelineAdd || []) {
    const entry = addTimeline(state, raw);
    if (entry) changes.push(`纪事「${entry.title}」`);
  }
  if (Number.isFinite(delta.timeAdvance) && delta.timeAdvance > 0) {
    events.push(...advanceTime(state, delta.timeAdvance));
  } else if (Number.isFinite(delta.timeHours) && delta.timeHours > 0) {
    events.push(...advanceHours(state, delta.timeHours));
  }
  if (Array.isArray(delta.mapAdd)) {
    changes.push(...addMapNodes(state, delta.mapAdd));
  }
  if (Array.isArray(delta.mapUpdate)) {
    changes.push(...updateMapNodes(state, delta.mapUpdate));
  }
  if (Array.isArray(delta.mapDiscover)) {
    changes.push(...discoverMapNodes(state, delta.mapDiscover));
  }
  if (Array.isArray(delta.placeAdd)) {
    changes.push(...addMapPlaces(state, delta.placeAdd));
  }
  if (typeof delta.mapMove === 'string' && delta.mapMove.trim()) {
    const moved = moveMapTo(state, delta.mapMove.trim());
    if (moved) {
      const label = moved.place ? `${moved.node.name} · ${moved.place.name}` : moved.node.name;
      changes.push(
        `抵达「${label}」${moved.staminaCost ? `（精力 -${moved.staminaCost}）` : ''}`
      );
    }
  }
  collapseSubordinateMapNodes(state);
  if (typeof delta.summary === 'string' && delta.summary.trim()) {
    state.summary = delta.summary.trim().slice(0, 220);
  }

  return { changes, events };
}
