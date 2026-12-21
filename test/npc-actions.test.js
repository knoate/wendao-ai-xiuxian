import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addItem,
  countItem,
  createGameState,
  ensureStateDefaults,
  travelTo,
  upsertNpc
} from '../src/renderer/js/game/state.js';
import {
  affinityForRelation,
  npcAffinity,
  relationForAffinity
} from '../src/renderer/js/game/npcs.js';
import {
  canInteract,
  giftToNpc,
  learnFromNpc,
  offendNpc,
  talkToNpc,
  toggleCompanion
} from '../src/renderer/js/game/npc-actions.js';
import { createBattle, battleAction } from '../src/renderer/js/game/battle.js';

function makeState() {
  const state = createGameState({
    name: '测试道子',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue'
  });
  state.turn = 2;
  return state;
}

function addNpc(state, overrides = {}) {
  const name = overrides.name || '韩立';
  upsertNpc(state, {
    name,
    gender: '男',
    realm: '炼气四层',
    identity: '七玄门弟子',
    relationship: '友善',
    location: state.location,
    ...overrides
  });
  return state.npcs.find((npc) => npc.name === name);
}

test('好感度与关系阈值互相对应', () => {
  assert.equal(affinityForRelation('友善'), 15);
  assert.equal(affinityForRelation('仇敌'), -70);
  assert.equal(relationForAffinity(15, '陌生'), '友善');
  assert.equal(relationForAffinity(-30, '友善'), '敌视');
  assert.equal(relationForAffinity(80, '爱慕'), '爱慕');
  assert.equal(relationForAffinity(-80, '爱慕'), '仇敌');
});

test('交谈提升好感，且每回合只能往来一次', () => {
  const state = makeState();
  const npc = addNpc(state);
  assert.equal(npc.affinity, 15);
  assert.equal(canInteract(state, npc, 'talk'), true);

  const before = npcAffinity(npc);
  assert.equal(talkToNpc(state, npc).ok, true);
  assert.ok(npcAffinity(npc) > before);
  assert.equal(canInteract(state, npc, 'talk'), false);
  assert.equal(talkToNpc(state, npc).ok, false);
  assert.equal(canInteract(state, npc, 'gift'), true);

  state.turn += 1;
  assert.equal(talkToNpc(state, npc).ok, true);
});

test('赠礼消耗物品并大幅提升好感', () => {
  const state = makeState();
  addItem(state, 'heal_pill', 2);
  const before = countItem(state, 'heal_pill');
  const npc = addNpc(state);
  const result = giftToNpc(state, npc, 'heal_pill');
  assert.equal(result.ok, true);
  assert.equal(countItem(state, 'heal_pill'), before - 1);
  assert.ok(npcAffinity(npc) >= 21);
  assert.equal(giftToNpc(state, npc, 'heal_pill').ok, false);
});

test('请教获得修为，结仇会转为敌视并解除同行', () => {
  const state = makeState();
  const npc = addNpc(state);
  const exp = state.player.exp;
  assert.equal(learnFromNpc(state, npc).ok, true);
  assert.ok(state.player.exp > exp);

  state.turn += 1;
  npc.affinity = 0;
  npc.relationship = '陌生';
  npc.companion = true;
  assert.equal(offendNpc(state, npc).ok, true);
  assert.equal(npc.relationship, '敌视');
  assert.equal(npc.companion, false);
  assert.ok(state.player.karma.some((entry) => entry.includes('结仇')));
});

test('同行邀请受好感、位置与人数限制', () => {
  const state = makeState();
  const first = addNpc(state, { name: '韩立' });
  assert.equal(toggleCompanion(state, first).ok, true);
  assert.equal(first.companion, true);
  assert.equal(first.location, state.location);

  const second = addNpc(state, { name: '厉飞雨' });
  assert.equal(toggleCompanion(state, second).ok, true);

  const third = addNpc(state, { name: '墨大夫', relationship: '陌生', affinity: 0 });
  assert.equal(toggleCompanion(state, third).ok, false);
  third.affinity = 20;
  third.relationship = '友善';
  assert.equal(toggleCompanion(state, third).ok, false);

  first.companion = false;
  const farAway = addNpc(state, { name: '路人', location: '别处' });
  assert.equal(toggleCompanion(state, farAway).ok, false);

  assert.equal(toggleCompanion(state, first).ok, true);
  assert.equal(toggleCompanion(state, first).ok, true);
  assert.equal(first.companion, false);
});

test('同伴随舆图移动并助战', () => {
  const state = makeState();
  const npc = addNpc(state);
  assert.equal(toggleCompanion(state, npc).ok, true);

  const current = state.map.nodes.find((node) => node.id === state.map.currentId);
  const targetId = (current.links || [])[0];
  assert.ok(targetId);
  const target = state.map.nodes.find((node) => node.id === targetId);
  assert.equal(travelTo(state, targetId).ok, true);
  assert.equal(npc.location, target.name);

  const battle = createBattle(state, {
    name: '试炼木桩',
    realm: 0,
    stage: 0,
    hp: 9999,
    maxHp: 9999,
    atk: 1,
    def: 0,
    agi: 1,
    exp: 0,
    stones: 0
  });
  assert.equal(battle.allies.length, 1);
  assert.ok(battle.allies[0].power > 0);

  let assisted = false;
  for (let i = 0; i < 8 && !battle.over; i += 1) {
    const result = battleAction(state, battle, 'defend');
    if (result.events.some((event) => event.kind === 'ally')) {
      assisted = true;
      break;
    }
  }
  assert.equal(assisted, true);
});

test('旧存档补全好感与同行字段，同行人数上限为二', () => {
  const state = createGameState({
    name: '旧档道子',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue'
  });
  state.npcs = [
    { name: '甲', relationship: '友善' },
    { name: '乙', relationship: '亲近', companion: true },
    { name: '丙', relationship: '陌生', companion: true },
    { name: '丁', relationship: '友善', companion: true }
  ];
  ensureStateDefaults(state);
  assert.equal(state.npcs[0].affinity, 15);
  assert.equal(state.npcs[0].companion, false);
  assert.equal(state.npcs.filter((npc) => npc.companion).length, 2);
});
