import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import {
  TRAITS,
  traitBreakthroughBonus
} from '../src/renderer/js/game/stats.js';

function makeState(extra = {}) {
  return createGameState({
    name: '开局测试',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    cardId: '',
    presetId: '',
    ...extra
  });
}

test('命格会写入属性、物品与开局记录', () => {
  const state = makeState({ traitId: 'lucky' });
  assert.equal(state.player.luck, 8);
  assert.equal(state.player.stones, 50);
  assert.ok(state.inventory.some((item) => item.id === 'talisman'));
  assert.deepEqual(state.player.traits, ['lucky']);
  assert.equal(state.opening.traitName, '福缘深厚');
  assert.ok(state.timeline.some((entry) => entry.text.includes('福缘深厚')));
});

test('命格授予的功法会加入技能并去重', () => {
  const state = makeState({ backgroundId: 'sect', traitId: 'keen' });
  assert.equal(state.player.skills.filter((name) => name === '引气诀').length, 1);
  const sword = makeState({ traitId: 'swordheart' });
  assert.ok(sword.player.skills.includes('青木剑诀'));
});

test('新增出身带有各自的开局资源', () => {
  const herbalist = makeState({ backgroundId: 'herbalist' });
  assert.equal(herbalist.player.attrs, undefined);
  assert.ok(herbalist.inventory.some((item) => item.id === 'spirit_herb'));

  const hunter = makeState({ backgroundId: 'hunter' });
  assert.equal(hunter.player.attrs, undefined);
  assert.ok(hunter.player.skills.includes('御风步'));

  const outcast = makeState({ backgroundId: 'outcast' });
  assert.equal(outcast.player.reputation, -15);
  assert.equal(outcast.flags.demonBlood, true);
  assert.ok(outcast.player.skills.includes('火球术'));
});

test('命格池已扩充', () => {
  assert.ok(TRAITS.length >= 12);
});

test('命格可提供突破加成', () => {
  assert.equal(traitBreakthroughBonus({ traits: ['calm_mind'] }), 6);
  assert.equal(traitBreakthroughBonus({ traits: ['lone_star'] }), -5);
  assert.equal(traitBreakthroughBonus({ traits: ['calm_mind', 'lone_star'] }), 1);

  const state = makeState({ traitId: 'calm_mind' });
  assert.equal(traitBreakthroughBonus(state.player), 6);
});

test('开局机缘已移除，旧配置不会再产生机缘加成', () => {
  const baseline = makeState({ traitId: 'calm_mind' });
  const state = makeState({ traitId: 'calm_mind', fortuneId: 'thunder_seed' });
  assert.deepEqual(state.player.combat, baseline.player.combat);
  assert.equal(state.player.luck, baseline.player.luck);
  assert.equal(state.player.stones, baseline.player.stones);
  assert.deepEqual(state.inventory, baseline.inventory);
  assert.equal(state.flags.thunderSeed, undefined);
  assert.equal(state.opening.fortuneName, undefined);
  assert.ok(!state.timeline.some((entry) => entry.text.includes('开局机缘')));
});

test('旧存档会补全命格与开局字段', () => {
  const state = makeState();
  delete state.player.traits;
  delete state.opening;
  ensureStateDefaults(state);
  assert.deepEqual(state.player.traits, []);
  assert.deepEqual(state.opening, {});
});

test('命格分六档且不再附带灵石', async () => {
  const { TRAIT_TIERS, traitSummary } = await import('../src/renderer/js/game/stats.js');
  assert.equal(TRAIT_TIERS.length, 6);
  assert.deepEqual(TRAIT_TIERS.map((tier) => tier.points), [5, 10, 15, 20, 25, 50]);
  for (const trait of TRAITS) {
    assert.ok(TRAIT_TIERS.some((tier) => tier.id === trait.tier), `${trait.id} 缺品阶`);
    assert.equal(trait.stones, undefined, `${trait.id} 仍带灵石`);
    assert.ok(!traitSummary(trait).includes('灵石'), `${trait.id} 说明仍含灵石`);
  }
  assert.ok(TRAITS.length >= 24, '命格数量应明显扩充');
  for (const tier of TRAIT_TIERS) {
    assert.ok(TRAITS.some((trait) => trait.tier === tier.id), `${tier.name} 档位没有命格`);
  }
});

test('多个命格可同时生效并叠加属性与道具', () => {
  const state = makeState({ traitIds: ['strong', 'iron_body', 'chaos_body'] });
  assert.deepEqual(state.player.traits, ['strong', 'iron_body', 'chaos_body']);
  const base = makeState({ traitIds: [] });
  assert.equal(
    state.player.combat.atk - base.player.combat.atk,
    4 + 12,
    '天生神力与混沌道体的物攻应叠加'
  );
  assert.equal(state.player.combat.def - base.player.combat.def, 2 + 5 + 12);
  assert.equal(state.player.combat.hp - base.player.combat.hp, 20 + 30 + 80);
  assert.ok(state.inventory.some((item) => item.id === 'break_pill'));
  assert.equal(state.opening.traitName, '天生神力、铜皮铁骨、混沌道体');
});

test('自定义命格可携带属性与道具并写入存档', () => {
  const custom = {
    id: 'custom_test',
    name: '测试命格',
    desc: '玩家自己写的命格。',
    tier: 'legend',
    combat: { atk: 7, sense: 2 },
    luck: 2,
    charm: 3,
    items: [{ id: 'qi_pill', qty: 2 }]
  };
  const state = makeState({ traitIds: ['custom_test'], customTraits: [custom] });
  assert.deepEqual(state.player.traits, ['custom_test']);
  assert.equal(state.player.customTraits.custom_test.name, '测试命格');
  assert.equal(state.player.combat.atk, 10 + 7);
  assert.equal(state.player.combat.sense, 2);
  assert.equal(state.player.charm, 8);
  assert.equal(state.player.luck, 7);
  assert.equal(
    state.inventory.find((item) => item.id === 'qi_pill')?.qty,
    2
  );
});
