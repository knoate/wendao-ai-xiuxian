import { nearby, localSceneRule } from './local-scene.js';
import {holdings} from './npc-assets.js';
import { present, sceneRule, sceneContext } from './npc-scene.js';
import {lifeSummary,publicLives} from './autonomy.js';
import {petText} from './spirit-care.js';
import {ecologyContext} from './ecology.js';
import {foundationText,foundationRule} from './foundation.js';
import {lineageText,speciesRule} from './bestiary.js';
import {profileRule,factionContext} from './faction-book.js';
import {legendaryContext} from './legend.js';
import {mythicContext,stoneText} from './mythic.js';
import {ensembleContext,societyRules} from './ensemble.js';
import {storyBatch,eventContext} from './story-events.js';
import { worldNewsPrompt } from './world-news.js';
import { episodePrompt } from './npc-episode.js';
import { guildContext } from './guild.js';
import { renown } from './marks.js';
import { tempestContext } from './tempest.js';
import { relicContext } from './relic-history.js';
import { heritageText } from './heritage.js';
import { STUDY_RULE, studyText } from './story-study.js';
import { narrativeGuide, narrativePrefs, choiceLimit, choiceRules } from './narration.js';
import { extractSpeakerNames } from '../util/dialogue.js';
import { DESIGN_HINT } from './skill-design.js';
import {
  ITEMS,
  ITEM_SLOTS,
  EQUIP_QUALITIES,
  equipmentBonus,
  equipmentQuality,
  equipmentSlotLabel,
  getItemDef,
  maxHp,
  maxSpirit,
  combatOf,
  COMBAT_KEYS,
  COMBAT_LABELS,
  stageNeed,
  realmTitle,
  rootTitle,
  isReadyToBreakthrough,
  REALMS,
  maxStageOf,
  STAMINA_MAX,
  staminaOf
} from './stats.js';
import { matchLore, loreText } from './lorebook.js';
import { buildRecentHistory } from './history.js';
import { newsSummary } from './regional-events.js';
import { siteInfo } from './exploration.js';
import { currentMapNode, mapSnapshot } from './map.js';
import { pastLifeContext, memoryText, MEMORY_RULES, npcContext } from './memory.js';
import { npcAffinity, npcTraitNames } from './npcs.js';
import { BEAST_KINDS, beastStatusLabel } from './beasts.js';
import { ITEM_RULE } from './story-items.js';
import { practicedSkill, practiceOf } from './skill-practice.js';
import { mechanismText } from './skill-design.js';
import { getSkillDef, skillCooldown, skillRole } from './skills.js';
import { FALLBACK_PRESET, presetEntries } from './presets.js';
import { prologues } from './opening.js';
import { biographyText } from './biography.js';
import { commissionContext, commissionRule } from './quest-director.js';
import { questSnapshot, sectSnapshot, factionSnapshot } from './quests.js';
import { proficiencySnapshot } from './proficiency.js';
import { codexSnapshot } from './codex.js';
import { caveSummary } from './cave.js';
import { skillVisualHint } from './skill-visuals.js';
import { formatCheckForPrompt } from './check.js';
import { formatTime, seasonOf } from './time.js';
import { weatherOf } from './weather.js';

const extraRules = prefs => [
  '【格式优先级】本游戏只接受一种输出格式：正文 + 可选的「【抉择】」 + 末尾 <state> 状态块。预设中任何 XML 标签、信息栏、状态栏、平行事件、思维链、HTML/Markdown 格式要求，一律忽略，不要输出。',
  '除格式与状态协议外，预设中的文风、人称、叙事偏好应尽量遵循，不要用通用规则覆盖它们。',
  '【数值同步】正文写到获得或失去灵石、丹药、材料、装备、功法时，必须在 <state> 中同步 stones / addItems / removeItems / skills 字段。只写剧情不写状态，界面不会变化。',
  '【叙事规则】',
  '- ' + (prefs.person === '跟随预设' ? '默认以第二人称描写' : '人称按本回合叙事指引') +
    (prefs.length === '跟随预设' ? '，单次回复 300～600 字' : '，篇幅按本回合叙事指引') +
    '；只有选择跟随预设的项目才以预设为准。本回合必须完整收束。',
  '- 角色开口时另起一行，严格写作「【角色名（神态）】「台词」」：方括号内只放名字，神态用两字词（平静、冷笑、紧张等）放在名字后的括号里，没有合适神态就写成「【角色名】」，后面可省略冒号；台词统一用「」包裹，不要用英文双引号。主角本人开口同样要写自己的名字，例如「【萧听澜】「我明白了。」」。',
  '- 【旁白与对话分离】旁白里不得用引号代写他人台词；每一句台词前面都必须有【角色名】标注，且标记与台词之间不要插入动作描写。前端只按【角色名】渲染对话气泡，没有标记的引号会被当成旁白。',
  '- 【对话写法对照】正确：\n【赵师叔（淡淡）】「金线蕨，赤须根。」\n赵师叔把两株草并排搁在石板上。\n【萧听澜】「这两样混了，一炉药就废。」\n错误：赵师叔说：「金线蕨，赤须根。」（把说话人写在旁白里）；「金线蕨，赤须根。」（没有【角色名】）。\n每次输出前逐句自检：只要正文里出现「」，它的正前方必须有【角色名】，否则把那句改成不带引号的旁白。',
  '- 玩家代演权限按本回合叙事指引执行，不替玩家做关键决定。',
  '- 行动检定由系统自动完成：正文不要自行掷骰、不要虚构检定数值，也不要要求玩家去点检定；若本轮收到【行动检定】，必须严格按其成败叙事。',
  '- 需要行动选项时，在正文后另起一行写【抉择】，再用阿拉伯数字逐行编号；数量以本回合叙事指引为准。',
  '- 不使用现代词汇、Markdown 标题、代码块或表情符号。',
  '- 修为增量以「当前状态」中的单层需求为尺度：寻常修炼约半成至一成，机缘或苦修两至三成，单回合不超过该层需求的三成；同一小层通常需三至五个回合积累，不要连续回合晋层。'
].join('\n');

const MAP_RULES = [
  '【舆图协议】若本回合抵达、发现或改变地点，在 <state> 中加入（无变化则省略）：',
  '"mapAdd":[{"name":"新地名","type":"town|sect|wilds|market|secret|ruin","desc":"一句话描述","danger":0-5,"links":["相邻地名"],"x":0-100,"y":0-100}]',
  '"mapUpdate":[{"target":"原地名","name":"新名（可选）","desc":"…","danger":2,"status":"normal|ruined|occupied|secret|unstable","links":["新打通的地点"],"unlink":["被阻断的地点"]}]',
  '"mapDiscover":["地名"]',
  '"mapMove":"地名"，按实际方式选 travelMode：foot 徒步、mount 骑乘、sword 御剑、ship 飞舟、gate 传送阵、blink 瞬移。普通赶路由系统扣除时间和资源，禁止重复结算。',
  '"placeAdd":[{"node":"已在地图上的地点","places":[{"name":"内部小地点","type":"library|training|alchemy|forge|hall|courtyard|shop|garden|cave|wild|pavilion","desc":"一句话描述"}]}]',
  '进入宗门、城镇、坊市、秘境等有内部区域的地点时，可按剧情补充藏经阁、演武堂、丹房、任务堂等小地点；每回合最多补充一处地点的两至三个小地点，已有同名不要重复。',
  '宗门辖下的山峰、洞府、药园、别院等从属地点，应通过 placeAdd 记在该宗门名下，不要用 mapAdd 另立为顶层地点；玩家可在舆图中进入宗门后查看这些内部地点。',
  '地点被毁、占据、封锁、易主，或道路打通、中断时用 mapUpdate；发现新地点用 mapAdd 或 mapDiscover。',
  'mapMove 用于正文中已经发生的位移：被掳、传送、坠入秘境等非自愿移动，或玩家明确说要前往/返回某地（如“回剑鸣峰”“去开隆府”）。mapMove 可写顶层地点名，也可写宗门内部地点名（如“剑鸣峰”），系统会自动进入对应宗门；玩家只是打开舆图自行赶路时，不要输出 mapMove。',
  '正文若写到玩家已抵达、返回或进入某处（包括宗门内部地点），必须在 <state> 用 mapMove 同步；若正文所在地点与「当前状态」的「地点」不一致，本回合必须用 mapMove 修正，否则地图会停留在旧地点。'
].join('\n');

const PLAYER_STATE_RULES = [
  '【主角状态协议】主角的境界、修为、气血、灵力、灵石、物品与身份，一律以「当前状态」为准；正文不得把主角写成其他境界，也不得写出与当前数量不符的灵石、丹药或材料。',
  '写到修炼、瓶颈、壁垒或突破时，必须按当前境界换算：若当前是炼气三层，只能写冲击四层或三层圆满，不能写“冲击三层壁垒”；修为未满时不得直接写突破成功。',
  '修为达到本层需求时，系统会立即自动晋入下一层（无需手动突破）。若本回合给出的修为足以晋层，正文必须在本回合内写出晋层结果，并以新境界收尾，不能停在“门槛前”“只差临门一脚”；若修为不足以晋层，不得写“灵气已满”“壁障已破”或“修为圆满”。',
  '精力用于赶路、斗法与采集：低于 30 会疲惫（攻防身法与修炼收益下降），归零时无法再长途赶路；正文写到长途赶路、连续劳作或力竭时应体现疲惫，玩家打坐、住店或回洞府歇息后恢复。',
  '主角已经学会的功法、技能、百艺、身份与洞府，不得写成不会或没有；未学会的内容也不得凭空写出。',
  '主角的门派身份只以「当前状态」的「门派」一栏为准：显示「无门无派」时，主角没有加入任何宗门，任何人不得称主角为某门派弟子、传人、长老，也不得因衣着、所在地或世界书资料默认其门派；若剧情需要他人误认，须写成猜测、试探或客套称呼，并允许主角否认。',
  '主角加入、退出或改换门派，必须由剧情明确发生，并在 <state> 的 sect 中同步；不得只在正文里口头归属某一门派。',
  '正文中发生灵石、物品、修为、境界变化时，必须在 <state> 同步对应字段。',
  '若正文写出了玩家本人晋层或晋境结果（如“炼气三层”），必须在同一回合的 <state> 中给出足以晋层的 exp，否则不得在正文写出晋层；境界文字与数值必须一致。',
  '同一物品反复出现时必须沿用「当前状态」中已有的物品 id 与名称，不得为同一物改名或另造新 id，避免重复堆叠。',
  '主角的十一项基础属性（物攻、物防、脚力、法攻、法防、法力、神识、物理穿透、法术穿透、气运、魅力）由境界决定：只有晋层或突破时才会变化。正文与 <state> 都不得自行加减这些基础数值，也不得因奇遇、丹药、功法、装备而改写；装备与功法的加成由系统按点数另算。伤势、疲惫造成的是「当前剩余」属性的临时降低，正文可写其变弱，却不得写成永久提升或永久下降。'
].join('\n');

const LIFE_PATH_RULES = [
  '【前半生】「当前状态」中的「前半生」是开局五轮推演形成的既定履历，包括出身、羁绊、天赋与关键经历。',
  '正文可以自然引用这些旧事、人物与地点，但不得改写、删除或凭空替换；玩家主动回溯时，须按原履历展开。',
  '「天赋」是前半生形成的固有特质，不得在未发生剧情的情况下被否定、替换或转赠。'
].join('\n');

const WORLD_PULSE_RULES = [  '【世界动态】「当前状态」中的「世界动态」是远方同时发生之事：相识之人在别处修炼、赶路、接差事或起冲突，各地也有异象与见闻。',
  '世界动态、众生近况与本旬地讯仅作背景。只有玩家主动打听、交谈得知、游历时亲历，或事件直接影响主角时才自然带出相关内容。不要在段末例行播报。',
  '世界动态中的人物不能凭空出现在玩家面前；若要相遇，须写出合理的赶路、传讯或偶遇过程。世界动态不得替玩家做决定，也不得强行改变玩家当前所在的场景。',
  '玩家可以前往、干预或追查这些动态；若剧情因此改变，照常同步人物、地点、时间与状态。'
].join('\n');

const TIME_RULES = [
  '【时间协议】剧情经过数个时辰（交谈、用饭、打坐、疗伤、等待）时，在 <state> 中加入 "timeHours":小时数（1-24），同回合只输出一次。',
  '明确跨日或更久（赶路、闭关、疗伤、等待数日）时，改用 "timeAdvance":天数（1-30）；timeHours 与 timeAdvance 同回合只输出一个。',
  '普通对话、短暂停留可用 "timeHours":1；一场斗法不额外推进天数。',
  '叙事写到“三日后”“半月后”“闭关一月”时，必须同步 timeAdvance，否则游戏日期不会变化；跨月、跨季、跨年应在正文中体现。',
  '当前月份、日期以「当前状态」中的时间为准：若状态是 1 月，正文就不能写成十月、腊月或正月；提到腊月（十二月）、冬月（十一月）等旧历月份时，必须先按当前月份换算，绝不可自行改月。',
  '剧情涉及节日、门派大比、考核等日期时，先按当前日期计算“还有多久”，再写进正文；若既有设定与当前日期冲突，以当前日期为准调整说法。',
  '叙事要符合当前时辰：清晨、正午、黄昏、深夜的光线与人物活动不同，不要全天都写成同一时辰。'
].join('\n');

const NPC_RULES = [
  foundationRule,
  '已知人物的年龄和明确境界以日历演化为准，禁止凭空跳阶。人物近况中的打算尚未实现，除非主角亲见或有人告知，不得让主角自动知晓私事。',
  '【人物协议】这个世界不为玩家一人而转动：有名有姓的人物和主角一样，有自己的境界、命格、本领与人生，不会因为与主角为敌就变弱，也不会因为亲近主角就凭空变强。剧情出现新的有名有姓的人物，或重要人物的身份、境界、势力、关系、近况变化时，在 <state> 中加入（无变化则省略）：',
  '"npcs":[{"name":"姓名","gender":"男|女","age":20,"realm":"炼气三层","identity":"身份","faction":"门派或势力","location":"所在地","personality":"性格","appearance":"外貌","traits":["命格id"],"life":{"origin":"出身来历","past":"过往经历","goal":"自己的所求所图"},"relationship":"陌生|友善|亲近|敬重|爱慕|敌视|仇敌|畏惧","affinity":0,"note":"近况与对玩家的态度","skills":[{"name":"术法名","type":"attack|poison|stun|heal","power":30,"value":8,"turns":3,"chance":30,"desc":"一句描述","element":"metal|fire|water|wood|thunder|ice|wind|earth|dark|light","effect":{"preset":"burst|slash|bloom|beam|storm|shield","projectile":"orb|blade|bolt|none","color":"#aabbcc"}}]}]',
  sceneRule,
  '人物的战力由境界、根基与命格决定，与主角同一套规则，不需要另写属性；境界写清楚，战力便自动落在对应区间。',
  'traits 为该人物自己的命格，填命格 id，最多三个；凡人可以没有。命格属于人物本身，不会因主角需要而增减。',
  'life 写这个人物自己的人生：origin 出身来历，past 过往经历（可以是与主角无关的旧事），goal 他自己的所求所图，不要写成只围绕主角转的附庸。已有人物这些字段未变化时省略。',
  'affinity 为 -100 到 100 的好感度，随剧情互动变化，只在变化时输出。',
  '已收录的人物再次登场时，必须延续前文的关系、称呼、语气与已知信息，不得表现得像初次见面；若人物故意装作不识，须在旁白中写明其用意。',
  '有战斗手段的人物请给出 1-3 个技能：attack 用 power 表示威力，poison/heal 用 value 表示每回合毒伤或治疗量，stun 用 turns 表示定身回合；element 与 effect 可选，用于战斗特效；凡人不填。人物在剧情里习得新本领时追加到 skills，旧本领保留。',
  '只记录有名有姓、会再次出现的人物；每回合最多两人，不要重复输出已有同名人物，更新时只填变化的字段。'
].join('\n');

const BEAST_RULES = [
  speciesRule,
  '认主灵兽的修炼、血脉、渡劫及化形只由本地结算。已化形者可用原名与玩家对话，保留其性格和契约，不要另建同名人物。',
  '【灵兽与傀儡协议】剧情出现新的灵兽、妖兽，灵兽认主，或主角炼制、获得傀儡时，在 <state> 中加入（无变化则省略）：',
  '"beasts":[{"name":"名字或称呼","kind":"spirit|puppet","species":"种族或形制","rank":"境界或品阶","status":"wild|friendly|bonded|lost","location":"所在地","abilities":["能力或天赋"],"note":"来历与当前状态"}]',
  'kind=spirit 为灵兽，kind=puppet 为主角炼制或操控的傀儡。status：wild 未驯、friendly 亲近、bonded 认主（傀儡为已炼化）、lost 失散。',
  '只记录剧情中确实出现、收服或炼制的对象；每回合最多三个，已有同名时只填变化字段，不要重复创建。普通野兽若未被收服也值得记录时，status 用 wild。'
].join('\n');

const PROFICIENCY_RULES = [
  '【百艺协议】主角修习符箓、阵法、炼丹、炼器、傀儡、御兽、灵膳、种植、医修九门百艺。',
  '剧情中主角实际练习、钻研、施展或得到精妙指点时，在 <state> 中加入（未涉及则省略）：',
  '"proficiency":{"talisman":1-5,"formation":1-5,"alchemy":1-5,"forge":1-5,"puppet":1-5,"beast":1-5,"cooking":1-5,"planting":1-5,"medicine":1-5}',
  '数值为本回合增量，单门最多 5，合计不超过 10；只对剧情中确有实践的门类加值，不要凭空提升，也不要每回合机械地全部加点。',
  '熟练度会影响实际玩法：炼丹/符箓更易额外成丹成符，炼器更易出高品阶，种植影响采药收获，灵膳影响丹药恢复，阵法影响突破成功率，御兽/傀儡影响斗法攻防。'
].join('\n');



const SKILL_RULES = [
  '【技能协议】主角通过传承、藏经阁研读玉简、师授指点、闭关顿悟，或反复练习并成功施展一门有名字的术法时，视为习得，必须在当回合授予；只有主角实际学成才授予，尝试、失败、仅得秘籍、他人施法均不授予，不得覆盖已有功法或技能。',
  '授予时在 <state> 中加入（无授予则省略）：',
  '"skillDefs":[{"kind":"active|passive|art","name":"不超过16字","element":"metal|fire|water|wood|thunder|ice|wind|earth|dark|light","desc":"一句描述"}]',
  DESIGN_HINT, STUDY_RULE,
  `主动技能可另加 "visual":"特效id" 指定专属像素演出（可选）：${skillVisualHint()}。未指定时按属性与名称自动匹配。`,
  '主动技能（kind=active）另加："cost":5-30,"power":8-40,"effect":{"preset":"burst|slash|bloom|beam|storm|shield","projectile":"orb|blade|bolt|none","color":"#RRGGBB"}；护体、增益类辅助技能 preset 用 shield。',
  '威力与消耗要匹配：cost 至少约为 power 的四成（如 power 20 至少 cost 8，power 35 至少 cost 14）；不要写低耗高威的术法，系统会把消耗抬到下限。',
  'element 必须与名称、描述一致：含火/焰/焚写 fire，冰/霜写 ice，雷/电写 thunder，剑/木/藤写 wood，水/潮写 water，土/岩写 earth，金/锋写 metal，风/羽写 wind，魔/血/幽写 dark；名称指向明确时系统按名称纠正。',
  '主动技能可另加 "cooldown":0-3：小术法 0，中等术法 1，高威力、群攻与护体术法 2，极少数大招 3；未填由系统按威力与用途自动推导。',
  '主动技能可另加 "target":"single|all"：群攻、横扫、范围术法写 all，power 按单体填写，游戏按目标数衰减；普通术法可省略或写 single。',
  '被动技能（kind=passive）与功法（kind=art）另加："passive":{"atk":1-10,"def":1-10,"hp":10-80,"spirit":5-60,"agi":1-5}，至少一项，不要填 cost/power/effect。',
  '被动加成要克制：单门被动最多两项、功法最多三项，不要五维全加；系统会按预算压缩超出部分，写得多反而每项都被削。',
  '功法与被动来自传承、闭关、顿悟、历练、体悟、血脉觉醒；有名字的攻击或辅助术法来自玉简、秘籍、师授、反复练习成功。',
  '不要用改一个字的方式重复授予已有功法（如已有「流云剑诀」就不再给「流云剑法」）；同类术法请写清新意与差异。',
  '若正文已经明确写出主角新学的术法名称并成功施展，不要只写旁白而漏掉 skillDefs；新授予会自动加入 skills，不要重复输出同名。'
].join('\n');

const CODEX_RULES = [
  '【万物谱协议】剧情中出现有名有姓的灵草、灵材、法器丹药或丹方，并说明其功效、用途或配方时，在 <state> 中加入（无新增则省略）：',
  '"codexAdd":[{"kind":"herb|material|item|formula","name":"不超过24字","grade":"品阶或稀有度（可选）","effect":"功效或用途","desc":"一句补充","source":"出处（可选）","materials":[{"name":"材料名","qty":1}]}]',
  '灵草写清功效与可采地点；材料写清用途；法器丹药写清作用；丹方必须列出所需材料，材料会一并收入万物谱。kind=formula 时 effect 写炼成之物的功效。',
  '只收录正文实际出现并说明过的内容，每回合最多三条；已有同名条目时只补充新信息，不要重复创建。'
].join('\n');

const ILLUSTRATION_RULES = [
  '【插图协议】遇到有明确画面感的场景时，可插入一处插图标记，单独成行：',
  '[[插图：具体画面描述｜标题｜标签]]',
  '画面描述要写清人物、动作、法器或术法、环境与光影；标题不超过12字；标签2-4个，用顿号分隔。',
  '示例：[[插图：少年立于飞舟船头，掌舵破空，云海翻涌、灵光成罩｜掌舵破空｜豪迈、轻快、疾速]]',
  '关键动作、重要人物登场、山川洞府、独特氛围与有意思的日常片段都可配图；纯心理活动或无场景的过渡不要插图。可为不同场景各插一处，同一段落只插一处，一般不超过四处，不必每回合都用。标记不要放进【抉择】或 <state>。'
].join('\n');

const BATTLE_RULES = [
  '宗门大比、好友切磋在主角实际上场开打时也要写明对手原名，点到为止，独占一行写 [[交手]]。仅邀约、报名、观赛不触发。',
  '【战斗协议】剧情一旦进入不可避免的交手、伏击或妖兽扑杀，正文必须停在交手一瞬：最后一句话只能写到兵器出鞘、术法将发或对方扑至面前，随后另起一行写 [[交手]]，再输出 <state>，并在 <state> 中加入（无战斗则省略）：',
  '"encounter":{"name":"敌方姓名","tier":0-3,"desc":"一句话战况"}',
  '[[交手]] 之后的战斗过程、胜负、死伤、掉落全部由斗法系统结算；玩家直接要求「开战」「动手」「进入战斗」时同样只写到交手在即并输出 encounter，不得预先叙写任何交手过程。',
  '成群妖兽围杀时，可在 encounter 中另加 "enemies":[{"name":"同伙姓名","tier":0-3}]，含主敌在内最多 3 个，名字互不相同；单打独斗省略该字段。',
  'tier 表示高出玩家的大境界数，必须严格对应：0 同境、1 高一境、2 高两境、3 高三境；小境界差不要改变 tier，用 name 与 desc 说明。筑基后期对炼气期玩家应写 tier 1，结丹写 2，元婴写 3。',
  '交手对象若是「人物」里已收录的具名人物，encounter.name 必须与他完全同名（不要加称号、不要改名），系统会直接按他自己的境界、命格与技能结算，tier 只作参考。',
  '越阶战斗必须体现境界压制：低境界者不能轻易斩杀高境界者。除非有阵法、法宝、偷袭、多人围攻等明确优势，否则跨一个大境界应以险胜、重伤、撤退或败北收场；不得在旁白中直接写死强敌，必须交给 encounter 结算。',
  '不要在同一回合写出战斗胜负、敌人死亡或战利品，也不要结算战斗造成的气血、修为、灵石变化；这些由斗法系统在战后结算并写回剧情。',
  '口角、威慑、点到即止的切磋不要触发 encounter；玩家主动选择历练寻敌时也不要输出 encounter。'
].join('\n');

const QUEST_RULES = [
  commissionRule,
  '【任务与势力协议】当剧情出现明确目标、委托、门派差事或长期追求时，在 <state> 中加入（无变化则省略）：',
  '"quests":[{"title":"不超过30字","desc":"一句说明","kind":"main|side|sect|bounty|event","faction":"所属势力","status":"active|done|failed","objectives":["目标一","目标二"],"rewards":{"exp":30,"stones":20,"contribution":10,"reputation":2}}]',
  '更新已有任务须复用摘要中的 id 和原名，不为同一任务生成新 id。纯剧情目标达成时可设 done，失败设 failed；已完成任务不重复输出。新任务可给 days（限期天数）、npc（已知委托人）、destination（交付地点），目标可用 {text,type,target,count}，type 为 collect 持有、deliver 交付扣物、kill 击败、visit 到达、realm 境界、craft 炼制、explore 探查、learn 学会、resolve 平息本旬事件。target 用准确名称，count 为数量。结构化进度与交付均由系统验证，不得代扣物品、代发奖励或提前完成。',
  '门派贡献用 "sect":{"name":"七玄门","contribution":10,"rank":"外门弟子","note":"近况"}，contribution 为本次增量，只在对门派有贡献或过失时输出。',
  '势力声望用 "factions":[{"name":"黄枫谷","type":"sect|clan|guild|court|demon|other","reputation":5,"note":"近况"}]，reputation 为本次增减量。',
  '值得载入时间线的大事可另加 "timelineAdd":[{"kind":"event|world|quest|sect|faction","title":"不超过20字","text":"一句描述"}]，每回合最多两条。'
].join('\n');

const ITEM_RULES = [
  '【物品协议】物品分丹药符箓（consumable）、炼材（material）与法宝装备（equipment）。',
  '剧情中获得已有物品时，用 "addItems":[{"id":"物品id","qty":1}]；失去时用 "removeItems"。',
  '若获得的是全新物品，须在同一 <state> 中先给出定义（每回合最多十二件）：',
  ITEM_RULE,
  '恢复或突破丹药另加 "effect":{"heal":1-200,"spirit":1-200,"breakthrough":1-30}；材料无需额外字段。',
  '装备另加 "slot":"' +
    ITEM_SLOTS.join('|') +
    '"，可选 "quality":"common|fine|superior|exquisite"，以及 "bonus":{"atk":1-20,"def":1-20,"hp":5-200,"spirit":5-120,"agi":1-8}，至少一项。',
  '新物品 id 不得与内置物品重复，定义之后即可在同一回合 addItems。',
  '正文出现“一枚/一颗/一株/一柄/一把/一张/一块/一瓶/一份 + 物品名”，或清点、列出所得时，凡是从无到有，必须逐件写成 addItems；新物品先在 itemDefs 中定义。',
  '同一回合获得多件物品时，必须全部写入，不能只写灵石或只写第一件；漏写会导致储物袋不更新。'
].join('\n');

const PASSIVE_LABELS = { atk: '攻击', def: '防御', hp: '气血', spirit: '灵力', agi: '身法' };

export const DEFAULT_CHOICE_PROMPT =
  '你是仙侠叙事中的行动顾问。依据当前剧情、人物处境与已有线索，为玩家拟出具体、可执行、彼此不同的行动选项，能自然推动下一段剧情；不要替玩家决定，也不要重复最近已经做过的行动。';

function nextStageTitle(player) {
  const realmIndex = Math.max(0, Math.min(REALMS.length - 1, Number(player?.realm) || 0));
  const stage = Math.max(0, Number(player?.stage) || 0);
  if (stage < maxStageOf(realmIndex)) {
    return realmTitle({ ...player, realm: realmIndex, stage: stage + 1 });
  }
  if (realmIndex + 1 >= REALMS.length) return '飞升';
  return realmTitle({ ...player, realm: realmIndex + 1, stage: 0 });
}

function passiveText(def) {
  return Object.entries(def?.passive || {})
    .map(([key, value]) => `${PASSIVE_LABELS[key] || key} +${value}`)
    .join('，');
}

const NPC_SNAPSHOT_LIMIT = 8;
const INVENTORY_SNAPSHOT_LIMIT = 18;
const CUSTOM_ITEM_SNAPSHOT_LIMIT = 20;
const BEAST_SNAPSHOT_LIMIT = 8;

function npcSnapshotScore(npc, state) {
  let score = 0;
  if (npc.companion) score += 10000;
  if (present(state,npc)) score += 5000;
  const affinity = npcAffinity(npc);
  score += Math.abs(affinity) * 8;
  if (npc.relationship && npc.relationship !== '陌生') score += 1200;
  const updated = Number(npc.updatedTurn);
  if (Number.isFinite(updated)) {
    const age = Math.max(0, (Number(state.turn) || 0) - updated);
    score += Math.max(0, 900 - age * 30);
  }
  if (npc.note) score += 80;
  return score;
}

function compactNpcs(state) {
  const all = Array.isArray(state.npcs) ? state.npcs : [];
  if (!all.length) return '无';
  const ranked = all
    .map((npc, index) => ({ npc, index, score: npcSnapshotScore(npc, state) }))
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, NPC_SNAPSHOT_LIMIT)
    .sort((a, b) => a.index - b.index);
  const lines = ranked.map(({ npc }) => {
    const known = [npc.gender,npc.age && npc.age+'岁',npc.realm, npc.identity,npc.personality?.slice(0,20),npc.appearance?.slice(0,25), npc.relationship, lifeSummary(npc), foundationText(npc)].filter(Boolean).join('·');
    const assets=npc.assets?holdings(state,npc):null;
    const belongings=assets?['随身'+(assets.背包.slice(0,4).join('、')||'无'),assets.装备.join('、'),assets.功法.join('、'),assets.近期收支.at(-1)].filter(Boolean).join('·'):'';
    const affinity = `好感${npcAffinity(npc)}`;
    const traits = npcTraitNames(npc);
    const traitText = traits.length ? `·命:${traits.slice(0, 2).join('/')}` : '';
    const skillText = npc.skills?.length
      ? `·技:${npc.skills.slice(0, 2).map((skill) => skill.name).join('/')}`
      : '';
    const goal = npc.life?.goal ? `·求:${String(npc.life.goal).slice(0, 20)}` : '';
    const note = npc.note ? `·${String(npc.note).slice(0, 24)}` : '';
    return `${npc.name}${npc.alias?'（称呼：'+npc.alias+'）':''}（${known ? `${known}·` : ''}${affinity}${traitText}${skillText}${goal}${note}${belongings?'·'+belongings:''}${
      npc.companion ? '，同行' : ''
    }）`;
  });
  const omitted = all.length - ranked.length;
  return `${lines.join('；')}${omitted > 0 ? `；等${omitted}人未列` : ''}`;
}

function compactInventory(state) {
  const all = Array.isArray(state.inventory) ? state.inventory : [];
  const entries = all
    .filter((item) => item && item.id && Number(item.qty) > 0)
    .map((item) => {
      const def = getItemDef(state, item.id) || {};
      return {
        id: item.id,
        qty: Math.round(Number(item.qty)) || 0,
        name: def.name || item.id,
        kind: def.kind || 'misc',
        value: Number(def.value) || 0
      };
    });
  if (!entries.length) return '空';
  const priority = { equipment: 5, consumable: 4, misc: 3, material: 2 };
  const chosen = [...entries]
    .sort(
      (a, b) =>
        (priority[b.kind] || 1) - (priority[a.kind] || 1) ||
        b.value * b.qty - a.value * a.qty ||
        String(a.name).localeCompare(String(b.name), 'zh')
    )
    .slice(0, INVENTORY_SNAPSHOT_LIMIT);
  const omitted = entries.length - chosen.length;
  return `${chosen.map((item) => `${item.name}×${item.qty}`).join('、')}${
    omitted > 0 ? `；等${omitted}种未列` : ''
  }`;
}

function compactBeasts(state) {
  const all = Array.isArray(state.beasts) ? state.beasts : [];
  if (!all.length) return '无';
  const chosen = [...all].sort((a,b)=>Number(b.status==='bonded')-Number(a.status==='bonded')).slice(0, BEAST_SNAPSHOT_LIMIT);
  const lines = chosen.map((beast) => {
    const detail = [beast.species, beast.rank,lineageText(beast),petText(beast)].filter(Boolean).join('·');
    const extra = [beastStatusLabel(beast), detail, beast.status==='bonded'?state.location:beast.location].filter(Boolean).join('·');
    return `${BEAST_KINDS[beast.kind] || '灵兽'}「${beast.name}」（${extra || '来历不明'}）`;
  });
  const omitted = all.length - chosen.length;
  return `${lines.join('；')}${omitted > 0 ? `；等${omitted}只未列` : ''}`;
}

function availableItemIdList(state) {
  const owned = new Set();
  for (const item of state.inventory || []) {
    if (item?.id) owned.add(item.id);
  }
  for (const id of Object.values(state.player?.equipment || {})) {
    if (id) owned.add(id);
  }
  const custom = Object.entries(state.customItems || {});
  custom.sort(([idA, defA], [idB, defB]) => {
    const ownedA = owned.has(idA) ? 1 : 0;
    const ownedB = owned.has(idB) ? 1 : 0;
    if (ownedA !== ownedB) return ownedB - ownedA;
    return String(defA?.name || idA).localeCompare(String(defB?.name || idB), 'zh');
  });
  const shownCustom = custom.slice(0, CUSTOM_ITEM_SNAPSHOT_LIMIT);
  const parts = [...Object.entries(ITEMS), ...shownCustom].map(
    ([id, def]) => `${id}（${def?.name || id}）`
  );
  const omitted = custom.length - shownCustom.length;
  return `${parts.join('、')}${omitted > 0 ? `、等${omitted}个自定义物品未列` : ''}`;
}

function compactWorldPulse(state) {
  const history = Array.isArray(state.worldPulse) ? state.worldPulse : [];
  const entries = history.slice(-3);
  const local = history.slice(0, -3).reverse().find(e => e.location && e.location === state.location);
  if (local && !entries.some(e => e.location === state.location)) entries.unshift(local);
  if (!entries.length) return '暂无';
  return entries
    .map((entry) => {
      const place = entry.location ? `${entry.location}：` : '';
      return `第${entry.turn}回合，${place}${entry.text}${entry.ai ? '（据'+entry.source+'，待核实：'+(entry.clue || '消息真伪')+'）' : ''}`;
    })
    .join('；');
}

export function buildSnapshot(state,focus='',{separateOrigin=false}={}) {
  const relics = relicContext(state);
  const player = state.player;
  const inventory = compactInventory(state);
  const equipment =
    ITEM_SLOTS.map((slot) => {
      const id = player.equipment?.[slot];
      const def = id ? getItemDef(state, id) : null;
      const name = def
        ? `${def.name}·${EQUIP_QUALITIES[equipmentQuality(def)]?.name || '凡品'}`
        : '空';
      return `${equipmentSlotLabel(slot)}：${name}`;
    }).join('　');
  const equipBonus = Object.entries({ atk: '攻击', def: '防御', hp: '气血', spirit: '灵力', agi: '身法' })
    .map(([key, label]) => [label, equipmentBonus(player, key, state)])
    .filter(([, value]) => value)
    .map(([label, value]) => `${label} +${value}`)
    .join('　') || '无';
  const npcs = compactNpcs(state);
  const beasts = compactBeasts(state);
  const combat = combatOf(player, state);
  const skills = player.skills || [];
  const roleOf = (name) => skillRole(getSkillDef(state, name));
  const arts = skills.filter((name) => roleOf(name) === 'art');
  const actives = skills.filter((name) => ['attack', 'support'].includes(roleOf(name)));
  const passives = skills.filter((name) => roleOf(name) === 'passive');
  const opening = state.opening || {};
  const currentPlace = currentMapNode(state.map);
  const openingText =
    [
      opening.backgroundName,
      prologues[opening.prologue],
      opening.traitName ? `命格「${opening.traitName}」` : '',
      opening.fortuneName ? `机缘「${opening.fortuneName}」` : '',
      opening.lifeTalentName ? `天赋「${opening.lifeTalentName}」` : ''
    ]
      .filter(Boolean)
      .join(' · ') || '未记录';
  const need = stageNeed(player);
  const remaining = Math.max(0, need - (Number(player.exp) || 0));
  const readyToBreak = isReadyToBreakthrough(player);
  return [
    `主角当前：${realmTitle(player)}（修为 ${player.exp}/${need}${
      remaining > 0
        ? `，距下一层还差 ${remaining}；修为满时自动晋入下一层`
        : readyToBreak
          ? '，已至圆满，可手动突破'
          : '，已至圆满'
    }）· 下一阶段：${nextStageTitle(player)}`,
    `时间基准：${formatTime(state.time)}——正文中的月份、节日与日期必须以此为准`,
    `道号：${state.name}`,
    `灵根：${rootTitle(player)}　开局：${openingText}`,
    separateOrigin && state.biography?.source==='ai' && state.biography.prose?.trim() ? '' : biographyText(state),
    legendaryContext(state),
    mythicContext(state),
    ensembleContext(state,focus),
    sceneContext(state),
    factionContext(state,focus),
    state.lifePath?.choices?.length
      ? `前半生：${state.lifePath.choices
          .map((choice) => `${choice.age}岁${choice.title}（${choice.desc}）`)
          .join('；')}`
      : state.lifeSummary
        ? `前半生：${state.lifeSummary}`
        : '',
    state.talent
      ? `天赋：${state.talent.name}（${state.talent.rarityName || '凡品'}）——${state.talent.desc}`
      : '',
    `境界：${realmTitle(player)}（修为 ${player.exp}/${stageNeed(player)}）${
      isReadyToBreakthrough(player) ? '　修为已至圆满，可尝试突破' : ''
    }`,
    `气血：${player.hp}/${maxHp(player, state)}　灵力：${player.spirit}/${maxSpirit(player, state)}　精力：${staminaOf(player)}/${STAMINA_MAX}${
      staminaOf(player) < 30 ? '（疲惫）' : ''
    }`,
    `寿元：${player.age}/${player.lifespan}　心魔：${player.heartDemon || 0}`,
    `属性：${COMBAT_KEYS.map((key) => `${COMBAT_LABELS[key]} ${combat[key]}`).join('　')}　气运 ${
      player.luck ?? 5
    }　魅力 ${player.charm ?? 5}`,
    `灵石：${stoneText(player)}　声望：${player.reputation}`,
    `功法：${arts.join('、') || '无'}`,
    `百艺：${proficiencySnapshot(state)}`,
    guildContext(state),
    pastLifeContext(state,focus),
    renown(state),
    relics ? '宝物因果（仅知情者可提及，旧闻不得重复发奖）'+relics : '',
    `法宝与传承：${heritageText(state)}。残卷须在储物袋合卷研习。认主、器灵苏醒、淬炼和共鸣以系统记录为准，不得重复消耗材料。`,
    `参悟中：${studyText(state)}。门槛未满足不得写成学会，主角亲自研习时写明招式名、收获与是否入门。`,
    `主动技能：${actives.join('、') || '无'}`,
    `被动技能：${passives.join('、') || '无'}`,
    `物品：${inventory}`,
    `万物谱：${codexSnapshot(state)}`,
    `装备：${equipment}`,
    `装备加成：${equipBonus}`,
    `地点：${state.location}${currentPlace?.desc ? `（${currentPlace.desc}）` : ''}　时间：${formatTime(
      state.time
    )}`,
    ...(caveSummary(state) ? [`洞府：${caveSummary(state)}`] : []),
    `距寿元耗尽：约 ${Math.max(0, player.lifespan - player.age)} 年`,
    `当前季节：${seasonOf(state.time)}季`,
    `天候：${weatherOf(state).name}（${weatherOf(state).desc}）`,
    ...(nearby(state).length ? ['今日此地亲见（仅供衔接，勿自动前往）：'+JSON.stringify(nearby(state))] : []),
    `人物：${npcs}`,
    `灵兽与傀儡：${beasts}`,
    publicLives(state),
    ecologyContext(state),
    tempestContext(state),
    `世界动态：${compactWorldPulse(state)}（异地消息须经传闻、书信或见证人传达，不得让主角凭空知晓。）`,
    ...(state.threads?.length ? ['因果簿（仅供叙事，禁止重复结算或代选）：'+
      state.threads.slice(-4).map(r=>r.cause+' → '+(r.result || (r.status==='ready'?'已有回音，待玩家抉择':'尚无回音'))).join('；')] : []),
    `因果：${(player.karma || []).join('；') || '无'}`,
    `任务：${questSnapshot(state,focus)}`,
    commissionContext(state),
    `门派：${sectSnapshot(state)}`,
    `势力：${factionSnapshot(state)}`,
    `舆图：${mapSnapshot(state)}。当地：${siteInfo(state)}。${newsSummary(state)}普通赶路须沿已探明道路，系统自动计时扣费。不得凭空发现目的地、绕过封锁或重复结算。跨区可用世界地图。传送阵限已到访的城镇、坊市和宗门。`
  ].join('\n');
}

/**
 * 仅生成行动选项的轻量请求：剧情与状态作上下文，格式固定，便于解析。
 */
export function buildChoiceMessages({ state, story = '', prompt = '', narration, previous = [] } = {}) {
  if (!choiceLimit(narration)) return [];
  const avoid = previous.filter(s=>typeof s === 'string').slice(0,5).map(s=>s.slice(0,40)).join('、');
  const resources = state ? actionResources(state) : '';
  const custom = String(prompt || '').trim() || DEFAULT_CHOICE_PROMPT;
  const storyText = String(story || '').trim().slice(-1600);
  const snapshot = state ? eventContext(storyBatch(state))+'\n'+buildSnapshot(state) : '';
  return [
    {
      role: 'system',
      content: `${custom}\n${choiceRules(narration)}\n\n【输出格式】只输出行动选项，每行一个，以「1. 」「2. 」等顺序编号，每项不超过 20 字；不要输出解释、标题、【抉择】、状态块或其它内容。`
    },
    {
      role: 'user',
      content: `【当前状态】\n${snapshot.slice(0, 1800)}\n${resources}\n${avoid ? '换个思路，避免重复上组选项：' + avoid : ''}\n【最近剧情】\n${storyText || '（无）'}`
    }
  ];
}

function actionResources(state) {
  const skills = (state.player.skills || []).filter(name=>getSkillDef(state,name)?.active);
  const carried = compactInventory(state).slice(0,220);
  return '可选行动依据：已习主动术法 ' + (skills.slice(0,12).join('、') || '无') +
    '；随身物品 ' + carried + '。有合适资源时可给出一种对应行动，不必强行使用。';
}

function applyMacros(text, { state }) {
  const userName = state?.name || '你';
  return String(text || '')
    .replace(/\{\{char\}\}/gi, () => userName)
    .replace(/\{\{user\}\}/gi, () => userName)
    .replace(/\{\{persona\}\}/gi, '')
    .replace(/\{\{scenario\}\}/gi, '')
    .replace(/\{\{description\}\}/gi, '')
    .replace(/\{\{personality\}\}/gi, '')
    .replace(/\{\{mesExamples\}\}/gi, '');
}

export function buildMessages({
  state,
  loreEntries,
  preset,
  userInput,
  historyLimit = 10,
  choicePrompt = '',
  narration,
  check = null,
  individualNpcs=false,
  narrativeOnly = false
}) {
  const activePreset = preset || FALLBACK_PRESET;
  const prefs = narrativePrefs(narration);
  const optionsEnabled = choiceLimit(prefs) > 0;
  const recentText = state.history.slice(-4).map((message) => message.content).join('\n');
  const loreMatches = matchLore(loreEntries, `${recentText}\n${userInput}`, { budget: 1500 });
  const skills = state.player.skills || [];
  const roleOf = (name) => skillRole(getSkillDef(state, name));
  const arts = skills.filter((name) => roleOf(name) === 'art');
  const actives = skills.filter((name) => ['attack', 'support'].includes(roleOf(name)));
  const passives = skills.filter((name) => roleOf(name) === 'passive');

  // 内置模板旧版自带固定人称、代演和选项要求。定制条目原样保留。
  const presetContent = content => {
    if (content !== FALLBACK_PRESET.prompts.sys) return content;
    const style = prefs.style === '跟随预设' ? '用凝练克制的古典仙侠白话，重意境与细节。' : '';
    return '你是《问道》的叙事者。' + style + '每回合推进一小段情节，避免现代词汇与网络用语。';
  };
  const entries = presetEntries(activePreset)
    .filter((entry) => entry.enabled)
    .map((entry) => ({
      role: entry.role,
      position: entry.position === 'post' ? 'post' : 'pre',
      content: applyMacros(presetContent(entry.content), { state }).trim()
    }))
    .filter((message) => message.content);
  const toMessage = ({ position, ...message }) => message;
  const preEntries = entries.filter((entry) => entry.position !== 'post').map(toMessage);
  const postEntries = entries.filter((entry) => entry.position === 'post').map(toMessage);

  const rulesParts = [
    extraRules(prefs),
    ...(narrativeOnly ? [] : [
      `【状态格式】\n${activePreset.prompts?.formatGuide || FALLBACK_PRESET.prompts.formatGuide}`,
      MAP_RULES, TIME_RULES, PLAYER_STATE_RULES, LIFE_PATH_RULES,
      NPC_RULES, BEAST_RULES, PROFICIENCY_RULES, MEMORY_RULES,
      SKILL_RULES, CODEX_RULES, ITEM_RULES
    ]),
    WORLD_PULSE_RULES,
    ILLUSTRATION_RULES,
    ...(optionsEnabled && String(choicePrompt || '').trim()
      ? [`【行动选项偏好】${String(choicePrompt).trim()}`]
      : []),
    narrativeOnly
      ? '【战斗协议】主角实际开始宗门大比或好友切磋（点到为止，仅邀约、观赛不算）、不可避免的交手或玩家明确开战时，写明敌方原名，停在出手前，末尾独占一行写 [[交手]]。禁止预写交锋、结果、奖励或选项。口角、威慑、点到为止或历练寻敌不触发。'
      : BATTLE_RULES,
    ...(narrativeOnly ? [] : [QUEST_RULES,profileRule, `【可用物品 id】${availableItemIdList(state)}`]),
    `【功法】${
      arts
        .map((name) => {
          const def = getSkillDef(state, name);
          const bonus = passiveText(def);
          return `${name}（${def?.desc || '自悟之法'}${bonus ? `，${bonus}` : ''}）`;
        })
        .join('；') || '尚无'
    }`,
    `【主动技能】${
      actives
        .map((name) => {
          const def = practicedSkill(state.player, name, getSkillDef(state, name));
          const role = skillRole(def) === 'support' ? '辅助' : '攻击';
          const cost = def?.active ? `，耗灵 ${def.active.cost}，威力 ${def.active.power}` : '';
          const cooldown = def?.active ? `，冷却 ${skillCooldown(def)} 回合` : '';
          return `${name}（${role}，${practiceOf(state.player,name).title}${cost}${cooldown}${def?.mechanic ? "，可能触发：" + mechanismText(def) : ""}${def?.desc ? `，${def.desc}` : ''}）`;
        })
        .join('；') || '尚无'
    }`,
    `【被动技能】${
      passives
        .map((name) => {
          const def = getSkillDef(state, name);
          const bonus = passiveText(def);
          return `${name}（${def?.desc || '常驻被动'}${bonus ? `，${bonus}` : ''}）`;
        })
        .join('；') || '尚无'
    }`
  ];

  const messages = [...preEntries, { role: 'system', content: rulesParts.join('\n\n') }];

  const lore = loreText(loreMatches);
  if (lore) messages.push({ role: 'system', content: `【世界设定】\n${lore}` });

  messages.push({ role: 'system', content: `【当前状态】\n${buildSnapshot(state,userInput,{separateOrigin:true})}` });

  if (!narrativeOnly) {
    messages.push({role:'system',content:worldNewsPrompt(state)+'\n'+localSceneRule});
    const extra=!individualNpcs && episodePrompt(state);
    if (extra) messages.push({role:'system',content:extra});
  }
  if (state.summary) {
    messages.push({ role: 'system', content: `【前情提要】${state.summary}` });
  }

  const recent = recentText;
  const memory = memoryText(state,{input:userInput || '',recent});
  const people = npcContext(state,userInput || '',recent);
  if (people) messages.push({role:'system',content:people});
  if (memory) messages.push({ role: 'system', content: memory });

  messages.push(...buildRecentHistory(state, historyLimit));
  const lastHistory = state.history?.[state.history.length - 1];
  const facts=eventContext(storyBatch(state));
  if(facts) messages.push({role:'system',content:facts});
  if(lastHistory?.actionFacts) messages.push({role:'system',content:'上一行动已由规则结算，以此为准，不重做、不重复支付或发奖：'+lastHistory.actionFacts});
  if (lastHistory?.kind === 'battle') {
    messages.push({
      role: 'system',
      content: `【斗法结算锚点】上一场斗法已由系统判定并写入剧情：${String(lastHistory.battleReport?.facts || lastHistory.content).slice(
        0,
        260
      )}。本回合必须以此为准：不得改写胜负，不得重复发放战利品或再扣损失，不得把已认主的灵兽当作敌人，不得将落败等同于死亡，不得让已消耗的气血、灵力、丹药或已失去的物品复原，也不得凭空出现未获得的战利品；若对手仍存活或又有敌人赶到，必须重新按战斗协议交给系统结算。`
    });
  }
  messages.push({
    role: 'system',
    content: `【时间锚点】当前是${formatTime(state.time)}，天候${weatherOf(state).name}。本回合正文中的月份、节日、大比与考核日期必须与此一致；不得把当前月份写成其他月份，涉及旧历月份时必须先按当前日期换算。`
  });
  messages.push({
    role: 'system',
    content: `【主角状态锚点】${realmTitle(state.player)}，修为 ${state.player.exp}/${stageNeed(
      state.player
    )}${
      isReadyToBreakthrough(state.player)
        ? '（已至圆满，需手动突破）'
        : `（距下一层还差 ${Math.max(
            0,
            stageNeed(state.player) - state.player.exp
          )}；修为满时自动晋层）`
    }，下一阶段为${nextStageTitle(state.player)}；气血 ${state.player.hp}/${maxHp(
      state.player,
      state
    )}，灵力 ${state.player.spirit}/${maxSpirit(state.player, state)}，灵石 ${
      stoneText(state.player)
    }。本回合的境界、战力与物品数量不得与此冲突；写壁垒、瓶颈或突破时，只能按下一阶段来写；若本回合给出的修为足以晋层，必须写出晋层结果并以新境界收尾。`
  });
  const sect = state.player.sect;
  const identityLine = sect?.name
    ? `主角当前是${sect.name}的${sect.rank || '弟子'}，除此之外不得再把主角写成别的门派成员`
    : '主角目前无门无派，没有加入任何宗门，不得把主角称作任何门派的弟子、传人或长老';
  messages.push({
    role: 'system',
    content: `【主角身份锚点】道号${state.name}${
      state.opening?.backgroundName ? `，出身${state.opening.backgroundName}` : ''
    }；${identityLine}。身份以「当前状态」为准；他人误认时只能写成猜测、试探或客套，并允许主角否认；衣着、所在地与世界书资料都不能改变主角身份。`
  });
  messages.push({
    role: 'system',
    content:
      '【物品同步提醒】本回合正文若实际获得多件物品（灵石、丹药、玉简、法器、灵草等），必须在 <state> 中逐件写入 addItems / itemDefs，不能只写其中一部分；漏写会导致储物袋不更新。'
  });
  const recentStory = state.history.filter(m => m.role === 'assistant').at(-1);
  const speakers = extractSpeakerNames(String(recentStory?.content || '').slice(-1400))
    .map(s=>s.name).filter(n=>n !== state.name).slice(-4);
  const guide = [
    societyRules,
    narrativeGuide(state, userInput, prefs),
    speakers.length ? '上段发言者：' + speakers.join('、') + '。仅供承接称谓，是否在场以当前人物分组为准。' : '',
    optionsEnabled ? '选项可结合前述主角当前的术法和物品，勿拿世界设定中的宝物当作已有物品。' : ''
  ].filter(Boolean).join('\n');
  messages.push({role:'system',content:guide});
  if (check) {
    messages.push({ role: 'system', content: formatCheckForPrompt(check) });
  }
  messages.push({ role: 'user', content: userInput });
  if (postEntries.length) {
    messages.push(...postEntries);
    messages.push({
      role: 'system',
      content: '【格式提醒】仍须在正文末尾输出 <state>{...}</state>，状态块之外不要附加说明。'
    });
  }

  return { messages: narrativeOnly ? toNarrativeOnlyMessages(messages) : messages, loreMatches };
}

const NARRATIVE_ONLY_RULE =
  '【本回合只写正文】不要输出 <state>、JSON、状态栏或任何数值结算；角色演化、地图更新与物品变化由系统在正文之后分别调用模型结算。' +
  '正文仍须严格遵循「当前状态」中的境界、修为、气血、灵石、物品与身份，不得写出与之冲突的内容；结尾是否提供【抉择】遵循本回合叙事指引。';

/** 分阶段模式下，把提示词里所有要求输出状态块的内容剥掉，只保留叙事约束。 */
export function toNarrativeOnlyMessages(messages) {
  const next = [];
  for (const message of messages || []) {
    if (message.role !== 'system') {
      next.push(message);
      continue;
    }
    const content = String(message.content || '');
    if (!content.includes('<state>') && !content.includes('状态块')) {
      next.push(message);
      continue;
    }
    if (/【(舆图协议|物品同步提醒|格式提醒)】/.test(content)) continue;
    const stripped = content
      .split('\n')
      .filter((line) => !line.includes('<state>') && !line.includes('状态块'))
      .join('\n')
      .trim();
    if (stripped) next.push({ ...message, content: stripped });
  }
  next.push({ role: 'system', content: NARRATIVE_ONLY_RULE });
  return next;
}

export function renderPromptPreview(messages) {
  return messages
    .map((message) => {
      const label = message.role === 'system' ? '系统' : message.role === 'assistant' ? '说书人' : '你';
      return `【${label}】\n${message.content}`;
    })
    .join('\n\n————————————\n\n');
}
