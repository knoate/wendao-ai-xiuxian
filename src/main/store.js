import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { safeStorage } from 'electron';
import {
  DEFAULT_BOOK_ID,
  filterLoreByBook,
  normalizeBookId,
  normalizeBookState,
  normalizeLoreEntry,
  uniqueBookName
} from './lore-books.js';
import { BAIYI_LORE } from './baiyi-lore.js';
import { readIllustrationFiles, writeIllustrationFile } from './illustration-store.js';

const DEFAULT_SETTINGS = {
  api: {
    baseURL: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    keyCipher: ''
  },
  gen: {
    temperature: 0.9,
    topP: 1,
    maxTokens: 1200,
    choicePrompt: ''
  },
  reading: {
    fontSize: 'medium',
    lineHeight: 'normal',
    width: 'normal',
    theme: 'ink',
    background: 'ink',
    reduceMotion: false
  },
  summary: {
    enabled: true,
    baseURL: '',
    model: '',
    keyCipher: '',
    temperature: 0.2,
    maxTokens: 400
  },
  update: {
    enabled: true,
    checkURL: ''
  },
  image: {
    provider: 'openai',
    baseURL: 'https://api.openai.com/v1',
    model: 'gpt-image-1',
    size: '1024x1024',
    keyCipher: '',
    style: '中国水墨仙侠风，写意留白，青绿山水，柔和雾气，电影感构图',
    negative: '低质量, 模糊, 变形, 多余手指, 文字, 水印',
    autoScene: false,
    sceneMode: 'key',
    count: 1,
    checkpoint: 'v1-5-pruned-emaonly.safetensors',
    steps: 20,
    cfg: 7,
    sampler: 'euler',
    scheduler: 'normal',
    vae: '',
    clip: '',
    seed: -1,
    timeout: 1800,
    width: 768,
    height: 512,
    workflow: ''
  }
};

const BUILTIN_LORE = [
  {
    id: 'lore_fanren_world',
    title: '凡人修仙界',
    keys: [],
    secondaryKeys: [],
    content:
      '故事发生在《凡人修仙传》的人界。修仙者吐纳灵气，境界由低至高为炼气、筑基、结丹、元婴、化神、炼虚、合体、大乘、渡劫，渡劫之后飞升灵界。人界分天南、乱星海、大晋等地域。修仙界弱肉强食，杀人夺宝、宗门倾轧司空见惯；散修若无靠山，步步杀机。寿元随境界而增：炼气约百岁，筑基二百，结丹五百，元婴千年，化神两千。',
    priority: 12,
    constant: true,
    enabled: true
  },
  {
    id: 'lore_fanren_realm',
    title: '境界与突破',
    keys: ['炼气', '筑基', '结丹', '元婴', '化神', '炼虚', '合体', '大乘', '渡劫', '天劫', '瓶颈', '突破'],
    secondaryKeys: [],
    content:
      '炼气期共十三层；筑基之后每境分初期、中期、后期、大圆满。筑基需筑基丹，结丹需结丹灵物，元婴以上更需机缘与天材地宝。大境界突破皆有瓶颈，渡劫时须承受天雷，失败轻则修为倒退、重伤，重则身死道消。',
    priority: 9,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_tiannan',
    title: '天南与越国',
    keys: ['天南', '越国', '镜州', '青牛镇'],
    secondaryKeys: [],
    content:
      '天南是人界一处修仙地域，越国为其南部小国，境内有镜州、青牛镇等地。越国修仙界以七派为首，黄枫谷、掩月宗皆在其列。凡人若有灵根，多被各派收入门下；无灵根者只能习武，或沦为散修。',
    priority: 8,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_qixuanmen',
    title: '七玄门',
    keys: ['七玄门', '彩霞山', '记名弟子', '神手谷', '厉飞雨'],
    secondaryKeys: [],
    content:
      '七玄门是越国镜州彩霞山中的江湖门派，门中多为凡俗武者，亦有低阶修仙者隐居。门内分内门、外门与记名弟子，晨钟暮鼓，戒律森严。墨大夫居于神手谷，是门中医师；厉飞雨是门中弟子，为人豪爽仗义。',
    priority: 8,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_hanli',
    title: '韩立',
    keys: ['韩立', '韩老魔', '二愣子'],
    secondaryKeys: [],
    content:
      '韩立出身越国镜州青牛镇，资质平庸，却心性坚韧、谨慎多疑，惯于谋定后动。他因缘际会入七玄门，得掌天瓶之助，一步步在天南、乱星海、大晋崛起，被同辈称为「韩老魔」。若玩家以韩立为道号，可将其视作玩家自身。',
    priority: 8,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_modaifu',
    title: '墨大夫与长春功',
    keys: ['墨大夫', '长春功', '夺舍'],
    secondaryKeys: ['神手谷'],
    content:
      '墨大夫是七玄门的神医，医术与毒术皆精，表面慈和，实则城府极深。他传韩立《长春功》，暗中却图谋夺舍。后被韩立识破反杀。神手谷是他的居所，谷中藏有不少秘密。',
    priority: 7,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_huangfeng',
    title: '黄枫谷',
    keys: ['黄枫谷', '越国七派', '开山收徒'],
    secondaryKeys: [],
    content:
      '黄枫谷是越国七派之一的修仙宗门，山门隐于枫林云海。门中炼气弟子众多，筑基修士方可为执事、长老。每逢开山收徒，有灵根者皆可一试；入门后需以宗门任务换取功法与丹药。',
    priority: 7,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_yanyue',
    title: '掩月宗',
    keys: ['掩月宗', '南宫婉', '女修'],
    secondaryKeys: [],
    content:
      '掩月宗是越国七派之一，门中多为女修，以月华与幻术见长，行事清冷而护短。南宫婉出身掩月宗，修为高绝、性情孤傲，后与韩立结为道侣。',
    priority: 7,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_luanxing',
    title: '乱星海',
    keys: ['乱星海', '星宫', '海岛'],
    secondaryKeys: [],
    content:
      '乱星海是人界东南的茫茫海域，岛屿星罗棋布，妖兽横行，散修、海族与魔道杂处。星宫是其中最大的势力，掌控传送阵与坊市。此地资源丰饶，却也杀机四伏，结丹、元婴修士亦常陨落。',
    priority: 7,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_ping',
    title: '掌天瓶',
    keys: ['掌天瓶', '小瓶', '绿液', '催熟'],
    secondaryKeys: [],
    content:
      '掌天瓶是韩立所得的神秘小瓶，能凝聚绿液，催熟灵药、加速灵草生长。此瓶来历成谜，是韩立崛起的根本依仗，绝不可轻易示人。',
    priority: 9,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_jian',
    title: '青竹蜂云剑',
    keys: ['青竹蜂云剑', '本命法宝', '飞剑'],
    secondaryKeys: [],
    content:
      '青竹蜂云剑是韩立的本命飞剑，以青竹为材、蜂云为引，成套祭炼，可化剑光、布剑阵。剑成之后随修为提升不断温养，是他在乱星海扬名的依仗。',
    priority: 7,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_dayan',
    title: '大衍诀',
    keys: ['大衍诀', '大衍神君', '神识'],
    secondaryKeys: [],
    content:
      '大衍诀是上古大衍神君所创的神识功法，专修神识，可分神念、御多宝，修炼至深处神念化形。韩立得此功法后，神识远超同阶修士。',
    priority: 6,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_zhujidan',
    title: '筑基丹',
    keys: ['筑基丹'],
    secondaryKeys: ['丹药', '坊市'],
    content:
      '筑基丹是炼气修士突破筑基的关键丹药，可大幅提升筑基成功率。此丹材料珍贵、炼制不易，各大宗门严格掌控，常以筑基丹为饵驱使炼气弟子效力。',
    priority: 6,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_dajin',
    title: '大晋',
    keys: ['大晋', '晋国'],
    secondaryKeys: ['正魔'],
    content:
      '大晋是人界最鼎盛的修仙之地，正道与魔道宗门林立，元婴、化神修士众多，坊市繁华，功法丹药远胜天南。正魔之争从未停歇，外乡修士入晋，须步步谨慎。',
    priority: 6,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_lingjie',
    title: '灵界',
    keys: ['灵界', '飞升', '天渊城'],
    secondaryKeys: [],
    content:
      '灵界是渡劫飞升之后的更高界面，灵气远胜人界，人族、妖族等势力交错。飞升修士多入天渊城，抵御界外妖潮。灵界境界更高，非人界修士所能窥测。',
    priority: 6,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_stone',
    title: '灵石',
    keys: ['灵石', '下品灵石', '中品灵石'],
    secondaryKeys: ['坊市', '交易'],
    content:
      '灵石是人界通用的货币与修炼资源，分下品、中品、上品、极品。百枚下品可换一枚中品。灵石可用于交易丹药法器，也可布设聚灵阵、催动法宝。',
    priority: 5,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_fanren_beast',
    title: '妖兽',
    keys: ['妖兽', '内丹', '妖丹'],
    secondaryKeys: ['山林', '狩猎'],
    content:
      '妖兽按阶划分，一阶对应炼气，二阶对应筑基，三阶对应结丹，依次类推。妖兽内丹是炼丹炼器的重要材料，高阶妖兽已有灵智，不可轻敌。',
    priority: 5,
    constant: false,
    enabled: true
  }
];

BUILTIN_LORE.push(...BAIYI_LORE);

const LEGACY_LORE = [
  {
    id: 'lore_world',
    title: '九州修真界',
    keys: [],
    secondaryKeys: [],
    content:
      '九州修真界，灵气自地脉升腾，凡人亦可吐纳炼气。修行分九大境界：炼气、筑基、金丹、元婴、化神、炼虚、合体、大乘、渡劫，每境九层。境界越高，寿元越长，举手投足间的威能也越可怖。',
    priority: 10,
    constant: true,
    enabled: true
  },
  {
    id: 'lore_world',
    title: '九州修真界',
    keys: [],
    secondaryKeys: [],
    content:
      '九州修真界，灵气自地脉升腾，凡人亦可吐纳炼气。修行分九大境界：炼气、筑基、结丹、元婴、化神、炼虚、合体、大乘、渡劫。炼气期共十三层，筑基之后每境又分初期、中期、后期、大圆满。境界越高，寿元越长，举手投足间的威能也越可怖。',
    priority: 10,
    constant: true,
    enabled: true
  },
  {
    id: 'lore_qingyun',
    title: '青云镇',
    keys: ['青云镇', '破庙', '镇子'],
    secondaryKeys: ['客栈', '集市'],
    content:
      '青云镇是青牛山脚下的小镇，镇中有客栈、药铺与一处香火冷清的城隍庙。镇上修士多是炼气一二层的散修，偶尔有青云宗的外门弟子路过采买。',
    priority: 6,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_stone',
    title: '灵石',
    keys: ['灵石', '下品灵石', '中品灵石'],
    secondaryKeys: ['坊市', '交易'],
    content:
      '灵石是修真界通行的货币与修炼资源。下品灵石最为常见，百枚下品可换一枚中品。灵石可用于购买丹药、法器，也可在洞府中布设聚灵阵。',
    priority: 5,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_beast',
    title: '妖兽',
    keys: ['妖兽', '妖狼', '血蝠', '野兽'],
    secondaryKeys: ['山林', '狩猎'],
    content:
      '青牛山外围多有一阶妖兽出没，如灰背妖狼、血蝠，内丹与皮毛可换灵石。妖兽性情凶戾，炼气三层以下的散修独自入山，多半有去无回。',
    priority: 5,
    constant: false,
    enabled: true
  },
  {
    id: 'lore_sect',
    title: '青云宗',
    keys: ['青云宗', '宗门', '山门'],
    secondaryKeys: ['外门', '长老', '弟子'],
    content:
      '青云宗是方圆三百里内唯一的大宗，每三年开山门收徒。外门弟子需以杂役换取功法，内门弟子方可入藏经阁。宗门戒律森严，叛宗者废去修为、逐出山门。',
    priority: 6,
    constant: false,
    enabled: true
  }
];

const BUILTIN_PRESET = {
  id: 'preset_default',
  name: '默认说书人',
  prompts: {
    sys:
      '你是《问道》的叙事者。以古典仙侠白话、第二人称「你」来描写玩家的经历。文风凝练克制，重意境与细节，避免现代词汇与网络用语。每回合推进一小段情节，制造具体的阻碍、人物或机缘，但绝不替玩家做决定，也不替玩家发言。若存在明显的抉择，在正文末尾用「【抉择】1. … 2. … 3. …」列出二至三个选项。',
    formatGuide:
      '正文结束后，必须输出一段状态变更，格式为 <state>{"exp":12,"stones":-5}</state>。只写发生变化且允许的字段：hp, spirit, exp, stones, age, reputation, karma(字符串数组), attrs(对象，如 {"wit":1}), addItems([{"id":"heal_pill","qty":1}]), removeItems([{"id":"heal_pill","qty":1}]), skills(字符串数组), flags(对象), npcs([{"name":"…","note":"…"}]), timeAdvance(天数), summary(一句前情提要)。数值为增量，无变化输出 <state>{}</state>。'
  },
  params: {
    temperature: 0.95,
    topP: 1,
    maxTokens: 1200
  }
};

let BASE = '';
let DIRS = {};
let SETTINGS_PATH = '';
let PROFILES_PATH = '';
let LORE_BOOKS_PATH = '';
let LEGACY_PATH = '';

export function initStore(userDataPath) {
  BASE = path.join(userDataPath, 'wendao-data');
  DIRS = {
    saves: path.join(BASE, 'saves'),
    lore: path.join(BASE, 'lore'),
    presets: path.join(BASE, 'presets'),
    illustrations: path.join(BASE, 'illustrations')
  };
  SETTINGS_PATH = path.join(BASE, 'settings.json');
  PROFILES_PATH = path.join(BASE, 'profiles.json');
  LORE_BOOKS_PATH = path.join(BASE, 'lore-books.json');
  LEGACY_PATH = path.join(BASE, 'legacy.json');
  for (const dir of [BASE, ...Object.values(DIRS)]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  seedDefaults();
}

export function getDataPath() {
  return BASE;
}

function seedDefaults() {
  seedLore();
  ensureLoreBooks();
  if (listJson('presets').length === 0) writeJson(fileIn('presets', BUILTIN_PRESET.id), BUILTIN_PRESET);
}

// 首次创建方案元数据，并把旧条目归入默认方案
function ensureLoreBooks() {
  const state = normalizeBookState(readJson(LORE_BOOKS_PATH, {}));
  if (!fs.existsSync(LORE_BOOKS_PATH)) writeJson(LORE_BOOKS_PATH, state);
  const known = new Set(state.books.map((book) => book.id));
  for (const entry of listJson('lore')) {
    const rawBook = typeof entry.bookId === 'string' ? entry.bookId.trim() : '';
    if (rawBook && known.has(rawBook)) continue;
    writeJson(fileIn('lore', entry.id), { ...entry, bookId: DEFAULT_BOOK_ID });
  }
}

function sameLore(a, b) {
  if (!a || !b) return false;
  return (
    ['title', 'content', 'priority', 'constant', 'enabled'].every((key) => (a[key] ?? '') === (b[key] ?? '')) &&
    JSON.stringify(a.keys || []) === JSON.stringify(b.keys || []) &&
    JSON.stringify(a.secondaryKeys || []) === JSON.stringify(b.secondaryKeys || [])
  );
}

function seedLore() {
  const markerPath = path.join(BASE, 'lore-seeded.json');
  const seeded = new Set(readJson(markerPath, []) || []);
  const fresh = !seeded.size && listJson('lore').length === 0;

  if (fresh) {
    for (const entry of BUILTIN_LORE) writeJson(fileIn('lore', entry.id), entry);
    writeJson(markerPath, BUILTIN_LORE.map((entry) => entry.id));
    return;
  }

  // 旧版内置条目若原样未改，则停用，避免与新世界书冲突
  const legacyIds = [...new Set(LEGACY_LORE.map((entry) => entry.id))];
  for (const id of legacyIds) {
    const mark = `legacy:${id}`;
    if (seeded.has(mark)) continue;
    const file = fileIn('lore', id);
    const current = readJson(file);
    const untouched = current && LEGACY_LORE.some((legacy) => legacy.id === id && sameLore(current, legacy));
    if (untouched) writeJson(file, { ...current, enabled: false });
    seeded.add(mark);
  }

  // 增量补种新版世界书，不覆盖玩家改过的同名条目
  for (const entry of BUILTIN_LORE) {
    if (seeded.has(entry.id)) continue;
    const file = fileIn('lore', entry.id);
    if (!fs.existsSync(file)) writeJson(file, entry);
    seeded.add(entry.id);
  }

  writeJson(markerPath, [...seeded]);
}

function fileIn(kind, id) {
  return path.join(DIRS[kind], `${id}.json`);
}

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  const tmp = `${file}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function listJson(kind) {
  try {
    return fs
      .readdirSync(DIRS[kind])
      .filter((name) => name.endsWith('.json'))
      .map((name) => readJson(path.join(DIRS[kind], name)))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function readSettingsRaw() {
  return { ...DEFAULT_SETTINGS, ...(readJson(SETTINGS_PATH, {}) || {}) };
}

function encryptKey(key) {
  if (!key) return '';
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return `safe:${safeStorage.encryptString(key).toString('base64')}`;
    }
  } catch {
    /* 降级为本地明文存储 */
  }
  return `plain:${Buffer.from(key, 'utf8').toString('base64')}`;
}

function decryptKey(cipher) {
  if (!cipher) return '';
  try {
    if (cipher.startsWith('safe:')) {
      return safeStorage.decryptString(Buffer.from(cipher.slice(5), 'base64'));
    }
    if (cipher.startsWith('plain:')) {
      return Buffer.from(cipher.slice(6), 'base64').toString('utf8');
    }
  } catch {
    return '';
  }
  return '';
}

export function getSettings() {
  const raw = readSettingsRaw();
  const image = { ...DEFAULT_SETTINGS.image, ...(raw.image || {}) };
  const summary = { ...DEFAULT_SETTINGS.summary, ...(raw.summary || {}) };
  const update = { ...DEFAULT_SETTINGS.update, ...(raw.update || {}) };
  const readingRaw = { ...DEFAULT_SETTINGS.reading, ...(raw.reading || {}) };
  const reading = {
    fontSize: ['small', 'medium', 'large'].includes(readingRaw.fontSize) ? readingRaw.fontSize : 'medium',
    lineHeight: ['compact', 'normal', 'loose'].includes(readingRaw.lineHeight)
      ? readingRaw.lineHeight
      : 'normal',
    width: ['narrow', 'normal', 'wide'].includes(readingRaw.width) ? readingRaw.width : 'normal',
    theme: ['ink', 'amber'].includes(readingRaw.theme) ? readingRaw.theme : 'ink',
    background: ['ink', 'paper', 'jade', 'sunset'].includes(readingRaw.background)
      ? readingRaw.background
      : 'ink',
    reduceMotion: Boolean(readingRaw.reduceMotion)
  };
  const key = decryptKey(raw.api.keyCipher);
  const imageKey = decryptKey(image.keyCipher);
  const summaryKey = decryptKey(summary.keyCipher);
  return {
    baseURL: raw.api.baseURL,
    model: raw.api.model,
    gen: raw.gen,
    reading,
    hasKey: Boolean(key),
    keyHint: key ? `${key.slice(0, 3)}****${key.slice(-4)}` : '',
    summary: {
      enabled: summary.enabled !== false,
      baseURL: summary.baseURL,
      model: summary.model,
      temperature: summary.temperature,
      maxTokens: summary.maxTokens,
      hasKey: Boolean(summaryKey),
      keyHint: summaryKey ? `${summaryKey.slice(0, 3)}****${summaryKey.slice(-4)}` : ''
    },
    update: {
      enabled: update.enabled !== false,
      checkURL: update.checkURL || ''
    },
    image: {
      provider: image.provider,
      baseURL: image.baseURL,
      model: image.model,
      size: image.size,
      style: image.style,
      negative: image.negative,
      autoScene: Boolean(image.autoScene),
      sceneMode: image.sceneMode === 'relaxed' ? 'relaxed' : 'key',
      count: Math.min(4, Math.max(1, Math.round(Number(image.count) || 1))),
      checkpoint: image.checkpoint,
      steps: image.steps,
      cfg: image.cfg,
      sampler: image.sampler,
      scheduler: image.scheduler,
      vae: image.vae,
      clip: image.clip,
      seed: image.seed,
      timeout: image.timeout,
      width: image.width,
      height: image.height,
      workflow: image.workflow,
      hasKey: Boolean(imageKey),
      keyHint: imageKey ? `${imageKey.slice(0, 3)}****${imageKey.slice(-4)}` : ''
    }
  };
}

export function setSettings(patch = {}) {
  const raw = readSettingsRaw();
  const api = { ...raw.api };
  if (typeof patch.baseURL === 'string') api.baseURL = patch.baseURL.trim();
  if (typeof patch.model === 'string') api.model = patch.model.trim();
  if (typeof patch.apiKey === 'string' && patch.apiKey.trim()) {
    api.keyCipher = encryptKey(patch.apiKey.trim());
  }
  const gen = { ...raw.gen, ...(patch.gen || {}) };
  const image = { ...DEFAULT_SETTINGS.image, ...(raw.image || {}) };
  const summary = { ...DEFAULT_SETTINGS.summary, ...(raw.summary || {}) };
  const update = { ...DEFAULT_SETTINGS.update, ...(raw.update || {}) };
  const reading = { ...DEFAULT_SETTINGS.reading, ...(raw.reading || {}) };

  if (patch.reading && typeof patch.reading === 'object') {
    if (['small', 'medium', 'large'].includes(patch.reading.fontSize)) {
      reading.fontSize = patch.reading.fontSize;
    }
    if (['compact', 'normal', 'loose'].includes(patch.reading.lineHeight)) {
      reading.lineHeight = patch.reading.lineHeight;
    }
    if (['narrow', 'normal', 'wide'].includes(patch.reading.width)) {
      reading.width = patch.reading.width;
    }
    if (['ink', 'amber'].includes(patch.reading.theme)) {
      reading.theme = patch.reading.theme;
    }
    if (['ink', 'paper', 'jade', 'sunset'].includes(patch.reading.background)) {
      reading.background = patch.reading.background;
    }
    if (typeof patch.reading.reduceMotion === 'boolean') {
      reading.reduceMotion = patch.reading.reduceMotion;
    }
  }

  if (patch.update && typeof patch.update === 'object') {
    if (typeof patch.update.enabled === 'boolean') update.enabled = patch.update.enabled;
    if (typeof patch.update.checkURL === 'string') update.checkURL = patch.update.checkURL.trim();
  }

  if (patch.summary && typeof patch.summary === 'object') {
    for (const key of ['baseURL', 'model']) {
      if (typeof patch.summary[key] === 'string') summary[key] = patch.summary[key].trim();
    }
    if (typeof patch.summary.enabled === 'boolean') summary.enabled = patch.summary.enabled;
    for (const key of ['temperature', 'maxTokens']) {
      const value = Number(patch.summary[key]);
      if (Number.isFinite(value) && value > 0) summary[key] = value;
    }
    if (typeof patch.summary.apiKey === 'string' && patch.summary.apiKey.trim()) {
      summary.keyCipher = encryptKey(patch.summary.apiKey.trim());
    }
    if (patch.summary.clearKey === true) summary.keyCipher = '';
  }

  if (patch.image && typeof patch.image === 'object') {
    for (const key of [
      'provider',
      'baseURL',
      'model',
      'size',
      'checkpoint',
      'sampler',
      'scheduler',
      'vae',
      'clip'
    ]) {
      if (typeof patch.image[key] === 'string') image[key] = patch.image[key].trim();
    }
    for (const key of ['style', 'negative', 'workflow']) {
      if (typeof patch.image[key] === 'string') image[key] = patch.image[key];
    }
    if (typeof patch.image.autoScene === 'boolean') image.autoScene = patch.image.autoScene;
    if (['key', 'relaxed'].includes(patch.image.sceneMode)) image.sceneMode = patch.image.sceneMode;
    const count = Number(patch.image.count);
    if (Number.isFinite(count)) image.count = Math.min(4, Math.max(1, Math.round(count)));
    for (const key of ['steps', 'cfg', 'width', 'height', 'timeout']) {
      const value = Number(patch.image[key]);
      if (Number.isFinite(value) && value > 0) image[key] = value;
    }
    const seed = Number(patch.image.seed);
    if (Number.isFinite(seed) && seed >= -1) image.seed = Math.round(seed);
    if (typeof patch.image.apiKey === 'string' && patch.image.apiKey.trim()) {
      image.keyCipher = encryptKey(patch.image.apiKey.trim());
    }
    if (patch.image.clearKey === true) image.keyCipher = '';
  }

  writeJson(SETTINGS_PATH, { api, gen, summary, update, reading, image });
  return getSettings();
}

export function getImageConfig() {
  const raw = readSettingsRaw();
  const image = { ...DEFAULT_SETTINGS.image, ...(raw.image || {}) };
  const imageKey = decryptKey(image.keyCipher);
  const fallbackKey = image.provider === 'openai' ? decryptKey(raw.api.keyCipher) : '';
  return { ...image, apiKey: imageKey || fallbackKey };
}

export function clearKey() {
  const raw = readSettingsRaw();
  const summary = { ...DEFAULT_SETTINGS.summary, ...(raw.summary || {}) };
  writeJson(SETTINGS_PATH, {
    ...raw,
    api: { ...raw.api, keyCipher: '' },
    summary: { ...summary, keyCipher: '' }
  });
  return getSettings();
}

export function getApiConfig(route = 'narrative') {
  const raw = readSettingsRaw();
  if (route === 'summary') {
    const summary = { ...DEFAULT_SETTINGS.summary, ...(raw.summary || {}) };
    const summaryKey = decryptKey(summary.keyCipher);
    const hasOverride = Boolean(summary.baseURL || summary.model || summaryKey);
    if (hasOverride) {
      return {
        baseURL: summary.baseURL || raw.api.baseURL,
        model: summary.model || raw.api.model,
        apiKey: summaryKey || decryptKey(raw.api.keyCipher),
        temperature: summary.temperature ?? raw.gen.temperature,
        topP: raw.gen.topP,
        maxTokens: summary.maxTokens ?? raw.gen.maxTokens
      };
    }
  }
  return {
    baseURL: raw.api.baseURL,
    model: raw.api.model,
    apiKey: decryptKey(raw.api.keyCipher),
    ...raw.gen
  };
}

function readProfiles() {
  const list = readJson(PROFILES_PATH, []);
  return Array.isArray(list) ? list : [];
}

function writeProfiles(list) {
  writeJson(PROFILES_PATH, list);
}

function publicProfile(profile) {
  const key = decryptKey(profile?.api?.keyCipher);
  return {
    id: profile.id,
    name: profile.name,
    baseURL: profile.api?.baseURL || '',
    model: profile.api?.model || '',
    gen: profile.gen || {},
    hasKey: Boolean(key),
    keyHint: key ? `${key.slice(0, 3)}****${key.slice(-4)}` : '',
    updatedAt: profile.updatedAt || ''
  };
}

export function listProfiles() {
  return readProfiles()
    .map(publicProfile)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function saveProfile(payload = {}) {
  const name = String(payload.name || '').trim();
  const baseURL = String(payload.baseURL || '').trim();
  const model = String(payload.model || '').trim();
  if (!name) throw new Error('请填写方案名称');
  if (!baseURL || !model) throw new Error('Base URL 与模型名不能为空');

  const list = readProfiles();
  let index = payload.id ? list.findIndex((item) => item.id === payload.id) : -1;
  if (index < 0) index = list.findIndex((item) => item.name === name);
  const existing = index >= 0 ? list[index] : null;

  let keyCipher = existing?.api?.keyCipher || '';
  if (typeof payload.apiKey === 'string' && payload.apiKey.trim()) {
    keyCipher = encryptKey(payload.apiKey.trim());
  } else if (!existing && payload.useCurrentKey !== false) {
    keyCipher = readSettingsRaw().api.keyCipher;
  }

  const profile = {
    id: existing?.id || randomUUID(),
    name,
    api: { baseURL, model, keyCipher },
    gen: { ...readSettingsRaw().gen, ...(payload.gen || {}) },
    updatedAt: new Date().toISOString()
  };

  if (index >= 0) list[index] = profile;
  else list.push(profile);
  writeProfiles(list);
  return publicProfile(profile);
}

export function deleteProfile(id) {
  const list = readProfiles().filter((item) => item.id !== id);
  writeProfiles(list);
  return true;
}

export function applyProfile(id) {
  const profile = readProfiles().find((item) => item.id === id);
  if (!profile) throw new Error('方案不存在');
  const raw = readSettingsRaw();
  writeJson(SETTINGS_PATH, {
    api: {
      baseURL: profile.api?.baseURL || '',
      model: profile.api?.model || '',
      keyCipher: profile.api?.keyCipher || ''
    },
    gen: { ...DEFAULT_SETTINGS.gen, ...(profile.gen || {}) },
    summary: { ...DEFAULT_SETTINGS.summary, ...(raw.summary || {}) },
    update: { ...DEFAULT_SETTINGS.update, ...(raw.update || {}) },
    reading: { ...DEFAULT_SETTINGS.reading, ...(raw.reading || {}) },
    image: { ...DEFAULT_SETTINGS.image, ...(raw.image || {}) }
  });
  return getSettings();
}

export function saveIllustration(payload) {
  return writeIllustrationFile(DIRS.illustrations, payload);
}

export function loadIllustrations(keys) {
  return readIllustrationFiles(DIRS.illustrations, keys);
}

export function listSaves() {
  return listJson('saves')
    .map((save) => ({
      id: save.id,
      name: save.name,
      turn: save.turn,
      updatedAt: save.updatedAt,
      realm: save.player?.realm ?? 0,
      stage: save.player?.stage ?? 0,
      location: save.location || '',
      age: save.player?.age ?? 0,
      summary: save.summary || ''
    }))
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function getSave(id) {
  return readJson(fileIn('saves', id), null);
}

export function putSave(state) {
  if (!state?.id) throw new Error('存档缺少 id');
  writeJson(fileIn('saves', state.id), state);
  return true;
}

export function deleteSave(id) {
  try {
    fs.unlinkSync(fileIn('saves', id));
  } catch {
    /* 文件不存在时忽略 */
  }
  return true;
}

export function saveExportData(id) {
  return getSave(id);
}

export function importSaveData(data) {
  if (!data || typeof data !== 'object' || !data.id || !data.player) {
    throw new Error('不是有效的问道存档文件');
  }
  const next = { ...data };
  if (!next.updatedAt) next.updatedAt = new Date().toISOString();
  writeJson(fileIn('saves', next.id), next);
  return next;
}

export function listKind(kind) {
  const items = kind === 'lore' ? listJson(kind).map(normalizeLoreEntry) : listJson(kind);
  return items.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh'));
}

export function saveKind(kind, item) {
  if (!item?.id) throw new Error('缺少 id');
  const data = kind === 'lore' ? normalizeLoreEntry(item) : item;
  writeJson(fileIn(kind, item.id), data);
  return data;
}

function readLegacy() {
  const raw = readJson(LEGACY_PATH, {}) || {};
  return {
    points: Math.max(0, Math.round(Number(raw.points) || 0)),
    runs: Math.max(0, Math.round(Number(raw.runs) || 0)),
    unlocked: Array.isArray(raw.unlocked)
      ? [...new Set(raw.unlocked.filter((id) => typeof id === 'string'))].slice(0, 100)
      : [],
    bestRealm: Math.max(0, Math.round(Number(raw.bestRealm) || 0)),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : ''
  };
}

export function getLegacy() {
  return readLegacy();
}

export function awardLegacy(payload = {}) {
  const legacy = readLegacy();
  const gained = Math.max(0, Math.min(500, Math.round(Number(payload.points) || 0)));
  legacy.points += gained;
  legacy.runs += 1;
  legacy.bestRealm = Math.max(
    legacy.bestRealm,
    Math.max(0, Math.min(20, Math.round(Number(payload.realm) || 0)))
  );
  if (Array.isArray(payload.unlocked)) {
    legacy.unlocked = [
      ...new Set([...legacy.unlocked, ...payload.unlocked.filter((id) => typeof id === 'string')])
    ].slice(0, 100);
  }
  legacy.updatedAt = new Date().toISOString();
  writeJson(LEGACY_PATH, legacy);
  return { ok: true, gained, ...legacy };
}

export function spendLegacy(cost) {
  const amount = Math.max(0, Math.min(999, Math.round(Number(cost) || 0)));
  const legacy = readLegacy();
  if (legacy.points < amount) return { ok: false, error: '传承点不足', ...legacy };
  legacy.points -= amount;
  legacy.updatedAt = new Date().toISOString();
  writeJson(LEGACY_PATH, legacy);
  return { ok: true, spent: amount, ...legacy };
}

function readLoreBooks() {
  const state = normalizeBookState(readJson(LORE_BOOKS_PATH, {}));
  if (!fs.existsSync(LORE_BOOKS_PATH)) writeJson(LORE_BOOKS_PATH, state);
  return state;
}

export function listLoreBooks() {
  return readLoreBooks();
}

export function listActiveLore() {
  const { activeId } = readLoreBooks();
  return filterLoreByBook(listKind('lore'), activeId);
}

export function saveLoreBook(payload = {}) {
  const state = readLoreBooks();
  const requestedId = typeof payload.id === 'string' ? payload.id.trim() : '';
  const existing = requestedId ? state.books.find((book) => book.id === requestedId) : null;

  if (existing) {
    existing.name = uniqueBookName(state.books, payload.name, existing.id);
    writeJson(LORE_BOOKS_PATH, state);
    return { ok: true, book: { ...existing }, books: state.books, activeId: state.activeId };
  }

  const book = {
    id: requestedId || `lorebook_${randomUUID().slice(0, 8)}`,
    name: uniqueBookName(state.books, payload.name),
    createdAt: new Date().toISOString()
  };
  state.books.push(book);
  if (payload.activate) state.activeId = book.id;
  writeJson(LORE_BOOKS_PATH, state);
  return { ok: true, book, books: state.books, activeId: state.activeId };
}

export function setActiveLoreBook(id) {
  const state = readLoreBooks();
  const bookId = normalizeBookId(id);
  if (!state.books.some((book) => book.id === bookId)) throw new Error('方案不存在');
  state.activeId = bookId;
  writeJson(LORE_BOOKS_PATH, state);
  return { ok: true, books: state.books, activeId: state.activeId };
}

export function deleteLoreBook(id) {
  const bookId = String(id || '').trim();
  if (!bookId || bookId === DEFAULT_BOOK_ID) throw new Error('默认方案不可删除');
  const state = readLoreBooks();
  const index = state.books.findIndex((book) => book.id === bookId);
  if (index < 0) throw new Error('方案不存在');

  state.books.splice(index, 1);
  for (const entry of listJson('lore')) {
    if (normalizeBookId(entry.bookId) === bookId) deleteKind('lore', entry.id);
  }
  if (state.activeId === bookId) state.activeId = DEFAULT_BOOK_ID;
  writeJson(LORE_BOOKS_PATH, state);
  return { ok: true, books: state.books, activeId: state.activeId };
}

export function deleteKind(kind, id) {
  try {
    fs.unlinkSync(fileIn(kind, id));
  } catch {
    /* 忽略 */
  }
  return true;
}
