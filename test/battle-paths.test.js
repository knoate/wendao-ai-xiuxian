import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addItem, countItem, equipItem, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import { battleTools, createBattle, battleAction, finishBattle, previewStrike, interruptCost } from '../src/renderer/js/game/battle.js';
import { choosePath, natalLevel, paths } from '../src/renderer/js/game/battle-paths.js';
import { craftItem, marketStock } from '../src/renderer/js/game/economy.js';
import { SCROLLS } from '../src/renderer/js/game/stats.js';

function setup() {
  const state = createGameState({ name: '试宝', gender: '女', rootId: 'dual', backgroundId: 'rogue' });
  const enemy = { name: '敌', realm: 0, stage: 0, hp: 5000, maxHp: 5000, atk: 1, def: 1, agi: 1, skills: [] };
  const battle = createBattle(state, enemy);
  battle.dice = { pool: Array(90).fill(15), index: 0, draws: 0 };
  battle.playerSpirit = battle.playerMaxSpirit = 50;
  const act = (action, key) => battleAction(state, battle, action, null, key).events;
  return { battle, state, enemy, act };
}

test('战符可制可购，真实斗法消耗一张，空背包不推进回合', () => {
  const { state, battle, act } = setup();
  addItem(state, 'beast_core', 8);
  addItem(state, 'spirit_herb', 8);
  state.player.stones = 1000;
  for (const id of Object.keys(SCROLLS)) {
    assert.ok(marketStock(state).some(item => item.id === id));
    assert.ok(craftItem(state, 'craft_' + id).ok);
    assert.equal(countItem(state, id), 1);
  }
  assert.ok(choosePath(state, battle, 'rune'));
  battle.playerSpirit = 0;
  act('tool', 'flame_scroll');
  assert.equal(countItem(state, 'flame_scroll'), 0);
  assert.equal(battle.playerSpirit, 4);
  assert.ok(battle.enemyStatus.burn);
  act('tool', 'flame_scroll');
  assert.equal(battle.turn, 1);
  act('tool', 'ward_scroll');
  assert.ok(battle.playerStatus.shield.value > battle.playerMaxHp * 0.25);
});

test('禁言符只对施法生效，与截脉调息独立', () => {
  const { state, battle, enemy, act } = setup();
  addItem(state, 'seal_scroll');
  act('tool', 'seal_scroll');
  assert.equal(battle.turn, 0);
  assert.equal(countItem(state, 'seal_scroll'), 1);
  enemy.skills = [{ name: '妖盾', type: 'shield', chance: 100 }];
  battle.interruptReady = 2;
  act('tool', 'seal_scroll');
  assert.equal(countItem(state, 'seal_scroll'), 0);
  assert.equal(battle.interruptReady, 2);
  assert.ok(!battle.enemyStatus.shield);
});

test('本命法宝从炼制、装备、催动到胜利温养，可跨存档保留', () => {
  const { state, battle, enemy, act } = setup();
  state.player.stones = 500;
  addItem(state, 'beast_core', 4);
  addItem(state, 'spirit_herb', 4);
  assert.ok(craftItem(state, 'craft_natal').ok);
  const id = state.inventory.find(i => state.customItems?.[i.id]?.slot === 'natal').id;
  assert.ok(equipItem(state, id).ok);
  assert.ok(choosePath(state, battle, 'soul'));
  assert.equal(interruptCost(battle), 3);
  act('tool', 'natal');
  assert.equal(battle.playerSpirit, 42);
  assert.equal(battleTools(state, battle, enemy).find(t => t.key === 'natal').wait, 3);
  act('tool', 'natal');
  assert.equal(battle.turn, 1);
  for (let i = 0; i < 3; i++) act('defend');
  assert.equal(battleTools(state, battle, enemy).find(t => t.key === 'natal').wait, 0);
  enemy.hp = 1;
  act('attack');
  assert.equal(battle.winner, 'player');
  finishBattle(state, battle);
  const restored = ensureStateDefaults(JSON.parse(JSON.stringify(state)));
  assert.equal(natalLevel(restored, id), 1);
  assert.equal(restored.player.equipment.natal, id);
});

test('演武试用不扣背包、不温养，凝霜符可触发冻结', () => {
  const { state, battle, act } = setup();
  battle.testMode = true;
  addItem(state, 'frost_scroll', 2);
  battle.enemyStatus.wet = { turns: 2 };
  assert.ok(act('tool', 'frost_scroll').some(e => e.reaction === '冻结'));
  assert.equal(countItem(state, 'frost_scroll'), 2);
  act('tool', 'natal');
  assert.ok(!battle.natalUsed);
  assert.ok(!state.player.natalMastery);
});

test('仅认主灵兽参与追击，御兽修缩短间隔，首轮后锁定流派', () => {
  const { state, battle, act } = setup();
  state.beasts = [{ name: '白狐', status: 'wild' }, { name: '青狼', status: 'bonded', kind: 'spirit' }];
  assert.equal(choosePath(state, battle, 'beast', '白狐'), false);
  assert.ok(choosePath(state, battle, 'beast', '青狼'));
  const combo = () => act('attack').some(e => e.reaction === '合击');
  assert.ok(combo());
  assert.equal(choosePath(state, battle, 'body'), false);
  assert.ok(!combo());
  assert.ok(combo());
});

test('傀儡与阵修护体按回合生效，不额外消耗背包', () => {
  const { state, battle, act } = setup();
  state.beasts = [{ name: '铁卫', status: 'bonded', kind: 'puppet' }];
  state.player.proficiency.formation = 10;
  assert.ok(choosePath(state, battle, 'array', '铁卫'));
  const first = act('attack');
  assert.ok(first.some(e => e.reaction === '铁卫'));
  assert.ok(first.some(e => e.reaction === '护身阵'));
  assert.ok(!act('attack').some(e => e.reaction === '铁卫'));
});

test('剑意两层后增强普攻预览，命中消耗剑意', () => {
  const { state, battle, enemy, act } = setup();
  state.player.skills = ['青木剑诀'];
  assert.ok(choosePath(state, battle, 'sword'));
  const base = previewStrike(state, battle, enemy);
  act('attack');
  act('attack');
  assert.equal(battle.swordIntent, 2);
  assert.ok(previewStrike(state, battle, enemy).min > base.max);
  assert.ok(act('attack').some(e => e.reaction === '剑意爆发'));
  assert.equal(battle.swordIntent, 0);
});

test('体修守御、丹修服药和魔修吸血分别生效', () => {
  for (const path of ['body', 'pill', 'blood']) {
    const { state, battle, act } = setup();
    state.player.heartDemon = 25;
    addItem(state, 'heal_pill');
    assert.ok(choosePath(state, battle, path));
    battle.playerHp = 20;
    if (path === 'body') assert.ok(act('defend').some(e => e.reaction === '金身'));
    if (path === 'pill') assert.ok(act('item', 'heal_pill').some(e => e.heal > 45));
    if (path === 'blood') assert.ok(act('attack').some(e => e.heal > 0));
  }
});

test('法修加成仅影响元素联动，普通攻击不变', () => {
  const { state, battle, enemy } = setup();
  state.player.skills = ['火球术'];
  battle.enemyStatus.bind = { turns: 2 };
  const skill = { element: 'fire', active: { power: 15 } };
  const base = previewStrike(state, battle, enemy, skill);
  const normal = previewStrike(state, battle, enemy);
  assert.ok(choosePath(state, battle, 'mage'));
  assert.ok(previewStrike(state, battle, enemy, skill).max > base.max);
  assert.deepEqual(previewStrike(state, battle, enemy), normal);
  assert.equal(paths(state, true).filter(p => p.unlocked).length, 10);
});

test('同名本命法宝按独立物品保留温养进度', () => {
  const { state } = setup();
  for (const id of ['relicA','relicB']) {
    state.customItems[id] = { id, kind: 'equipment', name: '玄雷印', slot: 'natal', bonus: { atk: 1 } };
    addItem(state, id);
  }
  state.player.natalMastery = { relicA: 2, relicB: 5 };
  ensureStateDefaults(state);
  assert.equal(countItem(state, 'relicA'), 1);
  assert.equal(countItem(state, 'relicB'), 1);
  assert.equal(natalLevel(state, 'relicB'), 5);
});

test('法宝与本命法宝各自充能，缺灵或失效目标不消耗回合', () => {
  const { state, battle, enemy, act } = setup();
  battle.testMode = true;
  battle.playerSpirit = 4;
  act('tool', 'treasure');
  assert.equal(battle.turn, 0);
  battle.playerSpirit = 20;
  battleAction(state, battle, 'tool', null, 'natal', '已离场');
  assert.equal(battle.turn, 0);
  act('tool', 'treasure');
  assert.ok(battle.playerStatus.shield);
  act('tool', 'natal');
  assert.equal(battle.playerSpirit, 7);
  assert.ok(enemy.hp < enemy.maxHp);
  assert.deepEqual(battle.relicReady, { treasure: 4, natal: 5 });
});
