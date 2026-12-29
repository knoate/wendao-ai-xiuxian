import { storyEvent } from './story-events.js';
import { writeWorldNews, fingerprint } from './world-news.js';
import { connect, remember, living, currentTask } from './npc-destiny.js';
import { createRng } from '../util/rng.js';
import { uid } from '../util/id.js';
import { currentMapNode } from './map.js';
import { seasonOf, DAYS_PER_MONTH, MONTHS_PER_YEAR } from './time.js';
import { npcAffinity, npcRelationKind, relationForAffinity } from './npcs.js';

/** 世界动态分类，供界面与提示词共用。 */
export const PULSE_KINDS = {
  cultivation: '修行',
  travel: '行踪',
  mission: '差事',
  conflict: '冲突',
  tidings: '音讯',
  world: '世情',
  omen: '异象'
};

export const PULSE_LIMIT = 30;

function hashText(text) {
  let hash = 2166136261;
  for (const char of String(text || '')) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** 取地名，默认排除玩家当前所在，避免写乱眼前的场景。 */
function nodeNames(state, { excludeCurrent = true } = {}) {
  const current = String(currentMapNode(state?.map)?.name || '').trim();
  const names = [];
  for (const node of state?.map?.nodes || []) {
    const name = String(node?.name || '').trim();
    if (!name) continue;
    if (excludeCurrent && name === current) continue;
    if (names.includes(name)) continue;
    names.push(name);
  }
  return names;
}

function pickPlace(state, rng) {
  const names = nodeNames(state);
  if (!names.length) return '邻郡';
  return names[rng.int(0, names.length - 1)];
}

function placeText(value) {
  return String(value || '')
    .split('·')
    .pop()
    .trim();
}

/** 只在远方、未与玩家同行的有名有姓人物身上推进动态。 */
function remoteNpcs(state, usedNames) {
  const here = String(state?.location || '');
  return (state?.npcs || []).filter((npc) => {
    if (!living(npc) || npc.kin || npc.companion || usedNames.has(npc.name)) return false;
    const loc = String(npc.location || '').trim();
    if (!loc) return false;
    return !here || (!here.includes(loc) && !loc.includes(placeText(here)));
  });
}

/**
 * 构造一条人物动向。纯数据，不直接改动状态，避免被去重淘汰后留下副作用。
 */
function npcPulse(state, npc, rng, usedNames) {
  const place = placeText(npc.location) || pickPlace(state, rng);
  const options = ['cultivation', 'mission', 'tidings'];
  const others = remoteNpcs(state, new Set([...usedNames, npc.name])).filter(other => other.location === npc.location);
  if (others.length) options.push('conflict');
  const targets = nodeNames(state).filter(
    (name) => name !== place && !place.includes(name) && !name.includes(place)
  );
  if (targets.length && !npc.way) options.push('travel', 'travel');

  const kind = options[rng.int(0, options.length - 1)];
  const pick = (list) => list[rng.int(0, list.length - 1)];

  if (kind === 'travel') {
    const target = pick(targets);
    return {
      kind,
      npc: npc.name,
      location: target,
      moveNpcTo: target,
      text: `${npc.name}离开${place}，动身往${target}去了。`
    };
  }

  if (kind === 'mission') {
    const task = pick([
      '接下一桩悬赏',
      '替人押送一批货物',
      '奉命追查一桩旧案',
      '被宗门派往外地办事'
    ]);
    return {
      kind,
      npc: npc.name,
      location: place,
      text: `${npc.name}在${place}${task}，行色匆匆。`
    };
  }

  if (kind === 'conflict') {
    const other = pick(others);
    const cause = pick(['一桩旧怨', '一件法器', '一句口角', '门派间的宿怨']);
    return {
      kind,
      npc: npc.name,
      location: place,
      other: other.name,
      text: `${npc.name}与${other.name}因${cause}当众争执，闹得不欢而散。`
    };
  }

  if (kind === 'tidings') {
    const relation = npcRelationKind(npc.relationship);
    if (relation === 'good') {
      return {
        kind,
        npc: npc.name,
        location: place,
        affinityDelta: 1,
        text: `${npc.name}托人捎来口信，问起你的近况，言辞间颇有挂念。`
      };
    }
    if (relation === 'bad') {
      return {
        kind,
        npc: npc.name,
        location: place,
        affinityDelta: -1,
        text: `${npc.name}听闻你近日行踪，神色不善，似在暗中留意。`
      };
    }
    return {
      kind,
      npc: npc.name,
      location: place,
      text: `${npc.name}在${place}听人提起你的名号，只是淡淡应了一声。`
    };
  }

  const phrase = '正在' + currentTask(npc,state.time) + '。';
  return {
    kind: 'cultivation',
    npc: npc.name,
    location: place,
    text: `${npc.name}${phrase}`
  };
}

function worldPulse(state, rng) {
  const place = pickPlace(state, rng);
  const pick = (list) => list[rng.int(0, list.length - 1)];
  const kind = pick(['omen', 'market', 'beast', 'weather', 'rumor', 'world']);

  if (kind === 'omen') {
    const sight = pick([
      '夜半有异光冲霄，疑是古修遗府现世',
      '山中有石门无风自开，胆大的散修结伴探看',
      '古碑上浮现出看不懂的篆文，围观者议论纷纷'
    ]);
    return { kind, location: place, text: `有传言称，${place}${sight}。` };
  }
  if (kind === 'market') {
    const goods = pick([
      '一批低阶灵草',
      '几件来历不明的法器',
      '新炼的丹药',
      '一册残缺的古籍'
    ]);
    return {
      kind,
      location: place,
      text: `${place}的坊市新到${goods}，往来散修多了不少。`
    };
  }
  if (kind === 'beast') {
    const beast = pick(['一阶妖狼', '黑鳞蟒', '赤目山魈']);
    return {
      kind,
      location: place,
      text: `${place}外有${beast}出没，几支商队只得绕道而行。`
    };
  }
  if (kind === 'weather') {
    const season = seasonOf(state.time);
    const text =
      season === '春'
        ? `连日春雨，${place}一带山道泥泞，行商多有滞留。`
        : season === '夏'
          ? `暑气正盛，${place}的溪涧边聚了不少避暑的散修。`
          : season === '秋'
            ? `秋风渐紧，${place}的猎户说山里妖兽开始南迁。`
            : `大雪封了几条山路，${place}的客栈住满了滞留的旅人。`;
    return { kind, location: place, text };
  }
  if (kind === 'rumor') {
    const mystery = pick([
      '夜里有樵夫听见有人在山中唤名，回头却空无一人',
      '有人拾到半枚刻着古篆的玉片，转手便不知去向',
      '几个外乡人打听一处早已荒废的旧宅，问完就走'
    ]);
    return {
      kind,
      location: place,
      text: `${place}一带流传着一桩怪事：${mystery}。`
    };
  }
  const change = pick([
    '新设了一处巡检，散修入城都要验明来历',
    '几户猎家迁走，说是山里不太平',
    '来了一队行商，带了些外地的稀罕物'
  ]);
  return { kind: 'world', location: place, text: `${place}${change}。` };
}

function applyAffinity(state, npcName, delta) {
  const npc = (state.npcs || []).find((item) => item.name === npcName);
  if (!npc) return;
  const next = Math.max(-100, Math.min(100, npcAffinity(npc) + delta));
  npc.affinity = next;
  npc.relationship = relationForAffinity(next, npc.relationship);
}

/**
 * 后台推进一回合的世界动向：远方人物修炼、赶路、接差事，各地也有异象与见闻。
 * 使用回合派生的确定性随机，同一回合重复调用不会重复生成。
 */
export function advanceWorldPulse(state, { rng = null, force = false, since, worldNews, reserved = [] } = {}) {
  if (!state || typeof state !== 'object') return [];
  if (!Array.isArray(state.worldPulse)) state.worldPulse = [];
  if (!force && state.worldPulse.some((entry) => Number(entry?.turn) === Number(state.turn))) {
    return [];
  }

  const report=writeWorldNews(state,worldNews);
  const random = rng || createRng(hashText(`${state.id || state.name || ''}|${state.turn}|pulse`));
  const recentTexts = new Set(state.worldPulse.slice(-12).map(fingerprint));
  const usedTexts = new Set();
  const usedNames = new Set(reserved);
  const day = t => (t.year * MONTHS_PER_YEAR + t.month) * DAYS_PER_MONTH + t.day;
  const elapsed = since && state.time ? day(state.time) - day(since) : 0;
  const count = (random.next() < 0.32 ? 2 : 1) + [7, 30, 90].filter(days => elapsed >= days).length;
  const events = [];

  for (let index = 0; index < count; index += 1) {
    let candidate = null;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const npcs = remoteNpcs(state, usedNames);
      const next =
        npcs.length && random.next() < 0.62
          ? npcPulse(state, npcs[random.int(0, npcs.length - 1)], random, usedNames)
          : worldPulse(state, random);
      if (!next?.text) continue;
      if (report && !next.npc) break;
      if (recentTexts.has(fingerprint(next)) || usedTexts.has(next.text)) continue;
      candidate = next;
      break;
    }
    if (!candidate) continue;

    usedTexts.add(candidate.text);
    if (candidate.npc) usedNames.add(candidate.npc);
    recentTexts.add(fingerprint(candidate));

    if (candidate.moveNpcTo) {
      const npc = (state.npcs || []).find((item) => item.name === candidate.npc);
      if (npc) {
        npc.location = candidate.moveNpcTo;
        delete npc.sceneAbsentAt;
        if (npc.inferred) delete npc.inferred.location;
        npc.updatedTurn = state.turn;
      }
    }
    if (candidate.affinityDelta) {
      applyAffinity(state, candidate.npc, candidate.affinityDelta);
    }

    const entry = {
      id: uid('pulse'),
      kind: PULSE_KINDS[candidate.kind] ? candidate.kind : 'world',
      text: String(candidate.text).trim().slice(0, 120),
      npc: candidate.npc || '',
      location: candidate.location || '',
      turn: Math.max(0, Number(state.turn) || 0),
      time: { ...(state.time || {}) },
      at: new Date().toISOString()
    };
    if (entry.npc) {
      const actor = state.npcs.find(n => n.name === entry.npc);
      if (candidate.other) {
        const other = state.npcs.find(n => n.name === candidate.other);
        connect(actor,other,-1,state.time,entry.text);
        usedNames.add(other.name);
      } else if (actor) remember(actor,state.time,entry.text,entry.kind);
    }
    storyEvent(state,'rumour:'+(entry.npc||entry.location||entry.kind),entry.text,{priority:0});
    state.worldPulse.push(entry);
    events.push(entry);
  }

  if (report) {
    state.worldPulse.splice(state.worldPulse.indexOf(report),1);
    state.worldPulse.push(report);
    events.push(report);
  }
  if (state.worldPulse.length > PULSE_LIMIT) {
    state.worldPulse.splice(0, state.worldPulse.length - PULSE_LIMIT);
  }
  return events;
}
