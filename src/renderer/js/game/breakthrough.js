import {syncFactions} from './faction-book.js';
import { storyEvent } from './story-events.js';
import { count } from './marks.js';
import { trialPlan } from './tribulation.js';
import { doseFactor, takePill } from './story-items.js';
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

export function breakthroughInfo(state, { useElixir = false, choices } = {}) {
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
    const def = state.customItems?.[id] || ITEMS[id];
    const bonus = Math.round((def?.effect?.breakthrough || (id==='break_pill'?def.value:0)) * doseFactor(player,def));
    return {id,bonus,name:def?.name || '破境丹'};
  }).filter(e => e.bonus > 0).sort((a,b) => b.bonus-a.bonus)[0];
  const elixir = useElixir ? best?.bonus || 0 : 0;
  const formation = formationBreakthroughBonus(state);
  const cave = caveBreakthroughBonus(state);
  const trial = trialPlan(player, choices);
  const dao=(player.daoTitle==='chain_5'?3:0)+(player.daoFate?2:0);
  const chance = player.traits?.includes('dao_embryo')?100:clamp(
    Math.round(realm.chance - injury - heartDemon + root + trait + wit + elixir + formation + cave + trial.bonus + dao),
    5,
    95
  );
  return {
    chance, trial, dao,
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

export function attemptBreakthrough(state, { useElixir = false, choices } = {}) {
  const player = state.player;
  if (!isReadyToBreakthrough(player)) {
    return { ok: false, message: '修为未至圆满，尚不能冲击瓶颈。' };
  }

  const info = breakthroughInfo(state, { useElixir, choices });
  const {trial} = info;
  if (state.flags?.ascended || state.flags?.dead || trial.blocked)
    return {ok:false,message:trial.blocked || '此生道途已定。'};
  if (useElixir && (!info.best || !removeItem(state, info.best.id, 1))) {
    return { ok: false, message: '身上没有破境丹。' };
  }

  if (useElixir) takePill(player,state.customItems?.[info.best.id] || ITEMS[info.best.id]);
  player.spirit -= trial.spirit;
  player.rngSeed = ((player.rngSeed || 1) + 1) >>> 0;
  const rng = createRng(player.rngSeed);
  const roll = rng.d100();
  const success = roll <= info.chance;
  if(success){
    count(state,'chain');
    if(state.feats.failed) count(state,'retry');
    if(player.lifespan-player.age===1) count(state,'lastYear');
    for(const [i,v] of (choices||[]).entries()){
      if(v===1||v===2) count(state,'trial'+(2*i+v-1));
    }
    if(choices?.[0]===2 && trial.demon===2 && trial.stats.length) count(state,'triple');
  }else{
    count(state,'failed');
    state.feats.chain=0;
  }
  const messages = [trial.title];
  function reward() {
    if (trial.demon===2) {
      player.heartDemon=0;
      messages.push('一念破妄，心魔尽散。');
    }
    for (const key of trial.stats) {
      const amount=Math.max(1,Math.round(player.combat[key]*0.05));
      player.combat[key]+=amount;
      messages.push('劫雷淬炼 · '+({hp:'气血',atk:'物攻',mp:'法力',mAtk:'法攻'})[key]+' +'+amount);
    }
    addLog(state,'breakthrough',messages.join(' '));
  }
  const base = { ok: true, roll, chance: info.chance, seed: player.rngSeed, usedElixir: useElixir };

  if (success && player.realm >= REALMS.length - 1) {
    state.flags.ascended = true;
    reward();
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
    player.lifespan = Math.max(player.lifespan,REALMS[player.realm].lifespan+5*(player.relicBonds?.heart_mirror?.level||0));
    player.heartDemon = Math.max(0, (player.heartDemon || 0) - 1);
    // 境界跃迁：先按增量规则掷出理论值，低于新境界下限者修正为「下限 + 一次 0.2x 随机」
    advanceCombat(player, rng);
    if (roll >= 95) {
      player.combat.mp = Math.round((Number(player.combat.mp) || 0) * 1.1);
      messages.push('灵台清明，若有所悟（法力 +10%）。');
    }
    const awakening = awakenRoot(player);
    if (awakening) messages.push(awakening.message);
    reward();
    player.hp = maxHp(player, state);
    player.spirit = maxSpirit(player, state);
    messages.unshift(`灵力冲开窍穴，你由${before}踏入${realmTitle(player)}。`);
    syncFactions(state);
    storyEvent(state,'realm',messages[0],{priority:3,scene:messages[0]});
    addLog(state, 'breakthrough', `突破成功：${before} → ${realmTitle(player)}（掷出 ${roll}，成功率 ${info.chance}%）。`);
    syncQuests(state);
    return { ...base, success: true, messages };
  }

  const loss = Math.min(trial.years,Math.max(0,player.lifespan-player.age-1));
  player.lifespan -= loss;
  player.exp = Math.floor(player.exp * trial.keep / 100);
  player.heartDemon = player.traits?.includes('no_emotion')?0:(player.heartDemon || 0) + trial.demon;
  player.hp = Math.max(1, Math.floor(player.hp * 0.5));
  messages.push(`冲关失败，气血减半，寿元 -${loss}，保留${trial.keep}% 修为，心魔 +${trial.demon}。`);
  storyEvent(state,'realm','冲关失败，'+messages.at(-1),{priority:3,scene:'气机逆转，你强行收功，喉间一阵腥甜。这一次，终究未能越过那道关隘。'});
  addLog(state,'danger',`突破失败（掷出 ${roll}，成功率 ${info.chance}%）· ${messages.join(' ')}`);
  return { ...base, success: false, messages };
}
