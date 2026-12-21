import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import {
  ROOTS,
  normalizeRootElements,
  rootTitle,
  rootBonus,
  rootSkillMultiplier,
  awakenRoot,
  attackOf,
  maxHp,
  maxSpirit
} from '../src/renderer/js/game/stats.js';

function makeState(extra = {}) {
  return createGameState({
    name: '灵根测试',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    cardId: '',
    presetId: '',
    ...extra
  });
}

test('灵根属性按品阶限制数量与可选范围', () => {
  const dual = ROOTS.find((root) => root.id === 'dual');
  assert.deepEqual(normalizeRootElements(dual, ['fire', 'wood', 'fire']), ['fire', 'wood']);
  const variant = ROOTS.find((root) => root.id === 'variant');
  assert.deepEqual(normalizeRootElements(variant, ['fire']), ['thunder']);
  assert.deepEqual(normalizeRootElements(variant, ['ice']), ['ice']);
});

test('灵根属性提供常驻加成与显示名', () => {
  const state = makeState({ backgroundId: 'clan', rootId: 'dual', rootElements: ['wood', 'fire'] });
  assert.deepEqual(state.player.rootElements, ['wood', 'fire']);
  assert.equal(rootTitle(state.player), '双灵根·木火');
  assert.equal(rootBonus(state.player, 'hp'), 15);
  assert.equal(rootBonus(state.player, 'atk'), 1);
  assert.equal(maxHp(state.player), 60 + 5 * 10 + 15);
  assert.equal(attackOf(state.player), 10 + 5 * 2 + 1);
  assert.equal(maxSpirit(state.player), 40 + 5 * 8 + 6);
});

test('契合灵根属性的术法获得加成', () => {
  const state = makeState({ rootId: 'heaven', rootElements: ['fire'] });
  assert.equal(rootSkillMultiplier(state.player, 'fire'), 1.15);
  assert.equal(rootSkillMultiplier(state.player, 'water'), 1);
  assert.equal(rootSkillMultiplier(state.player, undefined), 1);
});

test('灵根会在突破时蜕变', () => {
  const falseRoot = { roots: 'false', realm: 1, rootAwakened: false };
  const first = awakenRoot(falseRoot);
  assert.equal(falseRoot.roots, 'dual');
  assert.equal(falseRoot.rootAwakened, true);
  assert.match(first.message, /伪灵根化作双灵根/);
  assert.equal(awakenRoot(falseRoot), null);

  const variant = { roots: 'variant', realm: 2, rootAwakened: false };
  assert.ok(awakenRoot(variant));
  assert.equal(variant.roots, 'heaven');
});

test('旧存档补全灵根属性', () => {
  const state = makeState();
  delete state.player.rootElements;
  delete state.player.rootElement;
  delete state.player.rootAwakened;
  state.player.roots = 'false';
  ensureStateDefaults(state);
  assert.deepEqual(state.player.rootElements, ['water', 'earth']);
  assert.equal(state.player.rootElement, 'water');
  assert.equal(state.player.rootAwakened, false);
  assert.equal(rootTitle(state.player), '伪灵根·水土');
});
