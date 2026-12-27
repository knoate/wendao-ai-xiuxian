import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, addItem, advanceTime, advanceHours, ensureStateDefaults, applyStateDelta } from '../src/renderer/js/game/state.js';
import { giftToNpc, offendNpc } from '../src/renderer/js/game/npc-actions.js';
import { rememberBattle } from '../src/renderer/js/game/battle-story.js';
import { plant, options, letter, answer, turnWheel } from '../src/renderer/js/game/causality.js';
import { buildSnapshot } from '../src/renderer/js/game/prompt.js';
import { closeSaga } from '../src/renderer/js/game/quest-sagas.js';

function setup() {
  const s=createGameState({name:'行舟',rootId:'dual',backgroundId:'rogue'});
  s.npcs=[{name:'沈衡',affinity:20,location:s.location}];
  s.time={year:1,month:12,day:29,hour:23};
  return s;
}
const reload=s=>ensureStateDefaults(JSON.parse(JSON.stringify(s)));

test('跨年赠礼只生成一次回礼，未到期不可偷看或结算',()=>{
  const s=setup(), n=s.npcs[0];
  addItem(s,'heal_pill',2);
  assert.ok(giftToNpc(s,n,'heal_pill').ok);
  s.turn++;
  giftToNpc(s,n,'heal_pill');
  assert.equal(s.threads.length,1);
  const [r]=s.threads;
  advanceHours(s,1);
  advanceTime(s,3);
  assert.deepEqual(options(r),[]);
  assert.equal(letter(r),'');
  assert.doesNotMatch(buildSnapshot(s),/雪中送炭/);
  assert.equal(answer(s,r.id,0).ok,false);
  advanceTime(s,1);
  assert.match(letter(r),/雪中送炭/);
  const loaded=reload(s), stones=loaded.player.stones;
  assert.ok(answer(loaded,r.id,0).ok);
  assert.equal(loaded.player.stones,stones+6);
  assert.equal(answer(reload(loaded),r.id,1).ok,false);
  plant(loaded,'gift','又赠礼',loaded.npcs[0]);
  assert.equal(loaded.threads.length,1);
});

test('转助善缘十日后回响，长闭关和分段推进一致',()=>{
  const s=setup();
  plant(s,'gift','赠礼',s.npcs[0]);
  advanceTime(s,30);
  const [r]=s.threads;
  assert.ok(answer(s,r.id,1).ok);
  const other=reload(s), rep=s.player.reputation;
  advanceTime(s,9);
  assert.equal(s.player.reputation,rep);
  advanceTime(s,1);
  advanceTime(other,10);
  assert.equal(s.player.reputation,rep+3);
  assert.deepEqual(s.threads,other.threads);
  assert.deepEqual(turnWheel(s),[]);
  assert.equal(s.player.reputation,rep+3);
});

test('旧档与模型文本不补发奖励，失效人物不能回信',()=>{
  const s=setup();
  s.player.karma=['曾有故交'];
  applyStateDelta(s,{karma:['曾手下留情']});
  assert.deepEqual(reload(s).threads,[]);
  plant(s,'mercy','留情',s.npcs[0]);
  s.npcs[0].dead=true;
  advanceTime(s,90);
  assert.equal(s.threads[0].status,'done');
  assert.equal(answer(s,s.threads[0].id,0).ok,false);
});

test('结仇后可赔礼，钱不够时保留选择',()=>{
  const s=setup(),n=s.npcs[0];
  offendNpc(s,n);
  advanceTime(s,3);
  s.player.stones=0;
  const before=n.affinity;
  assert.equal(answer(s,s.threads[0].id,0).ok,false);
  assert.equal(n.affinity,before);
  s.player.stones=8;
  assert.ok(answer(s,s.threads[0].id,0).ok);
  assert.equal(s.player.stones,0);
  assert.equal(n.affinity,before+10);
  assert.equal(n.destiny.pending,'');
});

test('斗法处置只对真实故人种因，跨月后结算受上限约束',()=>{
  const s=setup();
  rememberBattle(s,{enemy:{name:'无名'}},{choice:'mercy'});
  for(const choice of ['mercy','levy']) rememberBattle(s,{enemy:s.npcs[0]},{choice});
  assert.equal(s.threads.length,2);
  advanceTime(s,40);
  s.npcs[0].affinity=98;
  assert.match(answer(s,s.threads[0].id,0).message,/好感\+2/);
  assert.ok(answer(s,s.threads[1].id,1).ok);
  assert.equal(s.npcs[0].battleAftermath,undefined);
});

test('善恶任务落入两种不同的后续',()=>{
  for(const choice of ['light','dark']) {
    const s=setup();
    closeSaga(s,{title:'家印',status:'done',arc:{key:'origin',steps:[],index:0}},choice);
    advanceTime(s,12);
    assert.equal(s.threads[0].kind,choice);
    assert.equal(options(s.threads[0]).length,2);
    assert.ok(answer(s,s.threads[0].id,1).ok);
    assert.equal(s.threads[0].status,choice==='dark'?'done':'relay');
  }
});
