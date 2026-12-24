import { parseStateDelta } from './protocol.js';
import { getItemDef, realmTitle, stageNeed, maxHp, maxSpirit } from './stats.js';
import { npcAffinity, npcTraitNames } from './npcs.js';

/** 正文之后并行结算的三路演化。 */
export const EVOLUTION_STAGES = [
  { key: 'character', label: '角色演化' },
  { key: 'map', label: '地图更新' },
  { key: 'items', label: '物品演化' }
];

/** 每一路允许写入的 delta 字段，越权字段会被丢弃，避免互相覆盖。 */
export const EVOLUTION_FIELDS = {
  character: [
    'exp',
    'hp',
    'spirit',
    'age',
    'reputation',
    'proficiency',
    'skills',
    'skillDefs',
    'karma',
    'npcs',
    'beasts',
    'quests',
    'factions',
    'sect',
    'memoryAdd',
    'memoryResolve',
    'codexAdd',
    'timelineAdd',
    'summary',
    'flags'
  ],
  map: ['mapAdd', 'mapUpdate', 'mapDiscover', 'mapMove', 'placeAdd', 'timeAdvance', 'timeHours'],
  items: ['itemDefs', 'addItems', 'removeItems', 'stones']
};

const OUTPUT_RULE =
  '只输出一个 JSON 对象，不要正文、解释或 Markdown 代码块；没有变化的字段直接省略，完全无变化时输出 {}。';

function characterSnapshot(state) {
  const player = state.player || {};
  const npcs = (state.npcs || [])
    .slice(0, 12)
    .map((npc) => {
      const traits = npcTraitNames(npc);
      return `${npc.name}（${npc.relationship || '陌生'}·好感${npcAffinity(npc)}${
        traits.length ? `·命:${traits.join('/')}` : ''
      }）`;
    })
    .join('、');
  const quests = (state.quests || [])
    .filter((quest) => quest.status === 'active')
    .slice(0, 6)
    .map((quest) => quest.title)
    .join('、');
  return [
    `道号${state.name}，${realmTitle(player)}，修为${player.exp}/${stageNeed(player)}`,
    `气血${player.hp}/${maxHp(player, state)}，灵力${player.spirit}/${maxSpirit(player, state)}，精力${player.stamina}`,
    `年龄${player.age}，声望${player.reputation || 0}`,
    `已会功法：${(player.skills || []).join('、') || '无'}`,
    `门派：${player.sect?.name || '无门无派'}${player.sect?.rank ? `（${player.sect.rank}）` : ''}`,
    `在场与相识人物：${npcs || '无'}`,
    `进行中任务：${quests || '无'}`
  ].join('\n');
}

function mapSnapshot(state) {
  const nodes = (state.map?.nodes || [])
    .slice(0, 40)
    .map((node) => `${node.name}${node.status && node.status !== 'normal' ? `（${node.status}）` : ''}`)
    .join('、');
  return `当前地点：${state.location}\n已知地点：${nodes || '无'}`;
}

function itemSnapshot(state) {
  const items = (state.inventory || [])
    .slice(0, 40)
    .map((entry) => `${getItemDef(state, entry.id)?.name || entry.id}(id=${entry.id}，${entry.qty}件)`)
    .join('、');
  return `灵石：${state.player?.stones || 0}\n储物袋：${items || '空'}`;
}

const STAGE_SYSTEM = {
  character: [
    '你负责回合结算中的【角色演化】。根据玩家行动与本轮正文，计算主角与相关人物的状态变化。',
    OUTPUT_RULE,
    '可用字段：',
    '"exp": 修为增量（整数，寻常修炼约为本层需求的 5%-10%，苦修或机缘最多 30%；正文未写修炼则为 0 或省略）',
    '"hp"/"spirit": 气血、灵力变化量（整数，可为负；受伤、施法、恢复都要对应正文）',
    '"age": 正文明确跨年时 +1',
    '"skills": ["新学会的功法名"]，"skillDefs": [{"name":"功法名","kind":"art|attack|support|passive","desc":"一句话"}]',
    '"npcs": [{"name":"人物名","realm":"炼气三层","traits":["命格id"],"life":{"origin":"出身","past":"过往","goal":"所求"},"relationship":"关系","affinity":好感增减后的数值,"skills":[{"name":"新习得的术法","type":"attack","power":30}],"note":"一句话"}] 新结识、进境、习得新本领或关系明显变化时给出',
    '人物与主角遵循同一套规则：战力由境界与命格决定，只随其自身境界和经历变化，不因是主角的敌人或朋友而虚高或削弱。',
    '"quests": [{"title":"任务名","status":"active|done|failed","desc":"…"}] 任务接取、推进或完成时给出',
    '"sect": {"name":"门派名","rank":"身份","contribution":0} 门派身份变化时给出',
    '"reputation": 声望增减，"karma": ["因果记录"]，"memoryAdd": ["值得记住的事实"]，"timelineAdd": [{"title":"大事记","text":"…"}] 按需给出',
    '"flags": {"dead":true} 仅当正文明确写主角死亡；飞升用 {"ascended":true}',
    '正文未提及的变化不要编造；修为数值必须与正文所写的修炼强度相称。'
  ].join('\n'),
  map: [
    '你负责回合结算中的【地图更新】。根据玩家行动与本轮正文，计算地点位移、地点增改与行动耗时。',
    OUTPUT_RULE,
    '可用字段：',
    '"mapMove": "地名" 正文写到主角已抵达、返回或进入某处时必须给出；地点与当前一致则省略',
    '"mapAdd": [{"name":"新地名","type":"town|sect|wilds|market|secret|ruin","desc":"一句话","danger":0-5,"links":["相邻地名"],"x":0-100,"y":0-100}]',
    '"mapUpdate": [{"target":"原地名","name":"新名","desc":"…","danger":2,"status":"normal|ruined|occupied|secret|unstable","links":["打通的地点"],"unlink":["阻断的地点"]}]',
    '"mapDiscover": ["地名"] 仅听闻而未抵达的新地点',
    '"placeAdd": [{"node":"已有地点名","places":[{"name":"内部小地点","type":"library|training|alchemy|forge|hall|courtyard|shop|garden|cave|wild|pavilion","desc":"一句话"}]}]',
    '"timeHours": 本回合耗时（小时，整数；打坐、赶路、劳作按正文估算，闲谈片刻为 0 或省略）',
    '"timeAdvance": 明确跨天时给出的天数（整数）',
    '宗门的山峰、洞府、药园等从属地点用 placeAdd 记到宗门名下，不要用 mapAdd 另立顶层地点；已有同名地点不要重复添加。'
  ].join('\n'),
  items: [
    '你负责回合结算中的【物品演化】。根据玩家行动与本轮正文，计算灵石与储物袋的变化。',
    OUTPUT_RULE,
    '可用字段：',
    '"stones": 灵石增减（整数，可为负；正文未涉及则省略）',
    '"addItems": [{"id":"物品id","qty":1}]，"removeItems": [{"id":"物品id","qty":1}]',
    '"itemDefs": [{"id":"新物品id","name":"名称","kind":"pill|material|weapon|armor|book|misc","desc":"一句话","rarity":"common|rare|epic|legendary"}] 新物品必须同时给出定义',
    '同一物品必须沿用「储物袋」里已有的 id 与名称，不得改名或另造新 id；正文未写获得或失去任何物品时输出 {}。'
  ].join('\n')
};

/** 组装某一路演化的 messages。 */
export function buildEvolutionMessages(kind, { state, input, narrative }) {
  const snapshot =
    kind === 'map' ? mapSnapshot(state) : kind === 'items' ? itemSnapshot(state) : characterSnapshot(state);
  const story = String(narrative || '').trim().slice(-3500);
  return [
    { role: 'system', content: STAGE_SYSTEM[kind] || STAGE_SYSTEM.character },
    {
      role: 'user',
      content: `【玩家行动】${String(input || '').trim()}\n\n【本轮正文】\n${story}\n\n【当前状态】\n${snapshot}`
    }
  ];
}

/** 从模型返回里取出 JSON 本体，容忍代码块与首尾杂质。 */
export function extractJsonText(text) {
  const raw = String(text || '').trim();
  if (!raw) return '';
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const body = fenced ? fenced[1].trim() : raw;
  const start = body.indexOf('{');
  const end = body.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) return body;
  return body.slice(start, end + 1);
}

/** 解析并过滤某一路的 delta：越权字段丢弃，JSON 无法解析时给出错误。 */
export function parseEvolutionDelta(kind, text, { customItems } = {}) {
  const raw = extractJsonText(text);
  if (!raw) return { delta: {}, errors: ['演化接口未返回内容'], raw: '' };
  const parsed = parseStateDelta(raw, { customItems });
  const allowed = new Set(EVOLUTION_FIELDS[kind] || []);
  const delta = {};
  for (const [key, value] of Object.entries(parsed.delta || {})) {
    if (allowed.has(key)) delta[key] = value;
  }
  return { delta, errors: parsed.errors || [], raw };
}

/** 该路是否没有任何实际变化，用于界面提示。 */
export function isEmptyEvolution(delta) {
  return !delta || !Object.keys(delta).length;
}
