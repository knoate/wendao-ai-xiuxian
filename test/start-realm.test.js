import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, syncRealmFromNarration, gainExp } from '../src/renderer/js/game/state.js';
import {
  startRealmOptions,
  startRealmById,
  startRealmLifespan,
  realmTitle,
  baselineCombat,
  maxHp,
  REALMS
} from '../src/renderer/js/game/stats.js';

function makeState(startRealmId) {
  return createGameState({
    name: '测试道子',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    presetId: '',
    startRealmId
  });
}

function attrTotal(state) {
  return Object.values(state.player.combat).reduce((sum, value) => sum + value, 0);
}

test('初始境界选项覆盖凡人与全部境界层数', () => {
  const options = startRealmOptions();
  const expected = 1 + REALMS.reduce((sum, realm) => sum + realm.stages, 0);
  assert.equal(options.length, expected);
  assert.equal(options[0].id, 'mortal');
  assert.equal(startRealmById('r0-2').label.includes('炼气期三层'), true);
  assert.equal(startRealmById('r0-2').lifespan, 106);
  assert.equal(startRealmById('r1-0').label.includes('筑基初期'), true);
  assert.equal(startRealmById('r1-0').lifespan, 200);
  assert.equal(startRealmById('r2-0').lifespan, 500);
  assert.equal(startRealmLifespan(0, 12), 136);
  assert.equal(startRealmById('不存在的id'), null);
});

test('默认开局与炼气一层一致，修为从 0 起步', () => {
  const base = makeState();
  const chosen = makeState('r0-0');
  assert.equal(chosen.player.realm, 0);
  assert.equal(chosen.player.stage, 0);
  assert.equal(chosen.player.exp, 0);
  assert.equal(chosen.player.lifespan, 100);
  assert.equal(realmTitle(chosen.player), realmTitle(base.player));
  assert.deepEqual(chosen.player.combat, baselineCombat(0, 0));
  assert.equal(attrTotal(chosen), attrTotal(base));
  assert.equal(chosen.player.mortal, false);
});

test('炼气三层开局：寿元 106、属性按两层成长补齐', () => {
  const state = makeState('r0-2');
  const base = makeState('r0-0');
  assert.equal(realmTitle(state.player), '炼气期三层');
  assert.equal(state.player.lifespan, 106);
  assert.equal(state.player.exp, 0);
  assert.deepEqual(state.player.combat, baselineCombat(0, 2));
  assert.ok(attrTotal(state) > attrTotal(base));
  assert.equal(state.player.hp, maxHp(state.player, state));
  assert.equal(state.flags.startRealmId, 'r0-2');
});

test('筑基初期开局：跨境界全属性 +1，炼气十三层成长也计入', () => {
  const state = makeState('r1-0');
  const base = makeState('r0-0');
  assert.equal(state.player.realm, 1);
  assert.equal(state.player.stage, 0);
  assert.equal(realmTitle(state.player), '筑基初期');
  assert.equal(state.player.lifespan, 200);
  // 炼气一层到十三层共 12 次晋层，跨境界突破一次，属性按境界表推演
  assert.deepEqual(state.player.combat, baselineCombat(1, 0));
  assert.ok(attrTotal(state) > attrTotal(base));
});

test('凡人开局：显示凡人、寿元 80、不带修为', () => {
  const state = makeState('mortal');
  assert.equal(realmTitle(state.player), '凡人');
  assert.equal(state.player.lifespan, 80);
  assert.equal(state.player.exp, 0);
  assert.equal(state.player.realm, 0);
  assert.equal(state.player.stage, 0);
  assert.equal(state.flags.mortalStart, true);
  assert.equal(state.opening.startRealm, '凡人');
  assert.ok(state.player.hp > 0);
});

test('凡人晋入炼气一层时摘掉凡人标记并恢复修为显示', () => {
  const state = makeState('mortal');
  const events = syncRealmFromNarration(state, '灵气入体，周天自成。\n炼气一层。');
  assert.equal(state.player.mortal, false);
  assert.equal(realmTitle(state.player), '炼气期一层');
  assert.ok(state.player.lifespan >= 100);
  assert.equal(events.length, 1);

  const other = makeState('mortal');
  gainExp(other, 30);
  assert.equal(other.player.mortal, false);
  assert.ok(other.player.exp > 0);

  const blocked = makeState('mortal');
  syncRealmFromNarration(blocked, '若能晋入炼气一层，便有了自保之力。');
  assert.equal(blocked.player.mortal, true);
});

test('非法初始境界回退为炼气一层', () => {
  const state = makeState('not-a-realm');
  assert.equal(realmTitle(state.player), '炼气期一层');
  assert.equal(state.player.lifespan, 100);
  assert.equal(state.flags.startRealmId, 'r0-0');
});
