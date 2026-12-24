import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState } from '../src/renderer/js/game/state.js';
import { createBattle, battleAction, previewStrike } from '../src/renderer/js/game/battle.js';
import { createSkillDef } from '../src/renderer/js/game/skills.js';
import { generatedSkill } from '../src/renderer/js/game/skill-generator.js';
import { parseStateDelta } from '../src/renderer/js/game/protocol.js';
import { playSequence } from '../src/renderer/js/ui/skill-sequence.js';

function arena(mechanic, hits = 1, count = 1) {
  const state = createGameState({ name: '试剑', rootId: 'dual', backgroundId: 'rogue' });
  state.player.combat.mAtk = 55;
  const targets = Array.from({ length: count }, (_, i) => ({
    name: '木人' + i, hp: 5000, maxHp: 5000, realm: 0, stage: 0,
    atk: 1, def: 4, element: 'metal', skills: [{ type: 'shield', name: '凝盾', chance: 100, value: 1 }]
  }));
  const battle = createBattle(state, targets[0], targets.slice(1));
  battle.seed = 42;
  battle.dice = { pool: Array(60).fill(12), index: 0, draws: 0 };
  battle.playerSpirit = 100;
  battle.playerHp = battle.playerMaxHp - 25;
  const def = createSkillDef({ name: '流岚决', element: 'wind', power: 30, hits, mechanic, target: count > 1 ? 'all' : 'single' });
  battle.sandboxSkillDefs = { [def.name]: def };
  return { state, battle, def, cast: () => battleAction(state, battle, 'skill', def.name).events };
}

test('修复悟法输出、处理重名、忽略无效模组，限制群控与连击', () => {
  const def = generatedSkill('答复：{skillDefs:[{name:“飞霜”,visual:"constructor",mechanic:"freeze",target:"all",hits:99,cost:1,power:90,cooldown:0,},]}', {player:{skills:['飞霜']}});
  assert.equal(def.name, '飞霜·初悟');
  assert.equal(def.visual, undefined);
  assert.equal(def.hits, 3);
  assert.equal(def.cooldown, 3);
  assert.equal(def.active.cost, 23);
  assert.equal(generatedSkill('无效', {}), null);
  assert.equal(generatedSkill('{"name":"剑诀","kind":"passive"}', {}), null);
});

test('剧情与悟法共用机制，存档保留编排，旧定义无需迁移', () => {
  const raw = {name:'月落寒塘',mechanic:'poison',hits:2,choreography:{path:'arc',accent:'invalid'}};
  const json = JSON.stringify({skillDefs:[raw]});
  const def = generatedSkill(json, {});
  assert.deepEqual(parseStateDelta(json).delta.skillDefs[0], JSON.parse(JSON.stringify(def)));
  assert.equal(def.choreography.path, 'arc');
  assert.notEqual(def.choreography.accent, 'invalid');
  assert.equal(createSkillDef({name:'归元玄功'}).choreography, undefined);
});

test('连击共用防御和护盾，群攻逐个结算且不放大伤害', () => {
  const run = hits => {
    const {battle,cast} = arena('direct', hits, 2);
    battle.enemyStatus.shield = {turns:2,value:2};
    return cast().filter(e => e.groupTarget && e.skill);
  };
  const one = run(1), three = run(3);
  assert.equal(three.length, 2);
  assert.equal(three[0].absorbed, 2);
  three.forEach((h,i) => {
    assert.equal(h.segments.length, 3);
    assert.equal(h.segments.reduce((a,b)=>a+b,0), one[i].damage);
  });
});

test('完全抵挡不附毒，未抵挡会触发持续伤害', () => {
  const {battle,cast} = arena('poison');
  battle.enemyStatus.shield = {turns:2,value:999};
  cast();
  assert.equal(battle.enemyStatus.poison, undefined);
  assert.ok(arena('poison').cast().some(e => e.status === 'poison' && e.damage > 0));
});

test('吸血按实际损失结算，不能利用溢出伤害', () => {
  const {battle,cast} = arena('drain');
  battle.enemy.hp = 5;
  assert.equal(cast().find(e => e.heal)?.heal, 1);
});

test('解毒回春只对自身生效，预览与实际恢复一致', () => {
  const {state,battle,def,cast} = arena('cleanse', 3, 2);
  battle.playerStatus.poison = {turns:3,value:10};
  assert.equal(def.target, 'single');
  assert.equal(def.hits, 1);
  const {heal} = previewStrike(state,battle,null,def);
  assert.ok(heal > 0);
  assert.equal(cast().find(e => e.skill === def.name).heal,heal);
  assert.equal(battle.playerStatus.poison, undefined);
  assert.equal(battle.enemy.hp,5000);
});

test('法阵与飞剑按命中时刻编排，落空不触发冲击和余韵，减少动态时跳过', () => {
  const saved = globalThis.document;
  const timings = [];
  const node = () => ({style:{setProperty(){}}, append(){}, animate(_,time){timings.push(time);}});
  const layer = {...node(),clientWidth:360,clientHeight:200};
  const def = createSkillDef({name:'冰剑落',hits:3,effect:{projectile:'blade'},choreography:{path:'rain'}});
  try {
    globalThis.document = {body:{matches:()=>false},createElement:node};
    playSequence(layer,def,500,true);
    assert.deepEqual(timings.filter(t=>t.duration===315).map(t=>t.delay),[500,615,730]);
    timings.length = 0;
    playSequence(layer,def,500,false);
    assert.equal(timings.length,4);
    timings.length = 0;
    document.body.matches = () => true;
    playSequence(layer,def,500,true);
    assert.equal(timings.length,0);
  } finally { globalThis.document = saved; }
});

test('冰冻与眩晕按目标判定，跳过一次行动且不会永久控制', () => {
  for (const mechanic of ['freeze', 'stun']) {
    const {state,battle} = arena(mechanic);
    let triggered = false;
    for (let seed = 1; seed <= 100; seed++) {
      const copy = structuredClone(battle);
      copy.seed = seed;
      const events = battleAction(state, copy, 'skill', '流岚决').events;
      if (!events.some(e => e.reaction === (mechanic === 'freeze' ? '冰冻' : '眩晕'))) continue;
      assert.ok(events.some(e => e.status === 'stun'));
      assert.equal(copy.enemyStatus.stun,undefined);
      assert.equal(Boolean(copy.enemyStatus.frozen), mechanic === 'freeze');
      triggered = true;
      break;
    }
    assert.ok(triggered);
  }
});
