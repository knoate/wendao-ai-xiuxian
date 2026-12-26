import { pillFactor, takePill } from './story-items.js';
import { createRng } from '../util/rng.js';
import { clamp } from '../util/clamp.js';
import {
  REALMS,
  ITEMS,
  maxHp,
  maxSpirit,
  advanceCombat,
  baselineCombat,
  combatOf,
  rootOf,
  awakenRoot,
  traitBreakthroughBonus,
  realmTitle,
  isReadyToBreakthrough
} from './stats.js';
import { addLog, removeItem, syncQuests } from './state.js';
import { formationBreakthroughBonus } from './proficiency.js';
import { caveBreakthroughBonus } from './cave.js';

export function breakthroughInfo(state, { useElixir = false } = {}) {
  const player = state.player;
  const realm = REALMS[player.realm] || REALMS[0];
  const injury = Math.round((1 - player.hp / maxHp(player, state)) * 18);
  const heartDemon = (player.heartDemon || 0) * 4;
  const root = rootOf(player).chance || 0;
  const trait = traitBreakthroughBonus(player);
  // 悟性看「法力」：法力比同境界更深厚，冲关时便多一分守住灵台的底气
  const mpBase = Math.max(1, baselineCombat(player.realm, player.stage).mp);
  const wit = Math.max(
    0,
    Math.min(3, Math.round(((Number(combatOf(player, state).mp) - mpBase) / mpBase) * 10))
  );
  const best = (state.inventory || []).filter(i => i.qty > 0).map(({id}) => {
    const def = state.customItems?.[id];
    const bonus = id === 'break_pill' ? ITEMS.break_pill.value :
      Math.round((def?.effect?.breakthrough || 0) * (def?.toxicity ? pillFactor(player) : 1));
    return {id,bonus,name:def?.name || '破境丹'};
  }).filter(e => e.bonus > 0).sort((a,b) => b.bonus-a.bonus)[0];
  const elixir = useElixir ? best?.bonus || 0 : 0;
  const formation = formationBreakthroughBonus(state);
  const cave = caveBreakthroughBonus(state);
  const chance = clamp(
    Math.round(realm.chance - injury - heartDemon + root + trait + wit + elixir + formation + cave),
    5,
    95
  );
  return {
    chance,
    base: realm.chance,
    injury,
    heartDemon,
    root,
    trait,
    wit,
    elixir,
    formation,
    cave,
    hasElixir: Boolean(best), best,
    ready: isReadyToBreakthrough(player)
  };
}

export function attemptBreakthrough(state, { useElixir = false } = {}) {
  const player = state.player;
  if (!isReadyToBreakthrough(player)) {
    return { ok: false, message: '修为未至圆满，尚不能冲击瓶颈。' };
  }

  const info = breakthroughInfo(state, { useElixir });
  if (useElixir && (!info.best || !removeItem(state, info.best.id, 1))) {
    return { ok: false, message: '身上没有破境丹。' };
  }

  if (useElixir) takePill(player,state.customItems?.[info.best.id]);
  player.rngSeed = ((player.rngSeed || 1) + 1) >>> 0;
  const rng = createRng(player.rngSeed);
  const roll = rng.d100();
  const success = roll <= info.chance;
  const messages = [];
  const base = { ok: true, roll, chance: info.chance, seed: player.rngSeed, usedElixir: useElixir };

  if (success && player.realm >= REALMS.length - 1) {
    state.flags.ascended = true;
    player.hp = maxHp(player, state);
    player.spirit = maxSpirit(player, state);
    messages.push('最后一道劫雷散尽，天门洞开。你踏空而上，回首人间，云雾漫漫。');
    addLog(state, 'breakthrough', '你渡劫飞升，自此超脱凡尘。');
    return { ...base, success: true, ascended: true, messages };
  }

  if (success) {
    const before = realmTitle(player);
    player.realm += 1;
    player.stage = 0;
    player.exp = 0;
    player.lifespan = REALMS[player.realm].lifespan;
    player.heartDemon = Math.max(0, (player.heartDemon || 0) - 1);
    // 境界跃迁：先按增量规则掷出理论值，低于新境界下限者修正为「下限 + 一次 0.2x 随机」
    advanceCombat(player, rng);
    if (roll >= 95) {
      player.combat.mp = Math.round((Number(player.combat.mp) || 0) * 1.1);
      messages.push('灵台清明，若有所悟（法力 +10%）。');
    }
    const awakening = awakenRoot(player);
    if (awakening) messages.push(awakening.message);
    player.hp = maxHp(player, state);
    player.spirit = maxSpirit(player, state);
    messages.unshift(`灵力冲开窍穴，你由${before}踏入${realmTitle(player)}。`);
    addLog(state, 'breakthrough', `突破成功：${before} → ${realmTitle(player)}（掷出 ${roll}，成功率 ${info.chance}%）。`);
    syncQuests(state);
    return { ...base, success: true, messages };
  }

  player.lifespan = Math.max(player.age + 1, player.lifespan - 3);
  player.exp = Math.floor(player.exp * 0.3);
  player.heartDemon = (player.heartDemon || 0) + 1;
  player.hp = Math.max(1, Math.floor(player.hp * 0.5));
  if (roll <= 5) {
    player.hp = 1;
    player.heartDemon += 1;
    messages.push('灵气逆冲经脉，你喷出一口鲜血，伤及根本（重伤，心魔 +2）。');
  } else {
    messages.push('气机溃散，你勉强收功，经脉隐隐作痛。');
  }
  messages.push('冲击瓶颈失败：寿元 -3，修为折损三成，心魔 +1。');
  addLog(
    state,
    'danger',
    `突破失败（掷出 ${roll}，成功率 ${info.chance}%）：寿元 -3，修为折损，心魔 +1。`
  );
  return { ...base, success: false, messages };
}
