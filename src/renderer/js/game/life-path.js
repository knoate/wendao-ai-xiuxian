import {
  BACKGROUNDS,
  COMBAT_LABELS,
  ITEMS,
  ROOTS,
  ROOT_ELEMENTS,
  TRAITS,
  normalizeRootElements
} from './stats.js';
import { START_SCENES, startSceneIdsFor } from './map.js';
import { createRng } from '../util/rng.js';

export const LIFE_AGES = [6, 9, 12, 15, 16];
export const LIFE_STAGE_TITLES = ['启蒙', '初涉', '立志', '风起', '启程'];

const NAME_POOL = {
  男: ['沈砚', '陆青', '陈渡', '林野', '顾川', '谢舟', '秦照', '许迟', '韩松', '周鸣'],
  女: ['苏禾', '白露', '叶棠', '宁薇', '温宁', '阮萝', '沈微', '云岫', '江晚', '顾雪']
};

const TALENT_RARITY_LABELS = {
  common: '凡品',
  fine: '精良',
  superior: '上品'
};

const BONDS = {
  oldHerbalist: {
    name: '许松年', alias: '老药翁',
    gender: '男',
    age: 58,
    realm: 0,
    identity: '药庐主人',
    location: '神手谷',
    relationship: '恩人',
    affinity: 38,
    note: '幼时教你辨认草药，待你如半个孙辈。'
  },
  hunter: {
    name: '赵长林', alias: '赵猎户',
    gender: '男',
    age: 41,
    realm: 0,
    identity: '青牛山猎户',
    location: '青牛镇',
    relationship: '长辈',
    affinity: 32,
    note: '带你进过山，教你辨认兽径与陷阱。'
  },
  marketBoss: {
    name: '钱守信', alias: '钱掌柜',
    gender: '男',
    age: 47,
    realm: 0,
    identity: '坊市灵材铺掌柜',
    location: '青牛镇坊市',
    relationship: '旧识',
    affinity: 28,
    note: '你在他铺中帮过工，他记得你的眼力。'
  },
  teacher: {
    name: '周文清', alias: '周夫子',
    gender: '男',
    age: 62,
    realm: 0,
    identity: '私塾先生',
    location: '青牛镇',
    relationship: '师长',
    affinity: 30,
    note: '教你识字算账，也讲过山外仙人的旧闻。'
  },
  clanElder: {
    name: '沈怀章', alias: '沈家族老',
    gender: '男',
    age: 66,
    realm: 1,
    stage: 1,
    identity: '家族长老',
    location: '镜州城',
    relationship: '族亲',
    affinity: 26,
    note: '在族中替你挡过几次责罚，对你寄予薄望。'
  },
  sectSenior: {
    name: '陆明川', alias: '陆师兄',
    gender: '男',
    age: 22,
    realm: 0,
    stage: 8,
    identity: '七玄门外门弟子',
    location: '七玄门',
    relationship: '同门',
    affinity: 30,
    note: '引你入门，教过你第一篇吐纳口诀。'
  },
  beggar: {
    name: '小满',
    gender: '女',
    age: 12,
    realm: 0,
    identity: '街头乞儿',
    location: '青牛镇',
    relationship: '故人',
    affinity: 42,
    note: '你曾分过她半块饼，她一直记得。'
  },
  fox: {
    name: '白狐',
    gender: '女',
    age: 3,
    realm: 0,
    identity: '开了灵智的狐妖',
    location: '彩霞山外围',
    relationship: '灵契',
    affinity: 35,
    note: '你救过它一次，它偶尔会远远跟着你。'
  },
  wanderer: {
    name: '裴游',
    gender: '男',
    age: 27,
    realm: 0,
    stage: 9,
    identity: '游方剑客',
    location: '青牛镇',
    relationship: '朋友',
    affinity: 25,
    note: '与你在酒肆比过一场剑，输得心服口服。'
  },
  villager: {
    name: '阿禾',
    gender: '女',
    age: 15,
    realm: 0,
    identity: '山村少女',
    location: '青牛镇',
    relationship: '故人',
    affinity: 30,
    note: '妖兽袭村时被你护在身后，常托人给你捎信。'
  }
};

const TALENTS = {
  scholar: {
    name: '过目成诵',
    desc: '幼时抄书听讲，见过的经文一遍便能记住。',
    combat: { mDef: 4, mp: 18, sense: 1 }
  },
  wild: {
    name: '山林直觉',
    desc: '在山野里跑大的孩子，对危险与兽径有近乎本能的嗅觉。',
    combat: { hp: 6, def: 2, spd: 6 }
  },
  market: {
    name: '玲珑心窍',
    desc: '在摊贩与账房之间长大，最懂察言观色与讨价还价。',
    combat: { mDef: 2, mp: 6 }, luck: 2
  },
  sect: {
    name: '道心早定',
    desc: '很早就见过真正的修行者，道心比同龄人更稳。',
    combat: { mDef: 2, mp: 18, sense: 2 }
  },
  herb: {
    name: '百草亲和',
    desc: '闻过太多药香，辨草识毒几乎成了本能。',
    combat: { hp: 12, def: 4, mp: 6, sense: 1 }
  },
  clan: {
    name: '世家底蕴',
    desc: '家族留下的旧书与灵石，让你比旁人多几分底气。',
    combat: { mDef: 2, mp: 6 }, luck: 1,
    stones: 60
  },
  kind: {
    name: '赤子之心',
    desc: '你救过的人记得你，这份善缘会在意想不到处回报。',
    luck: 2,
    reputation: 8
  },
  demon: {
    name: '煞气入骨',
    desc: '旧年的血影没有散去，你的出手比常人更狠，也更容易招来心魔。',
    combat: { atk: 6, mp: 6, sense: 1 },
    heartDemon: 6
  },
  ruthless: {
    name: '杀伐果断',
    desc: '你很小就明白，退让换不来活路。',
    combat: { atk: 6, spd: 3 },
    reputation: -6
  },
  steadfast: {
    name: '凡骨坚韧',
    desc: '没有惊人的天赋，只有一次次咬牙撑下来的筋骨。',
    combat: { hp: 12, def: 4 }
  }
};

const STAGES = [
  {
    age: 6,
    title: '启蒙',
    prompt: '六岁那年，你第一次记住了一件事。',
    events: [
      {
        id: 'herb-child',
        title: '药庐拾草',
        desc: '你被寄养在药庐，替老药翁晒药、碾药。药香熏了整整一年。',
        tags: ['herb', 'kind'],
        backgrounds: ['herbalist', 'mortal'],
        effects: { combat: { hp: 6, def: 2, mp: 6, sense: 1 }, bond: 'oldHerbalist', location: 'shenshou_valley' }
      },
      {
        id: 'lost-trail',
        title: '山道迷路',
        desc: '你追一只野兔跑进山里，天黑后才循着溪声摸回家。',
        tags: ['wild'],
        backgrounds: ['hunter', 'mortal'],
        effects: { combat: { spd: 3, mDef: 2, mp: 6 }, location: 'caixia_wilds' }
      },
      {
        id: 'school-window',
        title: '私塾旁听',
        desc: '你趴在私塾窗外听周夫子讲书，被赶了三次也没走。',
        tags: ['scholar'],
        backgrounds: ['mortal', 'merchant', 'clan'],
        effects: { combat: { mDef: 4, mp: 12 }, bond: 'teacher' }
      },
      {
        id: 'market-errand',
        title: '市集帮工',
        desc: '你替钱掌柜跑腿，第一次学会看秤、辨成色、藏住脸上的心思。',
        tags: ['market'],
        backgrounds: ['merchant', 'rogue'],
        effects: { luck: 1, stones: 15, bond: 'marketBoss', location: 'qingniu_market' }
      },
      {
        id: 'cold-house',
        title: '寒门早熟',
        desc: '家里揭不开锅，你学会了把半碗粥分成两顿吃。',
        tags: ['steadfast'],
        backgrounds: ['mortal'],
        effects: { combat: { hp: 6, def: 2, mDef: 2, mp: 6 } }
      },
      {
        id: 'clan-archive',
        title: '族谱旧事',
        desc: '你在祠堂翻到一页被虫蛀过的族谱，上面有一个被划掉的名字。',
        tags: ['clan'],
        backgrounds: ['clan'],
        effects: { combat: { mp: 6, sense: 1 }, stones: 20, bond: 'clanElder' }
      },
      {
        id: 'temple-rain',
        title: '荒庙避雨',
        desc: '你在一座荒庙里躲雨，捡到一枚温热的旧铜钱。',
        tags: ['lucky'],
        effects: { luck: 2 }
      },
      {
        id: 'demon-dream',
        title: '魔影入梦',
        desc: '每逢雷雨，你都会梦见一片血色的雾和一双没有眼白的眼睛。',
        tags: ['demon'],
        backgrounds: ['outcast'],
        effects: { combat: { mp: 6, sense: 1 }, heartDemon: 3 }
      }
    ]
  },
  {
    age: 9,
    title: '初涉',
    prompt: '九岁那年，你开始明白山外还有另一种活法。',
    events: [
      {
        id: 'hunt-first',
        title: '随猎入山',
        desc: '赵猎户带你进了青牛山，你第一次看见妖兽留下的爪印。',
        tags: ['wild'],
        backgrounds: ['hunter', 'mortal'],
        effects: { combat: { spd: 6 }, bond: 'hunter', location: 'caixia_wilds' }
      },
      {
        id: 'herb-poison',
        title: '药庐识毒',
        desc: '你把一株断肠草当成柴胡，老药翁一巴掌打掉了你手里的药。',
        tags: ['herb'],
        backgrounds: ['herbalist', 'mortal'],
        effects: { combat: { hp: 6, def: 2, mDef: 2, mp: 6 }, bond: 'oldHerbalist' }
      },
      {
        id: 'market-apprentice',
        title: '坊市学徒',
        desc: '你在灵材铺里站了半年柜台，见过修士为一株草争得面红耳赤。',
        tags: ['market'],
        backgrounds: ['merchant', 'rogue'],
        effects: { luck: 1, stones: 30, bond: 'marketBoss', location: 'qingniu_market' }
      },
      {
        id: 'copy-scripture',
        title: '抄经换米',
        desc: '你替周夫子抄经，抄到手指发肿，也把那些字记进了心里。',
        tags: ['scholar'],
        backgrounds: ['mortal', 'clan'],
        effects: { combat: { mDef: 4, mp: 12 }, bond: 'teacher' }
      },
      {
        id: 'clan-trial',
        title: '族中试炼',
        desc: '族中让孩子在祠堂前扎马步，你撑到了最后一个。',
        tags: ['clan', 'steadfast'],
        backgrounds: ['clan'],
        effects: { combat: { hp: 6, atk: 3, def: 2 }, bond: 'clanElder' }
      },
      {
        id: 'protect-beggar',
        title: '街头护弱',
        desc: '你替一个被抢了馍的小乞儿出头，挨了两拳，也多了个记你好的朋友。',
        tags: ['kind'],
        effects: { combat: { atk: 3 }, bond: 'beggar', location: 'qingniu_town' }
      },
      {
        id: 'secret-breath',
        title: '偷学吐纳',
        desc: '你躲在柴房后，照着路过修士的样子吸气、吐气，竟真的觉得胸口发热。',
        tags: ['sect', 'lucky'],
        effects: { combat: { mp: 12, sense: 2 } }
      },
      {
        id: 'blood-witness',
        title: '目睹血案',
        desc: '你看见两个修士在巷子里斗法，其中一人被一剑钉在墙上。',
        tags: ['ruthless', 'demon'],
        effects: { combat: { spd: 3 }, heartDemon: 4 }
      }
    ]
  },
  {
    age: 12,
    title: '立志',
    prompt: '十二岁那年，你做出了第一个真正属于自己的选择。',
    events: [
      {
        id: 'outer-sect',
        title: '拜入外门',
        desc: '你被七玄门收作记名弟子，第一次拿到属于自己的吐纳口诀。',
        tags: ['sect'],
        backgrounds: ['sect'],
        effects: { combat: { mp: 12, sense: 2 }, bond: 'sectSenior', location: 'qixuanmen_gate' }
      },
      {
        id: 'root-awaken',
        title: '灵根初显',
        desc: '一次高烧之后，你能看见自己指尖逸出的淡淡灵光。',
        tags: ['root'],
        effects: { combat: { mDef: 2, mp: 12, sense: 1 }, rootElement: 'wood' }
      },
      {
        id: 'beast-encounter',
        title: '山中遇妖',
        desc: '你在雾林里撞见一头受伤的妖狼，它没有扑上来，只是盯着你看了很久。',
        tags: ['wild'],
        effects: { combat: { atk: 3, spd: 3 }, location: 'caixia_wilds' }
      },
      {
        id: 'dan-room',
        title: '丹房打杂',
        desc: '你在丹房替人扇火，记住了每一味药材下锅的顺序。',
        tags: ['herb'],
        backgrounds: ['herbalist'],
        effects: { combat: { hp: 6, def: 2 }, items: [{ id: 'spirit_herb', qty: 2 }], location: 'shenshou_valley' }
      },
      {
        id: 'caravan',
        title: '商队远行',
        desc: '你跟着商队走了一趟镜州城，第一次见到真正的坊市与拍卖会。',
        tags: ['market'],
        backgrounds: ['merchant'],
        effects: { luck: 1, stones: 50, bond: 'marketBoss', location: 'jingzhou_city' }
      },
      {
        id: 'cold-study',
        title: '寒窗苦读',
        desc: '你借来一本残破的《引气诀》，在油灯下抄了整整三个月。',
        tags: ['scholar'],
        effects: { combat: { mDef: 4, mp: 12 }, skills: ['引气诀'] }
      },
      {
        id: 'bullied',
        title: '被同门欺辱',
        desc: '高年级弟子抢走了你的灵石，你没有告状，只是在夜里把牙咬得更紧。',
        tags: ['ruthless'],
        backgrounds: ['sect'],
        effects: { combat: { atk: 6 }, reputation: -3 }
      },
      {
        id: 'fox-save',
        title: '救下灵狐',
        desc: '你从猎户的套索里放走一只白狐，它临走前回头看了你一眼。',
        tags: ['lucky', 'kind'],
        effects: { luck: 2, bond: 'fox' }
      }
    ]
  },
  {
    age: 15,
    title: '风起',
    prompt: '十五岁那年，你第一次真正站在了危险面前。',
    events: [
      {
        id: 'sect-contest',
        title: '宗门小比',
        desc: '你在外门小比里撑过了三场，名字第一次被记在榜上。',
        tags: ['sect'],
        backgrounds: ['sect'],
        effects: { combat: { spd: 3, mp: 6, sense: 1 }, stones: 40, reputation: 10, bond: 'sectSenior' }
      },
      {
        id: 'secret-herb',
        title: '秘境采药',
        desc: '你跟着采药队进了一处废谷，带回了三株品相极好的灵草。',
        tags: ['herb'],
        backgrounds: ['herbalist'],
        effects: { combat: { hp: 6, def: 2 }, items: [{ id: 'spirit_herb', qty: 3 }], location: 'shenshou_valley' }
      },
      {
        id: 'stone-gamble',
        title: '坊市赌石',
        desc: '你用攒了半年的灵石赌了一块原石，切开时里面竟真有一缕灵光。',
        tags: ['market', 'lucky'],
        backgrounds: ['merchant'],
        effects: { luck: 2, stones: 80, location: 'qingniu_market' }
      },
      {
        id: 'beast-raid',
        title: '妖兽袭村',
        desc: '一头妖兽冲进青牛镇，你护着几个孩子躲进祠堂，直到天亮。',
        tags: ['kind'],
        effects: { combat: { atk: 6 }, reputation: 10, bond: 'villager', location: 'qingniu_town' }
      },
      {
        id: 'skill-fragment',
        title: '功法残篇',
        desc: '你在旧书摊上翻到半卷火系术法残篇，边缘还留着前人的批注。',
        tags: ['scholar', 'sect'],
        effects: { combat: { mDef: 2, mp: 6 }, skills: ['火球术'] }
      },
      {
        id: 'demon-hunt',
        title: '魔修追杀',
        desc: '一个满身血气的魔修在巷口拦住了你，你靠着对地形的熟悉才逃出生天。',
        tags: ['demon', 'wild'],
        backgrounds: ['outcast'],
        effects: { combat: { spd: 6 }, heartDemon: 5 }
      },
      {
        id: 'wanderer-meet',
        title: '结识游侠',
        desc: '你在酒肆里和一个游方剑客比了一场，输得很难看，却被他请了一顿酒。',
        tags: ['wild'],
        effects: { combat: { spd: 3 }, bond: 'wanderer', location: 'qingniu_town' }
      },
      {
        id: 'clan-marriage',
        title: '家族联姻',
        desc: '族中长辈提起一门亲事，你第一次意识到自己也是家族棋盘上的一枚子。',
        tags: ['clan'],
        backgrounds: ['clan'],
        effects: { luck: 1, stones: 100, reputation: 8, bond: 'clanElder' }
      }
    ]
  },
  {
    age: 16,
    title: '启程',
    prompt: '十六岁那年，你终于要离开熟悉的地方，踏上自己的仙途。',
    events: [
      {
        id: 'qixuanmen-gate',
        title: '山门晨钟',
        desc: '你背着药篓站在七玄门山门前，晨钟惊起满山寒鸦。',
        tags: ['sect'],
        backgrounds: ['sect', 'mortal'],
        effects: { combat: { mp: 6, sense: 1 }, bond: 'sectSenior', location: 'qixuanmen_gate' }
      },
      {
        id: 'qingniu-inn',
        title: '暮色投店',
        desc: '暮色压在青瓦屋檐上，你揣着几块灵石在客栈与药铺之间停下脚步。',
        tags: ['market'],
        backgrounds: ['rogue', 'mortal', 'merchant'],
        effects: { luck: 1, stones: 20, location: 'qingniu_town' }
      },
      {
        id: 'market-lights',
        title: '坊市灯火',
        desc: '坊市沿河铺开，灵草与符箓在暮色里泛着微光，你第一次觉得自己离修行很近。',
        tags: ['market'],
        backgrounds: ['merchant', 'rogue'],
        effects: { luck: 1, stones: 30, bond: 'marketBoss', location: 'qingniu_market' }
      },
      {
        id: 'valley-dew',
        title: '药谷晨露',
        desc: '神手谷的药香浓得化不开，你决定在这里先落下脚。',
        tags: ['herb'],
        backgrounds: ['herbalist'],
        effects: { combat: { hp: 6, def: 2 }, bond: 'oldHerbalist', location: 'shenshou_valley' }
      },
      {
        id: 'mist-trail',
        title: '雾林兽径',
        desc: '古木遮天，兽径上的爪印还带着湿意，你握紧了腰间的柴刀。',
        tags: ['wild'],
        backgrounds: ['hunter'],
        effects: { combat: { spd: 3 }, location: 'caixia_wilds' }
      },
      {
        id: 'red-hut',
        title: '赤雾旧棚',
        desc: '落霞谷的赤雾漫过废弃猎棚，火堆旁有一道比常人大了一圈的脚印。',
        tags: ['demon', 'wild'],
        backgrounds: ['outcast'],
        effects: { combat: { mp: 6, sense: 1 }, heartDemon: 3, location: 'sunset_valley' }
      },
      {
        id: 'old-letter',
        title: '旧友来信',
        desc: '一封没有署名的信送到你手里，上面只写着四个字：小心身后。',
        tags: ['kind', 'lucky'],
        effects: { luck: 1, reputation: 5, bond: 'wanderer' }
      },
      {
        id: 'road-far',
        title: '江湖路远',
        desc: '你没有想好要去哪里，只知道再留在原地，永远也等不到答案。',
        tags: ['lucky'],
        effects: { luck: 1, location: 'qingniu_town' }
      }
    ]
  }
];

function clampAttr(value) {
  return Math.max(0, Math.min(30, Math.round(Number(value) || 0)));
}

function randomName(gender, rng) {
  const pool = NAME_POOL[gender] || NAME_POOL.男;
  return pool[rng.int(0, pool.length - 1)];
}

function fieldLocked(locked, key, strategy) {
  if (strategy === 'auto') return false;
  if (strategy === 'manual') return true;
  return Boolean(locked?.[key]);
}

/** 根据策略解析本局最终使用的人物字段。 */
export function resolveLifeFields(base = {}, strategy = 'manual', locked = {}, seed = 1) {
  const rng = createRng(seed);
  const fields = {
    name: String(base.name || '').trim(),
    gender: base.gender === '女' ? '女' : '男',
    rootId: base.rootId,
    rootElements: Array.isArray(base.rootElements) ? [...base.rootElements] : [],
    backgroundId: base.backgroundId,
    traitId: base.traitId
  };

  if (!fields.name || !fieldLocked(locked, 'name', strategy)) {
    if (!fields.name || strategy !== 'manual') fields.name = randomName(fields.gender, rng);
  }
  if (!fieldLocked(locked, 'gender', strategy)) {
    fields.gender = rng.int(0, 1) === 1 ? '女' : '男';
    if (!fields.name || strategy === 'auto') fields.name = randomName(fields.gender, rng);
  }
  if (!fieldLocked(locked, 'root', strategy)) {
    const root = ROOTS[rng.int(0, ROOTS.length - 1)] || ROOTS[2];
    fields.rootId = root.id;
    fields.rootElements = normalizeRootElements(root, []);
  } else {
    const root = ROOTS.find((item) => item.id === fields.rootId) || ROOTS[2];
    fields.rootId = root.id;
    fields.rootElements = normalizeRootElements(root, fields.rootElements);
  }
  if (!fieldLocked(locked, 'background', strategy)) {
    fields.backgroundId = BACKGROUNDS[rng.int(0, BACKGROUNDS.length - 1)].id;
  }
  if (!fieldLocked(locked, 'trait', strategy)) {
    fields.traitId = TRAITS[rng.int(0, TRAITS.length - 1)].id;
  }
  return fields;
}

function scoreEvent(event, fields, priorTags, rng) {
  let score = rng.int(0, 2);
  if (event.backgrounds?.includes(fields.backgroundId)) score += 6;
  for (const tag of event.tags || []) {
    if (priorTags.includes(tag)) score += 2;
  }
  return score;
}

/** 为某一轮生成三张人生事件卡。 */
export function buildLifeStage(index, { fields, priorTags = [], seed = 1, salt = 0 } = {}) {
  const stage = STAGES[Math.max(0, Math.min(STAGES.length - 1, index))];
  const rng = createRng((seed + index * 7919 + salt * 104729) >>> 0);
  const ranked = stage.events
    .map((event) => ({ event, score: scoreEvent(event, fields, priorTags, rng) }))
    .sort((a, b) => b.score - a.score);
  const picked = [];
  for (const item of ranked) {
    if (picked.length >= 3) break;
    if (picked.some((entry) => entry.event.id === item.event.id)) continue;
    picked.push(item);
  }
  return {
    age: stage.age,
    title: stage.title,
    prompt: stage.prompt,
    options: picked.map((item) => ({
      ...item.event,
      age: stage.age,
      summary: lifeOptionSummary(item.event)
    }))
  };
}

export function lifeOptionSummary(event) {
  const effects = event?.effects || {};
  const parts = [];
  for (const [key, value] of Object.entries(effects.combat || {})) {
    parts.push(`${COMBAT_LABELS[key] || key}+${clampAttr(value)}`);
  }
  if (effects.luck) parts.push(`气运+${clampAttr(effects.luck)}`);
  if (effects.stones) parts.push(`灵石+${Math.round(effects.stones)}`);
  if (effects.items?.length) {
    parts.push(
      `物品 ${effects.items
        .map((item) => `${ITEMS[item.id]?.name || item.id}×${item.qty || 1}`)
        .join('、')}`
    );
  }
  if (effects.skills?.length) parts.push(`习得 ${effects.skills.join('、')}`);
  if (effects.bond && BONDS[effects.bond]) parts.push(`结识${BONDS[effects.bond].name}`);
  if (effects.rootElement && ROOT_ELEMENTS[effects.rootElement]) {
    parts.push(`${ROOT_ELEMENTS[effects.rootElement].name}灵根亲和`);
  }
  if (effects.location) {
    const scene = START_SCENES.find((item) => item.id === effects.location);
    if (scene) parts.push(`可能落脚${scene.name}`);
  }
  return parts.join(' · ') || '一段无人知晓的旧事';
}

function talentFor(choices) {
  const counts = new Map();
  for (const choice of choices) {
    for (const tag of choice.tags || []) counts.set(tag, (counts.get(tag) || 0) + 1);
  }
  const dominant = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'steadfast';
  const talent = TALENTS[dominant] || TALENTS.steadfast;
  const rareEvents = choices.filter((choice) => choice.rarity === 'rare').length;
  const score = (counts.get(dominant) || 0) + rareEvents;
  const rarity = score >= 4 ? 'superior' : score >= 2 ? 'fine' : 'common';
  return {
    key: dominant,
    name: talent.name,
    desc: talent.desc,
    combat: { ...(talent.combat || {}) },
    luck: Number(talent.luck) || 0,
    stones: talent.stones || 0,
    reputation: talent.reputation || 0,
    heartDemon: talent.heartDemon || 0,
    rarity,
    rarityName: TALENT_RARITY_LABELS[rarity] || TALENT_RARITY_LABELS.common
  };
}

/** 汇总五次选择，生成可直接写入存档的前半生数据。 */
export function completeLifePath(fields, choices, { strategy = 'manual' } = {}) {
  const picked = (choices || []).filter(Boolean).slice(0, LIFE_AGES.length);
  const combat = {};
  const items = [];
  const skills = [];
  const flags = {};
  const tags = [];
  const bonds = new Map();
  let luck = 0;
  let stones = 0;
  let reputation = 0;
  let heartDemon = 0;
  let rootElements = [...(fields.rootElements || [])];
  const locations = new Map();

  for (const choice of picked) {
    const effects = choice.effects || {};
    for (const [key, value] of Object.entries(effects.combat || {})) {
      combat[key] = (combat[key] || 0) + clampAttr(value);
    }
    luck += clampAttr(effects.luck);
    stones += Math.round(Number(effects.stones) || 0);
    reputation += Math.round(Number(effects.reputation) || 0);
    heartDemon += Math.round(Number(effects.heartDemon) || 0);
    for (const item of effects.items || []) {
      if (item?.id) items.push({ id: item.id, qty: Math.max(1, Math.round(Number(item.qty) || 1)) });
    }
    for (const skill of effects.skills || []) {
      if (skill && !skills.includes(skill)) skills.push(skill);
    }
    for (const [key, value] of Object.entries(effects.flags || {})) flags[key] = value;
    for (const tag of choice.tags || []) {
      if (!tags.includes(tag)) tags.push(tag);
    }
    if (effects.bond && BONDS[effects.bond]) {
      const bond = BONDS[effects.bond];
      bonds.set(bond.name, { ...bond });
    }
    if (effects.rootElement && !rootElements.includes(effects.rootElement)) {
      rootElements.push(effects.rootElement);
    }
    if (effects.location) locations.set(effects.location, (locations.get(effects.location) || 0) + 1);
  }

  const talent = talentFor(picked);
  for (const [key, value] of Object.entries(talent.combat || {})) {
    combat[key] = (combat[key] || 0) + clampAttr(value);
  }
  luck += clampAttr(talent.luck);
  stones += talent.stones || 0;
  reputation += talent.reputation || 0;
  heartDemon += talent.heartDemon || 0;

  const root = ROOTS.find((item) => item.id === fields.rootId) || ROOTS[2];
  rootElements = normalizeRootElements(root, rootElements);

  const location = [...locations.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const fallback = startSceneIdsFor(fields.backgroundId)[0] || START_SCENES[0].id;
  const startSceneId = START_SCENES.some((scene) => scene.id === location) ? location : fallback;

  const story = picked
    .map((choice) => `${choice.age}岁，${choice.title}`)
    .join('；');
  const summary = story ? `${story}。` : '';

  return {
    strategy,
    includesTalent:true,
    fields: { ...fields, rootElements },
    choices: picked.map((choice) => ({
      age: choice.age,
      title: choice.title,
      desc: choice.desc,
      tags: [...(choice.tags || [])],
      effects: choice.effects || {}
    })),
    combat,
    luck,
    stones,
    items,
    skills,
    flags,
    rootElements,
    reputation,
    heartDemon,
    talent,
    bonds: [...bonds.values()],
    startSceneId,
    summary,
    tags
  };
}

export function stageCount() {
  return STAGES.length;
}
