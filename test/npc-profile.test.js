import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoNpcTraits,
  normalizeNpcLife,
  normalizeNpcTraits,
  npcCombat,
  npcEnemy,
  npcEnemyFor,
  npcRealmOf,
  npcTraitNames
} from '../src/renderer/js/game/npcs.js';
import { TRAITS, TRAIT_TIERS } from '../src/renderer/js/game/stats.js';
import { createGameState, ensureStateDefaults, upsertNpc } from '../src/renderer/js/game/state.js';
import { parseStateDelta } from '../src/renderer/js/game/protocol.js';
import { buildMessages } from '../src/renderer/js/game/prompt.js';

function makeState() {
  return createGameState({
    name: '试炼者',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    startSceneId: 'qingniu_town'
  });
}

test('人物境界文本可解析为境界与层次', () => {
  assert.deepEqual(
    { realm: npcRealmOf({ realm: '炼气三层' }).realm, stage: npcRealmOf({ realm: '炼气三层' }).stage },
    { realm: 0, stage: 2 }
  );
  assert.equal(npcRealmOf({ realm: '筑基中期' }).stage, 1);
  assert.equal(npcRealmOf({ realm: '结丹后期' }).stage, 2);
  assert.equal(npcRealmOf({ realm: '元婴大圆满' }).stage, 3);
  assert.equal(npcRealmOf({ realm: '金丹后期' }).realm, 2);
  assert.equal(npcRealmOf({ realm: '炼气十三层' }).stage, 12);
  assert.equal(npcRealmOf({ realm: '凡人' }).mortal, true);
  assert.equal(npcRealmOf({}).mortal, true);
});

test('人物命格按境界上限生成，凡人没有命格', () => {
  assert.deepEqual(autoNpcTraits({ name: '王二', realm: '凡人' }), []);
  const low = autoNpcTraits({ name: '厉飞雨', realm: '炼气三层' });
  assert.ok(low.length >= 1);
  assert.deepEqual(low, autoNpcTraits({ name: '厉飞雨', realm: '炼气三层' }), '同一人物应稳定');

  const tierIndex = (id) => TRAIT_TIERS.findIndex((tier) => tier.id === TRAITS.find((t) => t.id === id)?.tier);
  for (const id of low) assert.ok(tierIndex(id) <= 2, '炼气人物不应有高阶命格');

  const high = autoNpcTraits({ name: '玄骨上人', realm: '化神后期' });
  assert.ok(high.length >= 1);
  assert.ok(high.every((id) => TRAITS.some((trait) => trait.id === id)));
});

test('人物命格与人生记载会过滤非法数据', () => {
  assert.deepEqual(normalizeNpcTraits(['swordheart', 'swordheart', 'not-exist', 'lucky']), [
    'swordheart',
    'lucky'
  ]);
  assert.deepEqual(normalizeNpcTraits('swordheart'), []);
  assert.deepEqual(normalizeNpcLife({ origin: '  越国墨府 ', past: '', goal: 123 }), {
    origin: '越国墨府'
  });
  assert.deepEqual(normalizeNpcLife(null), {});
});

test('人物战力由境界与命格共同决定', () => {
  const mortal = npcCombat({ name: '王二', realm: '凡人' });
  for (const key of Object.keys(mortal)) assert.equal(mortal[key], 0);

  const low = npcCombat({ name: '厉飞雨', realm: '炼气三层' });
  const high = npcCombat({ name: '厉飞雨', realm: '结丹中期' });
  assert.ok(low.hp > 0 && low.atk > 0);
  assert.ok(high.hp > low.hp && high.atk > low.atk);

  const base = npcCombat({ name: '厉飞雨', realm: '炼气三层', traits: [] });
  const buffed = npcCombat({ name: '厉飞雨', realm: '炼气三层', traits: ['strong'] });
  assert.ok(buffed.atk > base.atk, '命格应计入人物战力');
});

test('人物档案写进提示词且不再带六维资质', () => {
  const state = makeState();
  upsertNpc(state, {
    name: '厉飞雨',
    realm: '炼气八层',
    identity: '七玄门弟子',
    relationship: '友善',
    life: { goal: '拜入黄枫谷' }
  });
  const npc = state.npcs[0];
  assert.equal(npc.attrs, undefined);
  assert.ok(npcTraitNames(npc).length >= 1);

  const { messages } = buildMessages({ state, loreEntries: [], userInput: '继续赶路' });
  const text = messages.map((message) => message.content).join('\n');
  assert.doesNotMatch(text, /属:根/);
  assert.match(text, /命:/);
  assert.match(text, /求:拜入黄枫谷/);
});

test('新人物补齐命格与人生，旧存档读入时不凭空补', () => {
  const state = makeState();
  upsertNpc(state, { name: '墨大夫', realm: '筑基中期', identity: '墨府供奉', faction: '墨府' });
  const npc = state.npcs[0];
  assert.equal(npc.attrs, undefined);
  assert.ok(npc.traits.length >= 1, '首次登场的人物可以补默认命格');
  assert.ok(npc.skills.length >= 1, '首次登场的人物可以补默认本领');
  assert.equal(npc.life.origin, '墨府 · 墨府供奉');

  const legacy = {
    ...state,
    npcs: [{ name: '墨大夫', realm: '筑基中期', skills: [], attrs: { str: 9 } }]
  };
  ensureStateDefaults(legacy);
  const loaded = legacy.npcs[0];
  assert.equal(loaded.attrs, undefined, '旧存档的六维应被清掉');
  assert.deepEqual(loaded.traits, [], '读档不应给老人物凭空补命格');
  assert.deepEqual(loaded.skills, [], '读档不应给老人物凭空补本领');

  // 再次读档仍保持原样，不会越读越多
  ensureStateDefaults(legacy);
  assert.deepEqual(legacy.npcs[0].traits, []);
  assert.deepEqual(legacy.npcs[0].skills, []);
});

test('越境人物会留手：比自己强的人物收着打，同境保持真实', () => {
  const npc = { name: '厉飞雨', realm: '炼气三层', identity: '七玄门弟子', traits: ['swordheart'] };
  const real = npcCombat(npc);

  // 玩家炼气二层，对方炼气三层：高一层，收着打
  const oneAbove = npcEnemy(npc, { playerRealm: 0, playerStage: 1 });
  assert.equal(oneAbove.npcEdge, 1);
  assert.ok(oneAbove.hp < real.hp, '高一层就该收着打');
  assert.ok(oneAbove.atk < real.atk);
  assert.ok(oneAbove.def < real.def);

  // 玩家炼气一层：差得越多，收得越多
  const twoAbove = npcEnemy(npc, { playerRealm: 0, playerStage: 0 });
  assert.equal(twoAbove.npcEdge, 2);
  assert.ok(twoAbove.hp < oneAbove.hp);

  // 不比玩家强时，按真实数值上场
  const strongerPlayer = npcEnemy(npc, { playerRealm: 1, playerStage: 0 });
  assert.equal(strongerPlayer.npcEdge, 0);
  assert.equal(strongerPlayer.hp, Math.max(1, Math.round(npcCombat(npc).hp)));
});

test('具名人物参战按自己的境界、命格与技能结算', () => {
  const state = makeState();
  upsertNpc(state, {
    name: '厉飞雨',
    realm: '炼气八层',
    identity: '七玄门弟子',
    relationship: '敌视',
    traits: ['swordheart']
  });
  const npc = state.npcs[0];
  const enemy = npcEnemyFor(state, '厉飞雨');
  const combat = npcCombat(npc);
  assert.equal(enemy.name, '厉飞雨');
  assert.equal(enemy.realm, npcRealmOf(npc).realm);
  assert.equal(enemy.stage, npcRealmOf(npc).stage);
  // 玩家炼气一层、对方炼气八层，越境出手会留手，但不会超过真实数值
  assert.ok(enemy.npcEdge > 0);
  assert.ok(enemy.hp <= combat.hp);
  assert.ok(enemy.maxHp === enemy.hp);
  assert.ok(enemy.atk <= combat.atk);
  assert.ok(enemy.def <= combat.def);
  assert.ok(enemy.agi <= combat.spd);
  assert.equal(enemy.tier, 0);
  assert.deepEqual(enemy.npcTraits, npcTraitNames(npc));
  assert.deepEqual(enemy.npcSkills, npc.skills);
  assert.equal(enemy.skills.length, npc.skills.length);

  // 凡人不上战场，仍走普通遭遇
  upsertNpc(state, { name: '王二', realm: '凡人' });
  assert.equal(npcEnemyFor(state, '王二'), null);
  assert.equal(npcEnemyFor(state, '查无此人'), null);

  // 具名人物的境界差决定 tier，而不是由 AI 随便标
  const high = npcEnemy({ name: '玄骨上人', realm: '结丹中期' }, { playerRealm: 0 });
  assert.equal(high.tier, 2);
  assert.ok(high.hp > enemy.hp);
});

test('人物习得新本领时保留旧本领', () => {
  const state = makeState();
  upsertNpc(state, {
    name: '厉飞雨',
    realm: '炼气八层',
    skills: [{ name: '青元剑诀', type: 'attack', power: 50 }]
  });
  upsertNpc(state, { name: '厉飞雨', skills: [{ name: '罗烟步', type: 'stun' }] });
  const npc = state.npcs[0];
  const names = npc.skills.map((skill) => skill.name);
  assert.ok(names.includes('青元剑诀'), '旧技能不应被冲掉');
  assert.ok(names.includes('罗烟步'), '新技能应写入');
});

test('协议会保留人物命格与人生字段，并忽略六维', () => {
  const { delta } = parseStateDelta(
    JSON.stringify({
      npcs: [
        {
          name: '墨大夫',
          realm: '筑基中期',
          attrs: { str: 9, agi: 8, con: 7, spr: 12, wit: 10, luck: 4 },
          traits: ['swordheart', 'bad-id'],
          life: { origin: '越国墨府', past: '曾夺舍失败', goal: '夺舍重修' }
        }
      ]
    })
  );
  const npc = delta.npcs[0];
  assert.equal(npc.attrs, undefined);
  assert.deepEqual(npc.traits, ['swordheart']);
  assert.equal(npc.life.goal, '夺舍重修');
});
