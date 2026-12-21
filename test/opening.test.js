import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import {
  TRAITS,
  FORTUNES,
  RARITY_LABELS,
  traitBreakthroughBonus,
  getItemDef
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

test('命格与机缘会叠加属性、物品、技能与开局记录', () => {
  const state = makeState({ traitId: 'lucky', fortuneId: 'ancestral_sword' });
  assert.equal(state.player.attrs.luck, 8);
  assert.ok(state.player.stones >= 100);
  assert.ok(state.inventory.some((item) => item.id === 'talisman'));
  assert.ok(state.inventory.some((item) => item.id === 'iron_sword'));
  assert.deepEqual(state.player.traits, ['lucky']);
  assert.equal(state.opening.traitName, '福缘深厚');
  assert.equal(state.opening.fortuneName, '祖传青锋');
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
  assert.equal(herbalist.player.attrs.con, 6);
  assert.equal(herbalist.player.attrs.spr, 6);
  assert.ok(herbalist.inventory.some((item) => item.id === 'spirit_herb'));

  const hunter = makeState({ backgroundId: 'hunter' });
  assert.equal(hunter.player.attrs.agi, 7);
  assert.ok(hunter.player.skills.includes('御风步'));

  const outcast = makeState({ backgroundId: 'outcast' });
  assert.equal(outcast.player.reputation, -15);
  assert.equal(outcast.flags.demonBlood, true);
  assert.ok(outcast.player.skills.includes('火球术'));
});

test('命格与机缘池已扩充且稀有度合法', () => {
  assert.ok(TRAITS.length >= 12);
  assert.ok(FORTUNES.length >= 14);
  for (const fortune of FORTUNES) {
    assert.ok(RARITY_LABELS[fortune.rarity], `${fortune.name} 稀有度无效`);
  }
});

test('命格可提供突破加成，机缘可提供属性与访问标记', () => {
  assert.equal(traitBreakthroughBonus({ traits: ['calm_mind'] }), 6);
  assert.equal(traitBreakthroughBonus({ traits: ['lone_star'] }), -5);
  assert.equal(traitBreakthroughBonus({ traits: ['calm_mind', 'lone_star'] }), 1);

  const state = makeState({ traitId: 'calm_mind', fortuneId: 'thunder_seed' });
  assert.equal(state.player.attrs.spr, 8);
  assert.equal(state.player.attrs.agi, 7);
  assert.equal(state.flags.thunderSeed, true);
  assert.ok(state.inventory.some((item) => item.id === 'beast_core'));
  assert.equal(traitBreakthroughBonus(state.player), 6);
});

test('每种机缘都会把获得物放入储物袋', () => {
  for (const fortune of FORTUNES) {
    assert.ok(fortune.items?.length, `${fortune.name} 没有可获得物`);
    for (const item of fortune.items) {
      assert.ok(getItemDef(null, item.id), `${fortune.name} 的物品 ${item.id} 未定义`);
    }
    const state = makeState({ fortuneId: fortune.id });
    for (const expected of fortune.items) {
      const found = state.inventory.find((item) => item.id === expected.id);
      assert.ok(found, `${fortune.name} 的 ${expected.id} 未进入储物袋`);
      assert.ok(found.qty >= expected.qty, `${fortune.name} 的 ${expected.id} 数量不足`);
    }
  }
});

test('旧存档会补全命格与开局字段', () => {
  const state = makeState();
  delete state.player.traits;
  delete state.opening;
  ensureStateDefaults(state);
  assert.deepEqual(state.player.traits, []);
  assert.deepEqual(state.opening, {});
});
