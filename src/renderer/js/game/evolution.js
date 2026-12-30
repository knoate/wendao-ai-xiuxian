import { localSceneRule } from './local-scene.js';
import {holdings} from './npc-assets.js';
import { formatTime } from './time.js';
import { ARTS } from './proficiency.js';
import { living } from './npc-destiny.js';
import { sceneRule, sceneContext, present } from './npc-scene.js';
import {petText} from './spirit-care.js';
import {foundationText,foundationRule} from './foundation.js';
import {lineageText,speciesRule} from './bestiary.js';
import {profileRule,factionContext} from './faction-book.js';
import {stoneText} from './mythic.js';
import {ensembleContext} from './ensemble.js';
import { worldNewsPrompt } from './world-news.js';
import { episodePrompt } from './npc-episode.js';
import { heritageText } from './heritage.js';
import { STUDY_RULE, studyText } from './story-study.js';
import { DESIGN_HINT } from './skill-design.js';
import { ITEM_RULE } from './story-items.js';
import { MEMORY_RULES, memoryText } from './memory.js';
import { parseStateDelta } from './protocol.js';
import { getItemDef, realmTitle, stageNeed, maxHp, maxSpirit } from './stats.js';
import { biographyText } from './biography.js';
import { commissionContext, commissionRule } from './quest-director.js';
import { questSnapshot } from './quests.js';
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
    'encounter',
    'reputation',
    'proficiency',
    'skills',
    'skillDefs',
    'study',
    'karma',
    'npcs',
    'npcEpisode',
    'beasts',
    'quests',
    'factions',
    'factionProfiles',
    'sect',
    'memoryAdd',
    'memoryResolve',
    'codexAdd',
    'timelineAdd',
    'summary',
    'flags'
  ],
  map: ['localScene', 'worldNews', 'mapAdd', 'mapUpdate', 'mapDiscover', 'mapMove', 'travelMode', 'placeAdd', 'timeAdvance', 'timeHours'],
  items: ['itemDefs', 'addItems', 'removeItems', 'stones']
};

const OUTPUT_RULE =
  '只输出一个 JSON 对象，不要正文、解释或 Markdown 代码块；没有变化的字段直接省略，完全无变化时输出 {}。';

function characterSnapshot(state,focus) {
  const player = state.player || {};
  // Keep a compact identity index even when the full dossiers exceed the prompt budget.
  const people = state.npcs || [];
  const priority = n => ([n.name,n.alias].some(x=>x && focus.includes(x)) ? 8 : 0)
    + (present(state,n) ? 4 : 0) + (n.companion ? 2 : 0) + Number(living(n));
  const identities = people.filter(n=>n.alias || !living(n)).map(n=>
    n.name+(n.alias?'（又称'+n.alias+'）':'')+(!living(n)?'【已故】':''));
  const npcs = [...people].sort((a,b)=>priority(b)-priority(a))
    .slice(0, 12)
    .map((npc) => {
      const traits = npcTraitNames(npc);
      return `${npc.name}${npc.alias?'（称呼：'+npc.alias+'）':''}（${npc.identity||""}·${npc.gender||""}·${npc.age||""}岁·${npc.realm||""}·${foundationText(npc)}·${npc.relationship || '陌生'}·好感${npcAffinity(npc)}${
        traits.length ? `·命:${traits.join('/')}` : ''
      }）`;
    })
    .join('、');
  const quests = questSnapshot(state,focus);
  return [
    `道号${state.name}，${realmTitle(player)}，修为${player.exp}/${stageNeed(player)}`,
    `气血${player.hp}/${maxHp(player, state)}，灵力${player.spirit}/${maxSpirit(player, state)}，精力${player.stamina}`,
    `年龄${player.age}，声望${player.reputation || 0}`,
    `传承：${heritageText(state)}。残卷由储物袋合卷，不直接授予技能。`,
    `参悟中：${studyText(state)}`,
    `已会功法：${(player.skills || []).join('、') || '无'}`,
    `门派：${player.sect?.name || '无门无派'}${player.sect?.rank ? `（${player.sect.rank}）` : ''}`,
    `百艺现值：${ARTS.map(a=>a.name+'('+a.id+')='+(player.proficiency?.[a.id]||0)).join('、')}`,
    `已知灵兽与傀儡：${[...(state.beasts||[])].reverse().sort((a,b)=>Number(focus.includes(b.name))-Number(focus.includes(a.name))).slice(0,6).map(b=>
      b.name+'·'+(b.kind==='puppet'?'傀儡':'灵兽')+'·'+lineageText(b)+petText(b)).join('；')}`,
    identities.length?'别称与已故索引：'+identities.join('、'):'',
    sceneContext(state),
    `相识人物：${npcs || '无'}`,
    biographyText(state),
    ensembleContext(state,focus),
    factionContext(state,focus,true),
    commissionContext(state),
    `进行中任务：${quests || '无'}`
  ].join('\n');
}

function mapSnapshot(state) {
  const nodes = (state.map?.nodes || [])
    .filter(node=>node.discovered!==false)
    .slice(0, 40)
    .map((node) => `${node.name}${node.status && node.status !== 'normal' ? `（${node.status}）` : ''}`)
    .join('、');
  return `当前地点：${state.location}\n已知地点：${nodes || '无'}`;
}

function itemSnapshot(state, story) {
  const priority = entry => story.includes(getItemDef(state, entry.id)?.name || entry.id) ? 1 : 0;
  const items = [...(state.inventory || [])]
    .sort((a,b) => priority(b)-priority(a))
    .slice(0, 80)
    .map((entry) => `${getItemDef(state, entry.id)?.name || entry.id}(id=${entry.id}，${entry.qty}件)`)
    .join('、');
  const presentBags=(state.npcs||[]).filter(n=>present(state,n)&&story.includes(n.name)).slice(0,6)
    .map(n=>n.name+'：'+(holdings(state,n).背包.join('、')||'空'));
  return `在场相关人物的行囊（非主角，赠予不得超库存）：${presentBags.join('；')||'无'}\n法宝与传承：${heritageText(state)}\n境界：${realmTitle(state.player)}，丹毒：${state.player.pillToxicity || 0}，灵石：${stoneText(state.player)}\n储物袋：${items || '空'}`;
}

const STAGE_SYSTEM = {
  character: [
    '你负责回合结算中的【角色演化】。根据玩家行动与本轮正文，计算主角与相关人物的状态变化。',
    OUTPUT_RULE,
    '可用字段：',
    MEMORY_RULES,
    '先核对在场、离场、别称与已故索引。亲属称呼、道号和本名指向同一人时沿用本名，同称多人不确定时不要合并。回忆死者不复活。普通寒暄不涨好感；确有信任或利益变化才按原好感小幅调整，救命或背叛须有直接依据。',
    '主角亲手练习百艺时写增量，例如实际画符并炼丹写 "proficiency":{"talisman":1,"alchemy":1}。按百艺现值中的键逐项核对，每项通常1至5点；只听讲、买材料、打算练习或旁观不加，已由本地结算的不再加。',
    '明确制作并认主的傀儡可写 beasts:[{"name":"原名","kind":"puppet","species":"种类","status":"bonded","note":"本轮变化"}]。目击不等于收服。化形灵兽仍沿用原名，不另建人物；战斗临时分身、召唤投影不建永久档案。',
    profileRule,
    sceneRule,
    '势力声望变化另用 factions:[{"name":"势力名","type":"sect","reputation":5,"note":"近况"}]，声望填增减值。',
    '"exp": 修为增量（整数，寻常修炼约为本层需求的 5%-10%，苦修或机缘最多 30%；正文未写修炼则为 0 或省略）',
    '"hp"/"spirit": 气血、灵力变化量（整数，可为负；受伤、施法、恢复都要对应正文）',
    '年岁由日历结算，禁止自行增龄',
    STUDY_RULE, DESIGN_HINT,
    '只为主角明确学成的技能写 skills 和 skillDefs。旁观、尝试、失败、获得秘籍和他人施法均不算学会。skillDefs 每项给 name、kind(active/passive/art)、desc、element。主动给 power、cost、mechanic(direct/heal/shield/summonClone/freeze/burn 等)，功法被动给 passive 如 {"spirit":10}。',
    '"npcs": [{"name":"人物名","realm":"炼气三层","traits":["命格id"],"life":{"origin":"出身","past":"过往","goal":"所求"},"relationship":"关系","affinity":好感增减后的数值,"skills":[{"name":"新习得的术法","type":"attack","power":30}],"note":"一句话"}] 新结识、进出场、习得新本领或关系明显变化时给出，亲属发展仅由角色演化的 kinAction 结算，其余已有明确境界者由本地日历修行，禁止改写其境界及年龄',
    '人物与主角遵循同一套规则：战力由境界、根基与命格决定，只随其自身境界和经历变化，不因是主角的敌人或朋友而虚高或削弱。',
    '"quests": [{"title":"任务名","status":"active|done|failed","desc":"…"}] 任务接取、推进或完成时给出，更新须复用原 id。结构化目标可写 objectives:[{text,type,target,count}]，type 为 collect|deliver|visit|learn|kill|realm|craft|explore|resolve，系统验证后结算；勿代扣交付物或重复发奖',
    '"sect": {"name":"门派名","rank":"身份","contribution":0} 门派身份变化时给出',
    '"reputation": 声望增减，"karma": ["因果记录"]，"timelineAdd": [{"title":"大事记","text":"…"}] 按需给出',
    '"flags": {"dead":true} 仅当正文明确写主角死亡；飞升用 {"ascended":true}',
    '旁人所得、修炼和战果不得结给玩家，旁观不增加修为。正文未提及的变化不要编造；修为数值必须与正文所写的修炼强度相称。'
  ].join('\n'),
  map: [
    '你负责回合结算中的【地图更新】。根据玩家行动与本轮正文，计算地点位移、地点增改与行动耗时。',
    OUTPUT_RULE,
    '可用字段：',
    localSceneRule,
    '区分时间线：以本轮起始时地为准，只算实际过去的时间。预定出发、推演、回忆不推进日历；时间跨度不要同时填天数和小时。人物去向不等于主角位移。',
    '赶路可选 travelMode：foot 徒步、mount 骑乘、sword 御剑、ship 飞舟、gate 传送阵、blink 瞬移。仅按正文使用，默认徒步。系统核验道路和条件并统一扣费，勿重复结算赶路时间或凭空解锁道路。',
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
    ITEM_RULE,
    '按先后核对实际持有人和交付数量，只结算主角已完成的交接。借看归还、报价、展示、代管他人物品未入袋均不算获得；购买需对照实际付款与到手物品，消耗与产出分别核对。装备换位、旧物改称不复制物品。',
    '同一物品必须沿用「储物袋」里已有的 id 与名称，不得改名或另造新 id；正文未写获得或失去任何物品时输出 {}。'
  ].join('\n')
};

/** 组装某一路演化的 messages。 */
export function buildEvolutionMessages(kind, { state, input, narrative, battlePending, previousBattle, individualNpcs }) {
  const snapshot =
    kind === 'map' ? mapSnapshot(state) : kind === 'items' ? itemSnapshot(state,String(input || '') + String(narrative || '')) : characterSnapshot(state,String(input||'')+String(narrative||''));
  const full = String(narrative || '').trim();
  const story = full.length>6000 ? full.slice(0,2000)+'\n【中段省略】\n'+full.slice(-4000) : full;
  const pending = kind === 'character' ? memoryText(state,{
    input:String(input || '') + story, pendingOnly:true, promises:6, clues:6
  }) : '';
  return [
    { role: 'system', content: [
      STAGE_SYSTEM[kind] || STAGE_SYSTEM.character,
      '玩家行动是意图，以正文实际结果为准。区分亲历、转述、猜测与未完成计划；只输出本路有依据的变化，未变字段省略。',
      kind==='character' && commissionRule,
      kind==='character' && foundationRule,
      kind==='character' && speciesRule,
      kind==='character' && !individualNpcs && episodePrompt(state),
      kind==='map' && worldNewsPrompt(state),
      kind==='map' && factionContext(state,story),
      kind==='items' && '委托中约定的谢礼、报酬与交付物由任务簿结算，不可因提及或承诺而写入物品增减。',
      '赶路时间、精力、御剑灵力与飞舟或传送的费用均由地图系统计算，勿重复扣除。',
      battlePending && '宗门大比、同门比武或好友切磋时只提取实际对手，不把裁判和观众列为对手，不能判定死亡。',
      battlePending && '仅结算交手前已经发生的事，禁止预扣战斗消耗或发放奖励。',
      battlePending && kind === 'character' && '必须提取即将交手的主敌 encounter，格式 {"name":"正文原名","tier":0,"desc":"交手缘由"}，tier 为 0 至 3，同伙另列于 encounter.enemies，最多两名同格式对象。',
      previousBattle && '前战已结算，回顾、清点不得再次增减财物、修为、伤势或关系。前战记录：' + String(previousBattle.facts || '').slice(0,500)
    ].filter(Boolean).join('\n') },
    {
      role: 'user',
      content: `【本轮起始】${formatTime(state.time)} · ${state.location} · 主角${state.name}\n【玩家行动】${String(input || '').trim()}\n\n【本轮正文】\n${story}\n\n【当前状态】\n${snapshot}${pending ? '\n' + pending : ''}`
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
export function parseEvolutionDelta(kind, text, { customItems, battlePending = false } = {}) {
  const raw = extractJsonText(text);
  if (!raw) return { delta: {}, errors: ['演化接口未返回内容'], raw: '' };
  const parsed = parseStateDelta(raw, { customItems });
  const allowed = new Set(EVOLUTION_FIELDS[kind] || []);
  if (!battlePending) allowed.delete('encounter');
  const delta = {};
  for (const [key, value] of Object.entries(parsed.delta || {})) {
    if (allowed.has(key)) delta[key] = value;
  }
  return { delta, warnings: parsed.warnings, errors: parsed.errors || [], raw };
}

/** 该路是否没有任何实际变化，用于界面提示。 */
export function isEmptyEvolution(delta) {
  return !delta || !Object.keys(delta).length;
}
