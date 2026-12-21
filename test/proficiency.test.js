import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ART_LEVELS,
  ARTS,
  artAttemptStats,
  artInfo,
  artSuccessRate,
  artTechniques,
  defaultProficiency,
  healingMultiplier,
  proficiencySnapshot
} from '../src/renderer/js/game/proficiency.js';
import { practiceArt } from '../src/renderer/js/game/art-actions.js';
import {
  addItem,
  applyStateDelta,
  countItem,
  createGameState,
  ensureStateDefaults
} from '../src/renderer/js/game/state.js';
import { attackOf, defenseOf } from '../src/renderer/js/game/stats.js';
import { parseStateDelta } from '../src/renderer/js/game/protocol.js';
import { buildSnapshot } from '../src/renderer/js/game/prompt.js';
import { forgeQualityOdds, craftItem } from '../src/renderer/js/game/economy.js';
import { breakthroughInfo } from '../src/renderer/js/game/breakthrough.js';

function makeState() {
  return createGameState({
    name: '百艺试炼者',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    startSceneId: 'caixia_wilds'
  });
}

test('百艺：新角色九门百艺全部未入门', () => {
  const state = makeState();
  assert.equal(Object.keys(state.player.proficiency).length, ARTS.length);
  assert.equal(state.player.proficiency.alchemy, 0);
  assert.equal(state.player.proficiency.formation, 0);
  const info = artInfo(state.player.proficiency.alchemy);
  assert.equal(info.levelName, '未入门');
  assert.equal(info.percent, 0);
  assert.equal(artInfo(ART_LEVELS[2].min).levelName, '略知一二');
});

test('百艺：旧存档补全缺失字段并限制越界值', () => {
  const state = makeState();
  state.player.proficiency = { alchemy: 35, beast: 999999 };
  ensureStateDefaults(state);
  assert.equal(state.player.proficiency.alchemy, 35);
  assert.equal(state.player.proficiency.beast, 99999);
  assert.equal(state.player.proficiency.forge, 0);
});

test('百艺：旧版本默认的初窥门径会迁移为未入门', () => {
  const state = makeState();
  state.flags.proficiencyZeroBaseline = false;
  state.player.proficiency = {
    talisman: 10,
    formation: 0,
    alchemy: 10,
    forge: 10,
    puppet: 0,
    beast: 0,
    cooking: 0,
    planting: 1
  };
  ensureStateDefaults(state);
  assert.equal(state.player.proficiency.talisman, 0);
  assert.equal(state.player.proficiency.alchemy, 0);
  assert.equal(state.player.proficiency.forge, 0);
  assert.equal(state.player.proficiency.planting, 1);

  const trained = makeState();
  trained.flags.proficiencyZeroBaseline = false;
  trained.player.proficiency = { ...state.player.proficiency, alchemy: 12 };
  ensureStateDefaults(trained);
  assert.equal(trained.player.proficiency.alchemy, 12);
});

test('百艺：协议解析未知门类、限幅与单回合总量', () => {
  const { delta, warnings } = parseStateDelta(
    JSON.stringify({
      proficiency: { alchemy: 3, forge: 50, invalid: 5 }
    })
  );
  assert.deepEqual(delta.proficiency, { alchemy: 3, forge: 20 });
  assert.ok(warnings.some((warning) => warning.includes('忽略未知百艺')));

  const many = parseStateDelta(
    JSON.stringify({ proficiency: { alchemy: 20, forge: 20, talisman: 20 } })
  );
  const total = Object.values(many.delta.proficiency).reduce((sum, value) => sum + value, 0);
  assert.equal(total, 40);
});

test('百艺：应用增量会提升熟练度并可跨级', () => {
  const state = makeState();
  state.player.proficiency.alchemy = 9;
  const { changes } = applyStateDelta(state, { proficiency: { alchemy: 1 } });
  assert.equal(state.player.proficiency.alchemy, 10);
  assert.ok(changes.some((change) => change.includes('百艺·炼丹')));
  assert.ok(changes.some((change) => change.includes('初窥门径')));

  const snapshot = buildSnapshot(state);
  assert.match(snapshot, /百艺：/);
  assert.match(snapshot, /炼丹初窥门径/);
  assert.match(proficiencySnapshot(state), /符箓|阵法/);
});

test('百艺：炼丹与符箓会获得对应熟练度', () => {
  const state = makeState();
  state.player.stones = 200;
  addItem(state, 'spirit_herb', 6);
  addItem(state, 'beast_core', 3);
  const alchemy = craftItem(state, 'craft_heal');
  assert.equal(alchemy.ok, true);
  assert.ok(state.player.proficiency.alchemy > 0);

  const talisman = craftItem(state, 'craft_talisman');
  assert.equal(talisman.ok, true);
  assert.ok(state.player.proficiency.talisman > 0);
  assert.ok(countItem(state, 'talisman') >= 1);
});

test('百艺：炼器熟练度提高高品阶概率', () => {
  const base = forgeQualityOdds(0);
  const state = makeState();
  state.player.proficiency.forge = 150;
  const boosted = forgeQualityOdds(0, state);
  assert.ok(boosted.exquisite > base.exquisite);
  assert.ok(boosted.common < base.common);
});

test('百艺：阵法提高突破成功率，灵膳提高恢复', () => {
  const state = makeState();
  const before = breakthroughInfo(state).chance;
  state.player.proficiency.formation = 150;
  const after = breakthroughInfo(state).chance;
  assert.ok(after > before);
  assert.ok(breakthroughInfo(state).formation > 0);

  state.player.proficiency.cooking = 150;
  assert.ok(healingMultiplier(state) > 1);
});

test('百艺：御兽与傀儡在认主后提供攻防加成', () => {
  const state = makeState();
  const baseAtk = attackOf(state.player, state);
  const baseDef = defenseOf(state.player, state);
  state.player.proficiency.beast = 150;
  state.player.proficiency.puppet = 150;
  assert.equal(attackOf(state.player, state), baseAtk);
  assert.equal(defenseOf(state.player, state), baseDef);

  state.beasts = [
    { name: '青狐', kind: 'spirit', status: 'bonded' },
    { name: '铁傀儡', kind: 'puppet', status: 'bonded' }
  ];
  assert.ok(attackOf(state.player, state) > baseAtk);
  assert.ok(defenseOf(state.player, state) > baseDef);
});

test('百艺：默认配置完整且等级阈值递增', () => {
  const defaults = defaultProficiency();
  assert.equal(Object.keys(defaults).length, ARTS.length);
  for (let i = 1; i < ART_LEVELS.length; i += 1) {
    assert.ok(ART_LEVELS[i].min > ART_LEVELS[i - 1].min);
  }
});

test('百艺修习：悟理消耗灵力与时间并记录次数', () => {
  const state = makeState();
  const beforeExp = state.player.proficiency.alchemy;
  const beforeSpirit = state.player.spirit;
  const beforeHour = state.time.hour;
  const result = practiceArt(state, 'alchemy', 'insight');
  assert.equal(result.ok, true);
  assert.ok(state.player.proficiency.alchemy > beforeExp);
  assert.ok(state.player.spirit < beforeSpirit);
  assert.equal(state.time.hour, (beforeHour + 2) % 24);
  const stats = artAttemptStats(state, 'alchemy');
  assert.equal(stats.attempts, 1);
  assert.ok(Array.isArray(state.artLog) && state.artLog.length === 1);
});

test('百艺修习：行艺消耗材料并按成功率结算', () => {
  const state = makeState();
  const herbsBefore = countItem(state, 'spirit_herb');
  const pillsBefore = countItem(state, 'heal_pill');
  addItem(state, 'spirit_herb', 2);
  const result = practiceArt(state, 'alchemy', 'craft');
  assert.equal(result.ok, true);
  assert.equal(countItem(state, 'spirit_herb'), herbsBefore);
  assert.equal(countItem(state, 'heal_pill'), pillsBefore + (result.success ? 1 : 0));
  const stats = artAttemptStats(state, 'alchemy');
  assert.equal(stats.attempts, 1);
  assert.equal(stats.successes, result.success ? 1 : 0);

  const poor = makeState();
  assert.equal(practiceArt(poor, 'alchemy', 'craft').ok, false);
});

test('百艺修习：求师需在宗门之中', () => {
  const state = makeState();
  assert.equal(practiceArt(state, 'alchemy', 'seek').ok, false);
});

test('百艺技法随熟练度领悟，成功率保持在合理区间', () => {
  const state = makeState();
  assert.deepEqual(artTechniques(state, 'alchemy'), []);
  state.player.proficiency.alchemy = 30;
  assert.ok(artTechniques(state, 'alchemy').includes('控火诀'));
  const rate = artSuccessRate(state, 'alchemy');
  assert.ok(rate >= 15 && rate <= 95);
});
