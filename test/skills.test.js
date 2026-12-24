import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, applyStateDelta } from '../src/renderer/js/game/state.js';
import {
  createSkillDef,
  effectForSkill,
  firstActiveSkill,
  sandboxPassiveEntries,
  sandboxSkillEntries,
  skillCooldown,
  skillGrowthMultiplier,
  skillGrowthText,
  skillRole,
  skillTarget,
  skillSignature,
  skillVariant,
  swordFormation
} from '../src/renderer/js/game/skills.js';
import { SKILLS, maxHp, attackOf, defenseOf } from '../src/renderer/js/game/stats.js';
import { createBattle, battleAction } from '../src/renderer/js/game/battle.js';

function makeState() {
  return createGameState({
    name: '悟道者',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue'
  });
}

const rawDef = {
  name: '雷泽引',
  element: 'thunder',
  cost: 12,
  power: 24,
  desc: '引雷泽之力，化为紫电。',
  effect: { preset: 'storm', projectile: 'bolt', color: '#8f7bff' }
};

test('AI 技能定义会约束数值、存入自定义技能并自动习得', () => {
  const state = makeState();
  const def = createSkillDef(rawDef);
  assert.equal(def.active.cost, 12);
  assert.equal(def.effect.preset, 'storm');

  const result = applyStateDelta(state, { skillDefs: [def], skills: [def.name] });
  assert.ok(state.customSkills[def.name]);
  assert.ok(state.player.skills.includes(def.name));
  assert.equal(
    result.changes.filter((text) => text.includes('雷泽引')).length,
    1
  );
});

test('群攻技能保留 target=all，演武在没有群攻时提供示例', () => {
  const group = createSkillDef({ ...rawDef, name: '雷海潮', target: 'all' });
  assert.equal(group.target, 'all');
  assert.equal(skillTarget(group), 'all');
  assert.equal(skillTarget(createSkillDef(rawDef)), 'single');

  const state = makeState();
  const entries = sandboxSkillEntries(state);
  assert.ok(entries.some((entry) => entry.sample && skillTarget(entry.def) === 'all'));
});

test('主动技能冷却按威力与用途推导，显式值限制在 0–3', () => {
  assert.equal(skillCooldown(SKILLS['火球术']), 0);
  assert.equal(skillCooldown(SKILLS['青木剑诀']), 1);
  assert.equal(createSkillDef(rawDef).cooldown, 1);
  assert.equal(createSkillDef({ ...rawDef, name: '雷海潮', target: 'all' }).cooldown, 2);
  assert.equal(createSkillDef({ ...rawDef, name: '紫霄神雷', power: 36 }).cooldown, 2);
  assert.equal(createSkillDef({ ...rawDef, name: '禁招', cooldown: 99 }).cooldown, 3);
  assert.equal(createSkillDef({ ...rawDef, name: '小雷术', cooldown: -2 }).cooldown, 0);
  assert.equal(skillCooldown({ type: 'attack', power: 32 }), 2);
  assert.equal(skillCooldown({ type: 'shield', value: 20 }), 2);
  assert.equal(skillCooldown({ passive: { atk: 2 } }), 0);
});

test('技能定义越界时回退到安全值与默认特效', () => {
  const def = createSkillDef({
    name: '寒江引',
    element: 'water',
    cost: 999,
    power: -5,
    effect: { preset: 'nope', projectile: 'nope', color: 'red' }
  });
  assert.equal(def.active.cost, 30);
  assert.equal(def.active.power, 8);
  assert.equal(def.effect.preset, 'beam');
  assert.equal(def.effect.projectile, 'orb');
  assert.equal(def.effect.color, '#6fb7d8');
  assert.equal(createSkillDef({ name: '火球术', element: 'fire' }), null);
});

test('自定义技能可在战斗中使用并产生对应特效参数', () => {
  const state = makeState();
  state.customSkills['雷泽引'] = createSkillDef(rawDef);
  state.player.skills.push('雷泽引');
  state.player.spirit = 60;

  const active = firstActiveSkill(state);
  assert.equal(active.name, '雷泽引');

  const effect = effectForSkill(state, '雷泽引');
  assert.deepEqual(effect, {
    element: 'thunder',
    preset: 'storm',
    projectile: 'bolt',
    color: '#8f7bff'
  });

  const battle = createBattle(state, {
    name: '木桩',
    realm: 0,
    stage: 0,
    hp: 300,
    maxHp: 300,
    atk: 1,
    def: 1,
    agi: 1,
    exp: 10,
    stones: 1,
    tier: 0
  });
  const result = battleAction(state, battle, 'skill');
  assert.ok(result.events.some((event) => event.skill === '雷泽引'));
  assert.equal(battle.playerSpirit, 48);
});

test('掌握多门术法时可指定本回合使用的技能', () => {  const state = makeState();
  state.customSkills['雷泽引'] = createSkillDef(rawDef);
  state.customSkills['寒江引'] = createSkillDef({
    name: '寒江引',
    element: 'water',
    cost: 20,
    power: 18,
    effect: { preset: 'beam', projectile: 'orb', color: '#6fb7d8' }
  });
  state.player.skills.push('雷泽引', '寒江引');
  state.player.spirit = 60;

  const battle = createBattle(state, {
    name: '木桩',
    realm: 0,
    stage: 0,
    hp: 300,
    maxHp: 300,
    atk: 1,
    def: 1,
    agi: 1,
    exp: 10,
    stones: 1,
    tier: 0
  });
  const result = battleAction(state, battle, 'skill', '寒江引');
  assert.ok(result.events.some((event) => event.skill === '寒江引'));
  assert.equal(battle.playerSpirit, 40);
});

test('演武场只把主动技能列为可催动术法，被动技能只展示常驻加成', () => {
  const state = makeState();
  state.player.skills.push('青木剑诀');
  const entries = sandboxSkillEntries(state);
  assert.equal(entries.some((entry) => entry.name === '御风步'), false);
  assert.equal(entries.some((entry) => entry.name === '引气诀'), false);
  assert.equal(entries.some((entry) => entry.name === '青木剑诀'), true);

  const passives = sandboxPassiveEntries(state);
  const wind = passives.find((entry) => entry.name === '御风步');
  assert.ok(wind);
  assert.equal(wind.def.passive.agi, 2);

  state.player.spirit = 50;
  const battle = createBattle(state, {
    name: '木桩',
    realm: 0,
    stage: 0,
    hp: 300,
    maxHp: 300,
    atk: 0,
    def: 1,
    agi: 1,
    exp: 0,
    stones: 0,
    tier: 0
  });
  battle.testMode = true;
  const result = battleAction(state, battle, 'skill', '御风步');
  assert.equal(result.events.some((event) => event.skill === '御风步'), false);
  assert.equal(battle.playerSpirit, 50);
});

test('技能管理可指定未习得功法进入演武场试用，且不会写入已习列表', () => {
  const state = makeState();
  state.player.rootElements = ['water', 'wood'];
  const entries = sandboxSkillEntries(state, '火球术');
  const trial = entries.find((entry) => entry.name === '火球术');
  assert.ok(trial);
  assert.equal(trial.temp, true);
  assert.equal(trial.def.active.cost, 10);
  assert.equal(state.player.skills.includes('火球术'), false);

  state.player.spirit = 50;
  const battle = createBattle(state, {
    name: '木桩',
    realm: 0,
    stage: 0,
    hp: 300,
    maxHp: 300,
    atk: 0,
    def: 1,
    agi: 1,
    exp: 0,
    stones: 0,
    tier: 0
  });
  battle.testMode = true;
  const result = battleAction(state, battle, 'skill', '火球术');
  assert.ok(result.events.some((event) => event.skill === '火球术'));
  assert.equal(battle.playerSpirit, 40);
  assert.equal(state.player.skills.includes('火球术'), false);
});

test('技能分主动/被动，主动再分攻击/辅助，功法独立', () => {
  assert.equal(skillRole(SKILLS['引气诀']), 'art');
  assert.equal(skillRole(SKILLS['御风步']), 'passive');
  assert.equal(skillRole(SKILLS['火球术']), 'attack');
  assert.equal(skillRole(SKILLS['青木剑诀']), 'attack');
  const shield = createSkillDef({
    name: '守元盾',
    element: 'earth',
    cost: 8,
    power: 10,
    desc: '凝土为盾，护住周身。',
    effect: { preset: 'shield', projectile: 'orb', color: '#8FA6C9' }
  });
  assert.equal(skillRole(shield), 'support');
  assert.equal(skillRole(null), 'unknown');
});

test('功法与被动技能可动态定义，被动加成接入数值', () => {
  const state = makeState();
  const hpBefore = maxHp(state.player, state);
  const atkBefore = attackOf(state.player, state);
  const defBefore = defenseOf(state.player, state);
  const art = createSkillDef({
    kind: 'art',
    name: '玄元功',
    element: 'earth',
    desc: '玄门心法，固本培元。',
    passive: { hp: 40, spirit: 999 }
  });
  const passive = createSkillDef({
    kind: 'passive',
    name: '铁骨诀',
    element: 'earth',
    desc: '皮糙肉厚，护体有方。',
    passive: { def: 6 }
  });
  assert.ok(art && passive);
  assert.equal(skillRole(art), 'art');
  assert.equal(skillRole(passive), 'passive');
  assert.equal(art.passive.spirit, 60);

  applyStateDelta(state, { skillDefs: [art, passive] });
  assert.ok(state.player.skills.includes('玄元功'));
  assert.ok(state.player.skills.includes('铁骨诀'));
  assert.equal(maxHp(state.player, state), hpBefore + 40);
  assert.equal(attackOf(state.player, state), atkBefore);
  assert.equal(defenseOf(state.player, state), defBefore + 6);
});

test('招式意象按名称与属性区分，剑意优先于属性', () => {
  assert.equal(skillSignature('青木剑诀', { element: 'wood' }), 'sword');
  assert.equal(skillSignature('烈焰剑意', { element: 'fire' }), 'sword');
  assert.equal(skillSignature('紫霄神雷', { element: 'thunder' }), 'thunder');
  assert.equal(skillSignature('玄冰指', { element: 'water' }), 'ice');
  assert.equal(skillSignature('烈焰掌', { element: 'fire' }), 'flame');
  assert.equal(skillSignature('青藤缠', { element: 'wood' }), 'vine');
  assert.equal(skillSignature('幽魂爪', { element: 'dark' }), 'demon');
  assert.equal(skillSignature('圣光术', { element: 'light' }), 'light');
  assert.equal(skillSignature('风卷残云', { element: 'wind' }), 'wind');
  assert.equal(skillSignature('落石术', { element: 'earth' }), 'earth');
  assert.equal(skillSignature('无名水法', { element: 'water' }), 'water');
  assert.equal(skillSignature('无名之术', { element: 'unknown' }), 'generic');
});

test('剑意会按名称与属性细分，同名剑招剑势稳定', () => {
  assert.equal(skillVariant('凝霜叶影斩', { element: 'ice' }), 'sword-ice');
  assert.equal(skillVariant('青木剑诀', { element: 'wood' }), 'sword-leaf');
  assert.equal(skillVariant('烈焰剑意', { element: 'fire' }), 'sword-flame');
  assert.equal(skillVariant('紫霄雷剑', { element: 'thunder' }), 'sword-thunder');
  assert.equal(skillVariant('幽魂魔剑', { element: 'dark' }), 'sword-demon');
  assert.equal(skillVariant('圣光剑', { element: 'light' }), 'sword-light');
  assert.equal(skillVariant('紫霄神雷', { element: 'thunder' }), 'thunder');
  assert.equal(swordFormation('凝霜叶影斩'), swordFormation('凝霜叶影斩'));
  assert.ok(['volley', 'cross', 'pierce'].includes(swordFormation('剑鸣九天')));
});

test('AI 悟法可指定专属像素演出模组', () => {
  const state = makeState();
  const def = createSkillDef({
    name: '焚天火柱',
    element: 'fire',
    cost: 20,
    power: 30,
    visual: 'flamePillar',
    effect: { preset: 'burst', projectile: 'orb', color: '#ff8a4a' }
  });
  assert.equal(def.visual, 'flamePillar');
  assert.equal(effectForSkill(state, '焚天火柱', def).visual, 'flamePillar');

  const unknown = createSkillDef({ name: '无名之法', element: 'light', visual: 'not-a-visual' });
  assert.equal(unknown.visual, undefined);
  const viaEffect = createSkillDef({
    name: '镜花水月',
    element: 'water',
    effect: { visual: 'waterOrb', preset: 'beam', projectile: 'orb', color: '#6fb7d8' }
  });
  assert.equal(viaEffect.visual, 'waterOrb');
});

test('AI 生成的临时功法可在演武中使用真实数值与特效', () => {
  const state = makeState();
  const def = createSkillDef({
    name: '紫霄引',
    element: 'thunder',
    cost: 23,
    power: 33,
    desc: '引紫霄神雷落于敌阵。',
    effect: { preset: 'storm', projectile: 'bolt', color: '#c9a6ff' }
  });

  const entries = sandboxSkillEntries(state, '紫霄引', def);
  const trial = entries.find((entry) => entry.name === '紫霄引');
  assert.ok(trial);
  assert.equal(trial.temp, true);
  assert.equal(trial.def.active.cost, 23);
  assert.equal(trial.def.active.power, 33);

  assert.deepEqual(effectForSkill(state, '紫霄引', def), {
    element: 'thunder',
    preset: 'storm',
    projectile: 'bolt',
    color: '#c9a6ff'
  });

  state.player.spirit = 80;
  const battle = createBattle(state, {
    name: '木桩',
    realm: 0,
    stage: 0,
    hp: 300,
    maxHp: 300,
    atk: 0,
    def: 1,
    agi: 1,
    exp: 0,
    stones: 0,
    tier: 0
  });
  battle.testMode = true;
  battle.testSkillDef = def;
  const result = battleAction(state, battle, 'skill', '紫霄引');
  assert.ok(result.events.some((event) => event.skill === '紫霄引'));
  assert.equal(battle.playerSpirit, 57);
  assert.equal(state.player.skills.includes('紫霄引'), false);
  assert.equal(state.customSkills['紫霄引'], undefined);
});

test('AI 授予与调整技能会写入变更记录', () => {
  const state = makeState();
  const def = createSkillDef(rawDef);
  applyStateDelta(state, { skillDefs: [def] });
  assert.equal(state.skillHistory.length, 1);
  assert.equal(state.skillHistory[0].action, 'grant');
  assert.equal(state.skillHistory[0].name, '雷泽引');
  assert.equal(state.skillHistory[0].def.active.cost, 12);

  const updated = createSkillDef({ ...rawDef, cost: 20, power: 30 });
  applyStateDelta(state, { skillDefs: [updated] });
  assert.equal(state.skillHistory.length, 2);
  assert.equal(state.skillHistory[1].action, 'update');
  assert.deepEqual(
    state.skillHistory[1].changes.map((change) => change.field).sort(),
    ['cost', 'power']
  );

  applyStateDelta(state, { skillDefs: [updated] });
  assert.equal(state.skillHistory.length, 2);

  applyStateDelta(state, { skills: ['火球术'] });
  assert.equal(state.skillHistory.length, 3);
  assert.equal(state.skillHistory[2].action, 'learn');
  assert.equal(state.skillHistory[2].name, '火球术');
});

test('调整已有技能的演出会记录 visual 变更', () => {
  const state = makeState();
  applyStateDelta(state, { skillDefs: [createSkillDef({ ...rawDef, visual: 'fireball' })] });
  assert.equal(effectForSkill(state, '雷泽引').visual, 'fireball');

  applyStateDelta(state, { skillDefs: [createSkillDef({ ...rawDef, visual: 'meteor' })] });
  assert.equal(effectForSkill(state, '雷泽引').visual, 'meteor');
  const change = state.skillHistory.at(-1).changes.find((item) => item.field === 'visual');
  assert.deepEqual(change, { field: 'visual', from: 'fireball', to: 'meteor' });
});

test('高威力术法的灵力消耗会被抬到下限', () => {
  const def = createSkillDef({ name: '焚天诀', element: 'fire', cost: 5, power: 40 });
  assert.ok(def, '应生成有效技能');
  assert.equal(def.active.power, 40);
  assert.ok(def.active.cost >= 14, `消耗应随威力抬高，实际 ${def.active.cost}`);
});

test('被动加成受预算与项数限制', () => {
  const passive = createSkillDef({
    kind: 'passive',
    name: '五绝功',
    element: 'earth',
    passive: { atk: 10, def: 10, hp: 80, spirit: 60, agi: 5 }
  });
  assert.ok(passive);
  assert.ok(Object.keys(passive.passive).length <= 2, '被动最多两项');
  assert.equal(passive.passive.atk, 10);
  const art = createSkillDef({
    kind: 'art',
    name: '太一功',
    element: 'light',
    passive: { atk: 10, def: 10, hp: 80, spirit: 60, agi: 5 }
  });
  assert.ok(art);
  assert.ok(Object.keys(art.passive).length <= 3, '功法最多三项');
});

test('技能属性与名称不一致时按名称纠正', () => {
  const fire = createSkillDef({ name: '烈焰掌', element: 'light', cost: 10, power: 12 });
  assert.equal(fire.element, 'fire');
  const ice = createSkillDef({ name: '玄冰指', cost: 8, power: 10 });
  assert.equal(ice.element, 'ice');
  const vague = createSkillDef({ name: '归元术', element: 'light', cost: 8, power: 10 });
  assert.equal(vague.element, 'light');
});

test('名称带标点或过短会拒绝生成', () => {
  assert.equal(createSkillDef({ name: '「焚天」火球', element: 'fire' }), null);
  assert.equal(createSkillDef({ name: '火', element: 'fire' }), null);
});

test('技能威力随大境界精进，最高四成', () => {
  assert.equal(skillGrowthMultiplier(0), 1);
  assert.equal(skillGrowthMultiplier(1), 1.06);
  assert.equal(skillGrowthMultiplier(3), 1.18);
  assert.equal(skillGrowthMultiplier(9), 1.4);
  assert.equal(skillGrowthText(0), '');
  assert.equal(skillGrowthText(3), '境界 +18%');
});

test('境界提升会放大主动术法的实际伤害', () => {
  const state = makeState();
  state.customSkills['雷泽引'] = createSkillDef(rawDef);
  state.player.skills.push('雷泽引');
  state.player.spirit = 999;
  const enemy = {
    name: '木桩',
    realm: 0,
    stage: 0,
    hp: 99999,
    maxHp: 99999,
    atk: 0,
    def: 1,
    agi: 1,
    exp: 0,
    stones: 0,
    tier: 0,
    skills: []
  };
  const battle = createBattle(state, enemy);
  battle.playerRealm = 3;
  battle.playerSpirit = 999;
  battle.dice = { pool: Array(80).fill(20), index: 0, seed: 1, faces: 20, draws: 0 };
  const result = battleAction(state, battle, 'skill', '雷泽引');
  const hit = result.events.find((event) => event.skill === '雷泽引' && event.damage);
  assert.ok(hit, '术法应命中');
  assert.equal(hit.growth, 1.18);
});
