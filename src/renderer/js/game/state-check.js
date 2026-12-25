const STONE_GAIN_PATTERN =
  /(接过|获得|得了|得到|收入|收下|捡到|捡了|拾得|进账|入账|赚了|挣了|赏了|赠了)[^。！？\n]{0,16}灵石|灵石[^。！？\n]{0,16}(收入|入账|到手|进账|收好)/;
const STONE_LOSS_PATTERN =
  /(花费|花去|花了|用了|付出|付了|交给|递给|耗去|花掉|损失|丢了|被抢|扣去)[^。！？\n]{0,16}灵石/;
import { looksLikeItemGain, looksLikeItemLoss } from './protocol.js';

const HP_LOSS_PATTERN = /(受伤|吐血|重创|气血翻涌|伤势加重|被击中|挨了一掌|挨了一剑|昏死|昏迷)/;
const SPIRIT_LOSS_PATTERN = /(灵力|法力)[^。！？\n]{0,6}(耗尽|枯竭|见底|不济)|丹田空空/;
const REPUTATION_PATTERN =
  /(声望|名声)[^。！？\n]{0,8}(大增|大振|提升|上涨|下降|受损|扫地|鹊起|远扬)/;
const KARMA_PATTERN = /(因果|业障|功德)[^。！？\n]{0,8}(增加|加重|减少|消散|缠身)/;
const COMBAT_PATTERN = /(扑了上来|攻了过来|拔剑相向|祭出飞剑|斗在一处|交上手|杀意骤起)/;
const TIME_PATTERN =
  /(次日|翌日|第二天|隔日|三日后|两日后|数日后|几日后|半月后|一月后|数月后|数日之间|接下来(?:几|数|半|一|两|三|四|五)(?:天|日|月)|一连(?:几|数|三|两|四|五)(?:天|日)|过了(?:几|数|三|两|半|一|四|五)[^。！？\n]{0,2}(?:天|日|月|年)|转眼(?:间)?[^。！？\n]{0,6}(?:天|日|月|年)|一夜(?:过去|之后)|半个月后)/;
const PRACTICE_PATTERN =
  /(练习|钻研|反复|亲手|施展|绘制|炼制|淬炼|控火|温养|照看|照料|打磨|琢磨|请教|听火|守炉|画符|布阵|驯养|烹制|播种|育苗|修炼)/;
const SKILL_LEARN_PATTERN =
  /(?:习得|学会|领悟|参悟|掌握)[^。！？\n]{0,14}(?:功法|剑诀|刀法|术法|神通|法门|口诀|技能|秘术)/;
const PROMISE_PATTERN = /(承诺|许诺|约定|发誓|立誓|保证)/;
const QUEST_PATTERN =
  /(任务完成|完成(?:了)?(?:这|那)?(?:一)?(?:桩|件)?任务|接下(?:了)?(?:这|那)?(?:一)?(?:桩|件)?(?:任务|差事)|接取任务|委托你)/;
const EXP_PATTERN =
  /(修为|功力|境界)[^。！？\n]{0,8}(?:大进|精进|提升|暴涨|增长|更进一步)/;

const ART_HINTS = [
  { id: 'talisman', label: '符箓', pattern: /(符箓|画符|制符|符纸)/ },
  { id: 'formation', label: '阵法', pattern: /(阵法|布阵|阵盘|阵旗)/ },
  { id: 'alchemy', label: '炼丹', pattern: /(炼丹|丹炉|成丹|丹火|药液|控火|听火|守炉)/ },
  { id: 'forge', label: '炼器', pattern: /(炼器|锻造|铸器|淬火|炉火)/ },
  { id: 'puppet', label: '傀儡', pattern: /(傀儡|炼傀|机关傀)/ },
  { id: 'beast', label: '御兽', pattern: /(御兽|灵兽|驯服|收服)/ },
  { id: 'cooking', label: '灵膳', pattern: /(灵膳|烹制|烹饪|做饭|熬粥)/ },
  { id: 'planting', label: '种植', pattern: /(种植|药圃|播种|育苗|灵田|照料灵草)/ }
];

/**
 * 叙事是否明确写了较长时间流逝。
 */
export function hasTimePassage(text) {
  return TIME_PATTERN.test(String(text || ''));
}

/**
 * 对比本回合叙事与状态增量，找出“剧情写了、状态没更新”的可疑项。
 * 只做提示，不直接改状态。
 */
export function detectStateIssues(
  narrative,
  delta = {},
  { parseErrors = 0, hasStateBlock = true } = {}
) {
  const text = String(narrative || '');
  const issues = [];
  const seen = new Set();
  const push = (kind, textContent, severity = 'warn') => {
    if (!kind || seen.has(kind)) return;
    seen.add(kind);
    issues.push({ kind, text: textContent, severity });
  };

  if (parseErrors > 0) {
    push('parse', '状态块解析失败，本回合数值可能未更新', 'error');
  }

  const playerFocused = /(?:你|自己|自身)/.test(text);

  const hasTime = Number(delta.timeAdvance) > 0 || Number(delta.timeHours) > 0;
  if (hasTimePassage(text) && !hasTime) {
    push('time', '剧情提到时间流逝，但状态块没有 timeAdvance / timeHours');
  }

  if (playerFocused) {
    if (STONE_GAIN_PATTERN.test(text) && !Number.isFinite(delta.stones)) {
      push('stones-gain', '剧情提到获得灵石，但状态块没有记录灵石增加');
    }
    if (STONE_LOSS_PATTERN.test(text) && !Number.isFinite(delta.stones)) {
      push('stones-loss', '剧情提到花费或失去灵石，但状态块没有记录灵石减少');
    }
    if (looksLikeItemGain(text) && !Array.isArray(delta.addItems)) {
      push('items-gain', '剧情提到获得物品，但状态块没有 addItems，储物袋不会更新');
    }
    if (looksLikeItemLoss(text) && !Array.isArray(delta.removeItems)) {
      push('items-loss', '剧情提到失去或消耗物品，但状态块没有 removeItems');
    }
    if (HP_LOSS_PATTERN.test(text) && !Number.isFinite(delta.hp)) {
      push('hp', '剧情提到受伤或气血受损，但状态块没有记录 hp');
    }
    if (SPIRIT_LOSS_PATTERN.test(text) && !Number.isFinite(delta.spirit)) {
      push('spirit', '剧情提到灵力枯竭，但状态块没有记录 spirit');
    }
    if (REPUTATION_PATTERN.test(text) && !Number.isFinite(delta.reputation)) {
      push('reputation', '剧情提到声望变化，但状态块没有记录 reputation');
    }
    if (KARMA_PATTERN.test(text) && !Number.isFinite(delta.karma)) {
      push('karma', '剧情提到因果或功德变化，但状态块没有记录 karma');
    }
    if (COMBAT_PATTERN.test(text) && !delta.encounter) {
      push('encounter', '剧情出现交手描写，但状态块没有 encounter');
    }
    if (PRACTICE_PATTERN.test(text)) {
      const proficiency =
        delta.proficiency && typeof delta.proficiency === 'object' ? delta.proficiency : {};
      for (const art of ART_HINTS) {
        if (!art.pattern.test(text)) continue;
        if (Number(proficiency[art.id]) > 0) continue;
        push(
          `proficiency-${art.id}`,
          `剧情提到练习${art.label}，但状态块没有 proficiency.${art.id}`
        );
      }
    }
    if (
      SKILL_LEARN_PATTERN.test(text) &&
      !Array.isArray(delta.skills) &&
      !Array.isArray(delta.skillDefs) &&
      !delta.studyUpdates?.length && !delta.storyPractice?.length
    ) {
      push('skill', '剧情提到习得或领悟功法，但状态块没有 skills / skillDefs');
    }
    if (PROMISE_PATTERN.test(text) && !Array.isArray(delta.memoryAdd)) {
      push('memory', '剧情出现承诺或约定，但状态块没有写入 memoryAdd');
    }
    if (QUEST_PATTERN.test(text) && !Array.isArray(delta.quests)) {
      push('quest', '剧情提到任务进展，但状态块没有 quests');
    }
    if (EXP_PATTERN.test(text) && !Number.isFinite(delta.exp)) {
      push('exp', '剧情提到修为精进，但状态块没有记录 exp');
    }
  }

  if (!hasStateBlock && issues.length) {
    issues.unshift({
      kind: 'state-missing',
      severity: 'error',
      text: '本回合没有状态块，剧情中的变化可能全部未写入'
    });
  }

  return issues;
}
