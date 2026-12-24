import { createRng } from '../util/rng.js';
import { REALMS, maxStageOf } from './stats.js';

/**
 * 公平骰池：整场战斗的 d20 结果来自一份预先摇好的固定序列，
 * 按顺序取用、耗尽后由上一档种子确定性续杯，绝不在判定时临时随机。
 */
export const DICE_POOL_SIZE = 240;
export const DICE_FACES = 20;

export function createFairDicePool(seed) {
  const safeSeed = (Number(seed) >>> 0) || 1;
  const rng = createRng(safeSeed);
  const pool = [];
  for (let i = 0; i < DICE_POOL_SIZE; i += 1) pool.push(rng.int(1, DICE_FACES));
  return { pool, index: 0, seed: safeSeed, faces: DICE_FACES, draws: 0 };
}

export function drawDie(pool) {
  if (!pool || !Array.isArray(pool.pool) || !pool.pool.length) return 1;
  if (pool.index >= pool.pool.length) {
    const nextSeed = (pool.seed + 0x9e3779b1) >>> 0;
    const next = createFairDicePool(nextSeed);
    pool.pool = next.pool;
    pool.index = 0;
    pool.seed = nextSeed;
  }
  const die = pool.pool[pool.index];
  pool.index += 1;
  pool.draws = (pool.draws || 0) + 1;
  return die;
}

/** 小境界刻度：炼气十三层折算成四段，其余四境一层一段。 */
export function minorRank(realmIndex, stage = 0) {
  const realm = Math.max(0, Math.min(REALMS.length - 1, Number(realmIndex) || 0));
  const stages = Math.max(1, Number(REALMS[realm]?.stages) || 1);
  const safeStage = Math.max(0, Math.min(maxStageOf(realm), Math.round(Number(stage) || 0)));
  const segments = Math.min(4, stages);
  return realm * 4 + Math.round((safeStage / stages) * segments);
}

/** 攻守双方的小境界差：正数表示攻方境界更高。 */
export function realmGapSteps(attacker, defender) {
  return minorRank(attacker?.realm, attacker?.stage) - minorRank(defender?.realm, defender?.stage);
}

export const BATTLE_DC_BASE = 10;

/**
 * 大境界压制：攻方每低一个大境界，难度翻倍；每高一个大境界，难度减半。
 * 上限 95、下限 1，避免判定完全失去意义。
 */
export function battleDc(signedGap) {
  const gap = Math.round(Number(signedGap) || 0);
  if (gap >= 0) return Math.max(1, Math.round(BATTLE_DC_BASE / 2 ** Math.min(6, gap)));
  return Math.min(95, BATTLE_DC_BASE * 2 ** Math.min(6, -gap));
}

/** 同一大境界内每差一段（初期/中期/后期/大圆满）的难度平移。 */
export const MINOR_DC_STEP = 1;

/**
 * 斗法难度：大境界差按翻倍压制，同境界内的小境界差只做小幅线性平移。
 * 属性差距已经体现在攻防修正与伤害里，这里不再对段差翻倍，否则同境低两层几乎必空。
 */
export function combatDc(realmGap, segmentGap) {
  const tierGap = Math.round(Number(realmGap) || 0);
  const segment = Math.round(Number(segmentGap) || 0);
  const shift = Math.max(-3, Math.min(3, Math.round(segment * MINOR_DC_STEP)));
  return Math.max(1, Math.min(95, battleDc(tierGap) + shift));
}

export const CHECK_LEVELS = [
  { id: 'disaster', label: '惨败', color: '#b3261e', mark: '✖' },
  { id: 'fail', label: '失败', color: '#e05a4f', mark: '✖' },
  { id: 'success', label: '成功', color: '#4caf50', mark: '✔' },
  { id: 'great', label: '大成功', color: '#ff9800', mark: '✔' },
  { id: 'legend', label: '传说级成功', color: '#c9a6ff', mark: '✔' }
];

export const CHECK_DAMAGE = {
  disaster: 0,
  fail: 0,
  success: 1,
  great: 1.5,
  legend: 2
};

export function checkLevelOf(id) {
  return CHECK_LEVELS.find((level) => level.id === id) || CHECK_LEVELS[2];
}

/**
 * 判定：d20 + 修正 对抗 DC，按差值分为五档成败。
 * 自然 1 必惨败，自然 20 至少大成功。
 */
export function resolveCheck({ die, modifier = 0, dc = BATTLE_DC_BASE }) {
  const roll = Math.max(1, Math.min(DICE_FACES, Math.round(Number(die) || 1)));
  const mod = Math.round(Number(modifier) || 0);
  const difficulty = Math.max(1, Math.round(Number(dc) || BATTLE_DC_BASE));
  const total = roll + mod;
  let level;
  if (roll === 1) level = 'disaster';
  else if (roll === DICE_FACES) level = total >= difficulty + 15 ? 'legend' : 'great';
  else if (total <= difficulty - 10) level = 'disaster';
  else if (total < difficulty) level = 'fail';
  else if (total >= difficulty + 15) level = 'legend';
  else if (total >= difficulty + 8) level = 'great';
  else level = 'success';
  return {
    die: roll,
    modifier: mod,
    total,
    dc: difficulty,
    level,
    label: checkLevelOf(level).label,
    success: CHECK_DAMAGE[level] > 0
  };
}
