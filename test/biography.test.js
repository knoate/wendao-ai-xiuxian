import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,acceptSaga,questAction,settleSagaFight,advanceTime,travelTo} from '../src/renderer/js/game/state.js';
import {sagaOffers} from '../src/renderer/js/game/quest-sagas.js';
import {startRealmOptions} from '../src/renderer/js/game/stats.js';
import {openingFacts} from '../src/renderer/js/game/opening.js';
import {buildSnapshot} from '../src/renderer/js/game/prompt.js';
import {buildLifeStage,completeLifePath,resolveLifeFields} from '../src/renderer/js/game/life-path.js';

const base={name:'沈遥',gender:'女',rootId:'dual',backgroundId:'rogue',startSceneId:'qixuanmen_gate'};
const start=opts=>createGameState({...base,creation:{},lifeSettings:{past:'rival',vow:'guard',family:'clan'},...opts});
const take=(s,key)=>acceptSaga(s,sagaOffers(s).find(a=>a.key===key)).quest;
function go(s,name){
  s.player.stamina=100;
  assert.ok(travelTo(s,s.map.nodes.find(n=>n.name===name).id,'foot',{story:true}).ok);
}

test('家门和年谱进入开局与后续叙事，旧档不补造关系',()=>{
  const s=start(),b=s.biography;
  assert.deepEqual(b.bonds.map(n=>n.relationship),['父亲','母亲','妹妹','仇敌','师父']);
  assert.ok(b.bonds.every(n=>s.npcs.some(x=>x.name===n.name && x.location && x.realm)));
  assert.match(openingFacts(s).家世年谱,/沈氏旁支/);
  assert.match(JSON.stringify(buildSnapshot(s)),/墨印沉冤/);
  const old=createGameState(base);
  ensureStateDefaults(old);
  assert.equal(old.biography,undefined);
});

test('各境界积年苦修均保留寿元，已故亲人只入年谱',()=>{
  for(const option of startRealmOptions()){
    const s=start({startRealmId:option.id,lifeSettings:{years:'long'}});
    assert.ok(s.player.age<option.lifespan,option.id);
    assert.ok(s.biography.timeline.every(e=>e.age<=s.player.age));
  }
  const s=start({startRealmId:'r3-0'});
  assert.equal(s.player.age,191);
  assert.ok(s.biography.departed.includes('陆芸娘（母亲）'));
  assert.ok(!s.npcs.some(n=>n.name==='陆芸娘'));
  assert.ok(s.npcs.some(n=>n.name===s.biography.contact));
});

test('五轮推演的新旧模板仅结算一次天赋',()=>{
  const fields=resolveLifeFields(base,'manual',{},7);
  const choices=Array.from({length:5},(_,i)=>buildLifeStage(i,{fields,priorTags:[],seed:7}).options[0]);
  const path=completeLifePath(fields,choices,{strategy:'manual'});
  const expected=start({lifePath:{...path,talent:null}}).player;
  for(const includesTalent of [true,undefined]){
    const p=start({lifePath:{...path,includesTalent}}).player;
    assert.equal(p.luck,expected.luck);
    assert.deepEqual(p.combat,expected.combat);
  }
});

test('立志随经历推演，也能指定家门与身世',()=>{
  const s=start({lifeSettings:{},lifePath:{choices:[{age:9,title:'不肯退让',tags:['ruthless']}]}});
  assert.equal(s.biography.vow,'vengeance');
  assert.equal(s.biography.past,'rival');
  const t=start({lifeSettings:{family:'refuge',past:'seal',vow:'study'}});
  assert.equal(t.biography.bonds[0].relationship,'养父');
  assert.equal(t.biography.quest,'无名谱页');
  assert.equal(t.player.combat.sense,start().player.combat.sense+2);
  assert.equal(s.player.combat.atk,t.player.combat.atk+3);
});

for(const choice of ['light','dark']) test('同窗旧怨读档续接与一年后回访 · '+choice,()=>{
  let s=start();
  const {home,site,contact}=s.biography;
  const {id}=take(s,'oldDebt');
  go(s,home);
  s=JSON.parse(JSON.stringify(s));
  ensureStateDefaults(s);
  go(s,site);
  const {encounter}=questAction(s,id,'fight');
  assert.ok(settleSagaFight(s,encounter,'player'));
  assert.ok(questAction(s,id,choice).ok);
  assert.equal(questAction(s,id,choice).ok,false);
  assert.equal(s.chronicles.oldDebt.choice,choice);
  assert.equal(s.factions.find(f=>f.name===s.biography.clan).reputation,choice==='light'?15:5);
  assert.equal(s.player.heartDemon,choice==='light'?0:3);
  assert.equal(s.npcs.find(n=>n.name===contact).affinity,choice==='light'?0:-85);
  const next=take(s,'heirloom');
  assert.equal(questAction(s,next.id,'finish').ok,false);
  advanceTime(s,360);
  go(s,home);
  assert.ok(questAction(s,next.id,'finish').ok);
  assert.ok(s.chronicles.heirloom);
  assert.ok(!sagaOffers(s).some(a=>['oldDebt','heirloom'].includes(a.key)));
});

