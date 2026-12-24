import { BAIYI_LORE } from './baiyi-lore.js';

export const DEFAULT_SETTINGS = {
  api: {
    baseURL: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    keyCipher: ''
  },
  gen: {
    temperature: 0.9,
    topP: 1,
    maxTokens: 1200,
    battleStory: true,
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
    naiModel: 'nai-diffusion-4-5-full',
    naiSampler: 'k_euler_ancestral',
    naiNoise: 'karras',
    naiCfgRescale: 0,
    naiUcPreset: 3,
    naiQuality: false,
    naiVariety: false,
    naiUseCoords: false,
    naiPrefix: '',
    naiSuffix: 'best quality, very aesthetic, absurdres',
    naiTranslate: true,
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

export const BUILTIN_LORE = [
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

export const LEGACY_LORE = [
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

export const BUILTIN_PRESET = {
  id: 'preset_default',
  name: '默认说书人',
  prompts: {
    sys:
      '你是《问道》的叙事者。以古典仙侠白话、第二人称「你」来描写玩家的经历。文风凝练克制，重意境与细节，避免现代词汇与网络用语。每回合推进一小段情节，制造具体的阻碍、人物或机缘，但绝不替玩家做决定，也不替玩家发言。若存在明显的抉择，在正文末尾用「【抉择】1. … 2. … 3. …」列出二至三个选项。',
    formatGuide:
      '正文结束后，必须输出一段状态变更，格式为 <state>{"exp":12,"stones":-5}</state>。只写发生变化且允许的字段：hp, spirit, exp, stones, age, reputation, karma(字符串数组), addItems([{"id":"heal_pill","qty":1}]), removeItems([{"id":"heal_pill","qty":1}]), skills(字符串数组), flags(对象), npcs([{"name":"…","note":"…"}]), timeAdvance(天数), summary(一句前情提要)。数值为增量，无变化输出 <state>{}</state>。'
  },
  params: {
    temperature: 0.95,
    topP: 1,
    maxTokens: 1200
  }
};
