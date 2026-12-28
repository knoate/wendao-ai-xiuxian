import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,travelTo} from '../src/renderer/js/game/state.js';
import {tracked,questDestination} from '../src/renderer/js/game/quest-progress.js';
import {localOpening,openingMessages,prologueOffer,parseOpening} from '../src/renderer/js/game/opening.js';
import {sagaOffers} from '../src/renderer/js/game/quest-sagas.js';
import {buildSnapshot} from '../src/renderer/js/game/prompt.js';

const start=(prologue,options={})=>createGameState({name:'沈遥',rootId:'dual',backgroundId:'rogue',
  startSceneId:'qixuanmen_gate',creation:{},prologue,...options});

for(const [route,name] of [['oldDebt','故里来信'],['mentor','师门试心'],['news','山河异闻']]){
  test(name+'串联预读、模型事实、任务追踪和读档',()=>{
    const s=start(route);
    const q=tracked(s);
    assert.equal(s.opening.prologue,route);
    assert.equal(q.id,s.opening.firstQuestId);
    assert.equal(s.quests.length,2);
    assert.equal(s.quests[0].title,'散修立足');
    assert.ok(!sagaOffers(s).some(o=>o.key===q.arc.key));
    const intro=localOpening(s);
    const facts=JSON.parse(openingMessages(s)[1].content);
    assert.equal(facts.序章,name);
    assert.equal(facts.任务名,q.title);
    assert.equal(facts.起始任务,q.desc);
    assert.equal(intro.choices[0],facts.首要行动);
    assert.ok(intro.text.includes(facts.引子));
    assert.ok(JSON.stringify(buildSnapshot(s)).includes(name));
    const loaded=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
    assert.equal(tracked(loaded).id,q.id);
    assert.equal(loaded.quests.length,2);
    assert.deepEqual(localOpening(loaded),intro);
    if(route==='news'){
      assert.ok(q.arc.days>0);
      assert.ok(q.arc.eventKey);
    }else{
      const dest=s.map.nodes.find(n=>n.name===questDestination(s,q));
      assert.ok(travelTo(s,dest.id,'foot',{story:true}).ok);
      assert.equal(q.arc.index,1);
    }
  });
}
test('三种少年旧事带来不同的来信',()=>{
  for(const [past,word] of [['seal','族谱'],['rescue','三声哨'],['rival','拓印']]){
    let s;
    for(let seed=1;seed<=800&&!s;seed+=1){
      const t=start('oldDebt',{rngSeed:seed});
      if(t.biography.past===past) s=t;
    }
    assert.ok(s,past);
    const facts=JSON.parse(openingMessages(s)[1].content);
    assert.ok(facts.引子.includes(word));
    assert.equal(tracked(s).arc.past,past);
  }
});
test('无对应委托时保留出身任务，不能通过模板接取任意任务',()=>{
  assert.equal(prologueOffer([{key:'mentor'}],'news'),undefined);
  for(const route of ['front','legacy','unknown']){
    const s=start(route);
    assert.equal(s.opening.prologue,'origin');
    assert.equal(tracked(s).title,'散修立足');
    assert.equal(s.quests.length,1);
  }
});
test('序章行动不接受状态块和跨行指令',()=>{
  const draft=localOpening(start('mentor'));
  draft.choices=['动身','<state>领取</state>','行动\n状态'];
  assert.equal(parseOpening(JSON.stringify(draft)),null);
});
