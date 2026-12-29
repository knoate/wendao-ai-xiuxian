import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoNpcSkills,
  normalizeNpcSkills
} from '../src/renderer/js/game/npcs.js';
import { createGameState, countItem, upsertNpc } from '../src/renderer/js/game/state.js';
import { parseStateDelta } from '../src/renderer/js/game/protocol.js';
import { createBattle } from '../src/renderer/js/game/battle.js';
import { makeEnemy } from '../src/renderer/js/game/stats.js';
import { learnFromNpc } from '../src/renderer/js/game/npc-actions.js';
import { dropSkillManual, studyManual } from '../src/renderer/js/game/learning.js';

function makeState() {
  return createGameState({
    name: '试炼者',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    startSceneId: 'qingniu_town'
  });
}

test('人物技能会规整数值并为修行者自动生成', () => {
  const normalized = normalizeNpcSkills([
    { name: '迷魂香', type: 'poison', value: 999, turns: 9, chance: 200 },
    { name: '' }
  ]);
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].type, 'poison');
  assert.equal(normalized[0].value, 100);
  assert.equal(normalized[0].turns, 5);
  assert.equal(normalized[0].chance, 95);
  assert.deepEqual(normalizeNpcSkills(null), []);
  const fx = normalizeNpcSkills([
    {
      name: '青元剑诀',
      type: 'attack',
      element: 'thunder',
      effect: { preset: 'beam', projectile: 'bolt', color: '#aabbcc' }
    }
  ])[0];
  assert.equal(fx.element, 'thunder');
  assert.equal(fx.effect.preset, 'beam');

  const first = autoNpcSkills({ name: '厉飞雨', realm: '炼气八层', identity: '七玄门弟子' });
  const second = autoNpcSkills({ name: '厉飞雨', realm: '炼气八层', identity: '七玄门弟子' });
  assert.ok(first.length >= 1);
  assert.deepEqual(first, second);
  assert.equal(autoNpcSkills({ name: '王二', realm: '凡人', identity: '农夫' }).length, 0);
});

test('新人物与协议会写入技能', () => {
  const state = makeState();
  upsertNpc(state, { name: '厉飞雨', realm: '炼气八层', identity: '七玄门弟子' });
  const npc = state.npcs.find((item) => item.name === '厉飞雨');
  assert.ok(npc.skills.length >= 1);

  const { delta } = parseStateDelta(
    JSON.stringify({
      npcs: [
        {
          name: '墨大夫',
          realm: '筑基期',
          relationship: '敌视',
          skills: [{ name: '青元剑诀', type: 'attack', power: 88, chance: 40 }]
        }
      ]
    })
  );
  assert.equal(delta.npcs[0].skills[0].name, '青元剑诀');
  upsertNpc(state, delta.npcs[0]);
  const mo = state.npcs.find((item) => item.name === '墨大夫');
  assert.equal(mo.skills[0].power, 88);
  assert.equal(mo.skills[0].type, 'attack');
});

test('同行人物会带着自己的技能参战', () => {
  const state = makeState();
  upsertNpc(state, {
    name: '厉飞雨',
    realm: '炼气八层',
    identity: '七玄门弟子',
    relationship: '友善'
  });
  const npc = state.npcs.find((item) => item.name === '厉飞雨');
  npc.companion = true;
  const battle = createBattle(state, makeEnemy(0, 0, 123));
  assert.equal(battle.allies.length, 1);
  assert.ok(battle.allies[0].skills.length >= 1);
  assert.ok(battle.allies[0].skills[0].name);
  assert.ok(battle.allies[0].skills[0].element);
});

test('向人物请教可习得对方技能并进入技能库', () => {
  const state = makeState();
  upsertNpc(state, {
    name: '厉飞雨',
    realm: '炼气八层',
    identity: '七玄门弟子',
    relationship: '友善',
    location: state.location,
    affinity: 60
  });
  const npc = state.npcs.find((item) => item.name === '厉飞雨');
  npc.skills = normalizeNpcSkills([{ name: '青元剑诀', type: 'attack', power: 60 }]);
  const result = learnFromNpc(state, npc, { random: () => 0 });
  assert.equal(result.ok, true);
  assert.equal(result.learned, '青元剑诀');
  assert.ok(state.player.skills.includes('青元剑诀'));
  assert.equal(state.customSkills['青元剑诀']?.element, 'metal');
});

test('击败敌对人物会掉落残篇，研习后习得技能', () => {
  const state = makeState();
  const skill = normalizeNpcSkills([{ name: '迷魂香', type: 'poison', value: 10 }])[0];
  const manual = dropSkillManual(
    state,
    { name: '墨大夫', npcName: '墨大夫', npcSkills: [skill] },
    () => 0
  );
  assert.ok(manual);
  assert.equal(countItem(state, manual.id), 1);
  assert.equal(state.customItems[manual.id].kind, 'manual');
  const result = studyManual(state, manual.id);
  assert.equal(result.ok, true);
  assert.ok(state.player.skills.includes('迷魂香'));
  assert.equal(countItem(state, manual.id), 0);
});
