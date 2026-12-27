import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import { breakthroughInfo, attemptBreakthrough } from '../src/renderer/js/game/breakthrough.js';
import { createRng } from '../src/renderer/js/util/rng.js';
import { stageNeed, maxHp, maxStageOf } from '../src/renderer/js/game/stats.js';

function readyState(rootId = 'heaven') {
  const state = createGameState({
    name: '破境者',
    gender: '男',
    rootId,
    backgroundId: 'sect'
  });
  state.player.stage = maxStageOf(state.player.realm);
  state.player.exp = stageNeed(state.player);
  state.player.hp = maxHp(state.player);
  return state;
}

function findSeed(predicate) {
  for (let seed = 1; seed < 20000; seed += 1) {
    if (predicate(createRng(seed).d100())) return seed;
  }
  throw new Error('未找到符合条件的 seed');
}

test('三劫预演不扣资源，寿元不足不可燃寿',()=>{
  const s=readyState(), p=s.player;
  p.lifespan=p.age+8;
  p.heartDemon=3;
  const before=JSON.stringify(s);
  for(let i=0;i<27;i++){
    const choices=[i%3,Math.floor(i/3)%3,Math.floor(i/9)];
    const info=breakthroughInfo(s,{choices});
    assert.equal(Boolean(info.trial.blocked),choices[0]===2);
    assert.ok(info.chance>=5 && info.chance<=95);
  }
  assert.equal(attemptBreakthrough(s,{choices:[2,2,2]}).ok,false);
  assert.equal(JSON.stringify(s),before);
});
test('固本明心失败按预演结算',()=>{
  const s=readyState(),p=s.player,choices=[1,2,1];
  p.heartDemon=3;
  p.rngSeed=findSeed(x=>x>95)-1;
  const {exp,spirit}=p;
  const info=breakthroughInfo(s,{choices});
  const r=attemptBreakthrough(s,{choices});
  assert.equal(r.success,false);
  assert.equal(r.chance,info.chance);
  assert.equal(p.exp,Math.floor(exp*0.7));
  assert.equal(p.spirit,Math.floor(spirit/2));
  assert.equal(p.heartDemon,4);
});
test('斩念与两种雷炼在读档后保留',()=>{
  const s=readyState();
  s.player.rngSeed=findSeed(x=>x<=5)-1;
  s.player.heartDemon=3;
  const base=structuredClone(s);
  attemptBreakthrough(base);
  for(const [i,key] of [[1,'atk'],[2,'mAtk']]){
    const t=structuredClone(s);
    assert.ok(attemptBreakthrough(t,{choices:[0,1,i]}).success);
    const saved=JSON.parse(JSON.stringify(t));
    ensureStateDefaults(saved);
    assert.equal(saved.player.heartDemon,0);
    assert.ok(saved.player.combat[key]>base.player.combat[key]);
    assert.equal(attemptBreakthrough(saved).ok,false);
  }
});
