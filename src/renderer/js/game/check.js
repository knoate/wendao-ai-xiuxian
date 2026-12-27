import { createRng } from '../util/rng.js';
import { COMBAT_LABELS, combatOf, realmStatRange } from './stats.js';
import { ARTS, artInfo, artPower } from './proficiency.js';

/** 判定用的都是「属性」面板上的同一套数值，气运单列。 */
export const CHECK_ATTRIBUTES = [
  { id: 'atk', name: COMBAT_LABELS.atk },
  { id: 'spd', name: COMBAT_LABELS.spd },
  { id: 'def', name: COMBAT_LABELS.def },
  { id: 'sense', name: COMBAT_LABELS.sense },
  { id: 'mp', name: COMBAT_LABELS.mp },
  { id: 'luck', name: '气运' }
];

export const CHECK_DIFFICULTIES = [
  { id: 'easy', name: '轻松', dc: 8 },
  { id: 'normal', name: '普通', dc: 12 },
  { id: 'hard', name: '困难', dc: 16 },
  { id: 'extreme', name: '极难', dc: 20 },
  { id: 'legend', name: '传说', dc: 24 }
];

function attrOf(id) {
  return CHECK_ATTRIBUTES.find((item) => item.id === id) || CHECK_ATTRIBUTES[3];
}

function difficultyOf(id) {
  return CHECK_DIFFICULTIES.find((item) => item.id === id) || CHECK_DIFFICULTIES[1];
}

function signed(value) {
  const number = Math.round(Number(value) || 0);
  return number >= 0 ? `+${number}` : `${number}`;
}

/**
 * 把属性换算成一个小的检定加值：同境界内越接近该境界上限，加值越高。
 * 十项属性动辄上千，直接当修正会彻底压过 d20，所以按境界区间归一化。
 */
export function checkAttrModifier(state, key) {
  const player = state?.player || {};
  if (key === 'luck') {
    const luck = Number(player.luck);
    return Math.max(-4, Math.min(6, Math.round((Number.isFinite(luck) ? luck : 5) - 5)));
  }
  const value = Math.max(0, Number(combatOf(player, state)?.[key]) || 0);
  const [min, max] = realmStatRange(player.realm, key);
  const span = Math.max(1, max - min);
  return Math.max(-2, Math.min(6, Math.round(((value - min) / span) * 5)));
}

/** 属性与境界提供的检定修正；属性里已含装备、被动与灵根加成。 */
export function modifierBreakdown(state, attribute, artId = '') {
  const player = state?.player || {};
  const attr = attrOf(attribute);
  const base =
    attr.id === 'luck'
      ? Math.max(0, Math.round(Number(player.luck) || 5))
      : Math.max(0, Math.round(Number(combatOf(player, state)?.[attr.id]) || 0));
  const attrMod = checkAttrModifier(state, attr.id);
  const artMod = artId ? Math.round(artPower(state, artId) * 2) : 0;
  const realmMod = Math.max(0, Math.round(Number(player.realm) || 0)) * 2;
  return {
    base,
    attrMod,
    artMod,
    realmMod,
    total: attrMod + artMod + realmMod
  };
}

// 自动检定：按玩家行动里的动作词推断属性，按语气与处境词推断难度
const AUTO_ATTRIBUTE_RULES = [
  {
    id: 'spd',
    pattern: /潜行|潜入|溜走|溜过去|躲开|闪避|闪身|跃起|跃过|攀上|攀爬|翻墙|跳下|跳过|跟踪|尾随|脱身|绕开|轻手轻脚|屏息/
  },
  {
    id: 'atk',
    pattern: /搬起|推开|拉起|抬起|举起|劈开|砸开|硬闯|破门|掰开|扛起|撞开|撬开|拽住/
  },
  {
    id: 'def',
    pattern: /忍住|硬撑|撑住|熬过|抗住|抵御|中毒|寒毒|负重|憋气|长途|硬挨/
  },
  {
    id: 'sense',
    pattern: /观察|探查|感知|神识|聆听|倾听|听出|嗅出|搜寻|辨识|察觉|凝神|扫视|留意|打量|端详/
  },
  {
    id: 'mp',
    pattern: /推演|推理|破解|参悟|研究|分析|解阵|布阵|设局|算计|回忆|推断|琢磨|筹划/
  },
  { id: 'luck', pattern: /赌一把|碰运气|抽签|随缘|听天由命/ }
];

const AUTO_DIFFICULTY_RULES = [
  { id: 'extreme', pattern: /绝境|拼死|以命|燃命|孤注一掷|逆天|不惜一切/ },
  { id: 'hard', pattern: /强行|硬闯|不顾|冒险|拼命|全力|硬扛|急切|仓促/ },
  { id: 'easy', pattern: /小心|试探|慢慢|轻轻|随手|随意|简单/ }
];

const DIALOGUE_ONLY = /^[（(]?(?:我)?(?:说|问|答|笑道|拱手|点头|摇头|谢|答谢)/;

/**
 * 从玩家行动里推断是否需要一次自动检定。
 * 只取引号外的动作描写，纯对话与日常动作不触发。
 */
function legendCheck(p,label,attribute){
  if(p?.traits?.includes('charm_body') && (attribute==='charm'||/说服|劝说|交涉|社交|谈判|拉拢|游说|招揽|讨价还价|劝服|套话|魅惑对方/.test(label))) return '魅魔之体';
  if(p?.traits?.includes('spell_eye') && /幻境|幻象|幻术|幻阵/.test(label)) return '破法之瞳';
  if(p?.traits?.includes('no_emotion') && /抵御魅惑|对抗心魔|抵抗恐惧|精神侵袭/.test(label)) return '太上忘情';
  return '';
}
export function autoCheckFor(text,state) {
  const input = String(text || '').trim();
  const action = input.replace(/[“"「『][^”"」』]*[”"」』]/g, '');
  const gift=legendCheck(state?.player,action);
  if(gift) return {attribute:'sense',difficulty:'normal',label:action.slice(0,40),gift};
  if (input.length < 4 || DIALOGUE_ONLY.test(action)) return null;

  let matched = null;
  let best = 0;
  for (const rule of AUTO_ATTRIBUTE_RULES) {
    const hits = action.match(new RegExp(rule.pattern.source, 'g'))?.length || 0;
    if (hits > best) {
      best = hits;
      matched = rule;
    }
  }
  if (!matched) return null;

  const difficulty = AUTO_DIFFICULTY_RULES.find((rule) => rule.pattern.test(action))?.id || 'normal';
  const label = action.replace(/[，。！？、,.!?；;：:“”"'‘’\s（）()]/g, '').slice(0, 12);
  return { attribute: matched.id, difficulty, label };
}

export function checkText(check) {
  if (!check) return '';
  if(check.gift) return '「'+check.label+'」因'+check.gift+'生效，检定必定成功。';
  const verdict =
    check.critical === 'success'
      ? '大成功'
      : check.critical === 'fail'
        ? '大失败'
        : check.success
          ? '成功'
          : '失败';
  const label = check.label ? `「${check.label}」` : '';
  const art = check.artName ? `，${check.artName} ${signed(check.breakdown.artMod)}` : '';
  return `${label}${check.attributeName}检定：d20=${check.roll}，修正 ${signed(
    check.modifier
  )}（属性 ${signed(check.breakdown.attrMod)}${art}，境界 ${signed(
    check.breakdown.realmMod
  )}），合计 ${check.total}，难度 ${check.dc}（${check.difficultyName}），结果：${verdict}。`;
}

/** 把检定结果写成提示词中的强约束，避免 AI 自行反转成败。 */
export function formatCheckForPrompt(check) {
  if (!check) return '';
  return `【行动检定】${checkText(check)}\n本轮正文必须严格按此检定结果叙事：成功则行动达成，可以有代价；失败则出现阻碍、偏差或反噬；大成功要写出额外收益，大失败要写出明显代价。不得反转检定结果，也不得把这次行动替换成别的行动。`;
}

/**
 * 掷一次 d20 检定。传入 rng 时便于测试与复现。
 */
export function rollCheck(
  state,
  { attribute = 'spr', artId = '', difficulty = 'normal', label = '', rng = null } = {}
) {
  const attr = attrOf(attribute);
  const diff = difficultyOf(difficulty);
  const art = ARTS.find((item) => item.id === artId) || null;
  const breakdown = modifierBreakdown(state, attr.id, art?.id || '');
  const random = rng || createRng((Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0);
  const roll = Math.max(1, Math.min(20, Math.round(Number(random.int(1, 20)) || 1)));
  const total = roll + breakdown.total;
  const gift=legendCheck(state?.player,label,attribute);
  const critical = gift ? '' : roll === 20 ? 'success' : roll === 1 ? 'fail' : '';
  const success = !!gift || critical === 'success' || (critical !== 'fail' && total >= diff.dc);
  const check = {
    ...(gift?{gift}:{}),
    label: String(label || '').trim().slice(0, 40),
    attribute: attr.id,
    attributeName: attr.name,
    artId: art?.id || '',
    artName: art?.name || '',
    artLevel: art ? artInfo(state?.player?.proficiency?.[art.id]).levelName : '',
    difficulty: diff.id,
    difficultyName: diff.name,
    dc: diff.dc,
    roll,
    modifier: breakdown.total,
    total,
    success,
    critical,
    breakdown
  };
  check.text = checkText(check);
  return check;
}
