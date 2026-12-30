import { relicBond } from './heritage.js';
import { SCROLLS, getItemDef, equipmentQuality, EQUIP_QUALITY_ORDER } from './stats.js';
import { artPower } from './proficiency.js';
import { activeSkillEntries } from './skills.js';

export function companions(state, practice = false) {
  const units = (state.beasts || []).filter(unit => unit.status === 'bonded' && !unit.construct);
  if (practice) {
    if (!units.some(u => u.kind === 'spirit')) units.push({ name: '演武·灵狐', kind: 'spirit',status:'bonded' });
    if (!units.some(u => u.kind === 'puppet')) units.push({ name: '演武·甲卫', kind: 'puppet' });
  }
  return units;
}

export function paths(state, practice = false) {
  const p = state.player;
  const weapon = getItemDef(state, p.equipment?.weapon)?.name || '';
  const skills = (p.skills || []).join(' ');
  const trained = id => artPower(state, id) >= 1;
  const has = id => state.inventory?.some(i => i.id === id && i.qty > 0);
  return [
    ['free', '散修', '沿用常规斗法规则。', true],
    ['sword', '剑修', '普攻破防积一层剑意，两层后下次普攻伤害 +75%。', /剑/.test(weapon + skills), '装备剑或习得剑诀'],
    ['body', '体修', '守御时额外获得气血上限 10% 的护盾。', true],
    ['mage', '法修', '术法引发元素联动时，直接伤害再提高 25%。', activeSkillEntries(state).length, '习得主动术法'],
    ['rune', '符修', '战符伤害和护盾 +35%，每次用符回复 4 灵力。', trained('talisman') || Object.keys(SCROLLS).some(has) || state.inventory?.some(i=>i.qty>0 && state.customItems?.[i.id]?.scroll), '携带战符或符箓入门'],
    ['pill', '丹修', '战斗中丹药恢复量提高 35%。', trained('alchemy') || has('heal_pill') || has('qi_pill') || (state.inventory||[]).some(i=>i.qty && ['heal','spirit'].includes(state.customItems?.[i.id]?.type)), '携带疗伤丹、聚气丹或炼丹入门'],
    ['array', '阵修', '每逢第 1、4、7… 回合行动后结阵，获得 12% 气血护盾。', trained('formation') || /阵/.test(skills), '阵法入门或习得阵法'],
    ['beast', '御兽修', '灵兽合击与傀儡护主间隔由三回合缩至两回合。', companions(state).length, '灵兽认主或炼化傀儡'],
    ['soul', '魂修', '截脉仅耗 3 灵，调息缩至一回合。', /魂|神识|摄心/.test(skills) || p.equipment?.natal, '装备本命法宝或习得神魂类功法'],
    ['blood', '魔修', '气血低于四成时普攻和攻击术法伤害 +30%，命中回吸 10%。', p.heartDemon >= 20 || /魔|血煞/.test(skills), '心魔达到 20 或习得魔功']
  ].map(([id, name, desc, unlocked, need]) => ({ id, name, desc, need, unlocked: practice || Boolean(unlocked) }));
}

// 只在首回合行动前选择，切换流派不重置战斗资源。
export function choosePath(state, battle, id, companion = '') {
  if (battle.turn || battle.over || (battle.mode==='spar' && (companion || id==='beast'))) return false;
  if (!paths(state, battle.testMode).some(p => p.id === id && p.unlocked)) return false;
  if (id === 'beast' && !companion) companion = companions(state, battle.testMode)[0]?.name;
  if (companion && !companions(state, battle.testMode).some(b => b.name === companion)) return false;
  battle.path = id;
  battle.companion = companion;
  return true;
}

export function natalLevel(state, id) {
  return Math.min(10, Math.max(0, Math.floor(Number(state.player.natalMastery?.[id]) || 0)));
}

export function relics(state, battle) {
  return ['treasure', 'natal'].flatMap(slot => {
    const id = state.player.equipment?.[slot];
    const def = getItemDef(state, id);
    const natal = slot === 'natal';
    if (def?.slot !== slot && !battle.testMode) return [];
    const sample = def?.slot !== slot;
    const name = sample ? (natal ? '演武·本命剑' : '演武·照影镜') : def.name;
    const level = natal && !sample ? natalLevel(state, id) : 0;
    const grade = sample ? 0 : EQUIP_QUALITY_ORDER.indexOf(equipmentQuality(def));
    const bond = !sample && relicBond(state,id);
    const boost = bond?.bound ? 1 + bond.level + (bond.resonating ? 2 : 0) : 0;
    const rank = natal ? bond?.rank || 0 : 0;
    const form = !sample && def.smith;
    const cost = (natal ? 8 : 5) - (bond?.resonating ? 2 : 0);
    const wait = Math.max(0, (battle.relicReady?.[slot] || 0) - battle.turn);
    const power = 65 + rank*9 + boost * 4 + grade * 12 + level * 6 + (natal ? 15 : 0);
    const base = { trust:bond?.trust||0, rune:form?.rune, slot, id, name:boost ? name+'·'+bond.art : name, level, cost, wait, sample,
      ...(boost ? {bonded:true,awake:bond.awake,spiritName:bond.spirit,resonating:bond.resonating} : {}) };
    if (form ? form.mode==="ward" : /镜|盾|鼎|塔/.test(name)) return [{ ...base, ward: 0.22 + boost * 0.01 + grade * 0.03 + level * 0.01 + rank*.015 }];
    if (form ? form.mode==="heal" : /葫芦|宝珠/.test(name)) return [{ ...base, heal: 0.18 + boost * 0.01 + grade * 0.02 + level * 0.01 + rank*.015 }];
    const element = form ? form.element : /冰|雪|霜/.test(name) ? 'ice' : /雷/.test(name) ? 'thunder' : 'metal';
    return [{ ...base, element, power }];
  });
}
