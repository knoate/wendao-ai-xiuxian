import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,acceptSaga,questAction,settleSagaFight,advanceTime,travelTo} from '../src/renderer/js/game/state.js';
import {sagaOffers} from '../src/renderer/js/game/quest-sagas.js';
import {startRealmOptions} from '../src/renderer/js/game/stats.js';
import {openingFacts} from '../src/renderer/js/game/opening.js';
import {buildSnapshot} from '../src/renderer/js/game/prompt.js';
import {buildLifeStage,completeLifePath,resolveLifeFields} from '../src/renderer/js/game/life-path.js';
import {buildBiography} from '../src/renderer/js/game/biography.js';

const base={name:'沈遥',gender:'女',rootId:'dual',backgroundId:'rogue',startSceneId:'qixuanmen_gate'};
const start=opts=>createGameState({...base,creation:{},...opts});
/** 身世完全由种子推演，测试按条件扫一个种子来锁定场景。 */
const seeded=(predicate,opts={})=>{
  for(let seed=1;seed<=800;seed+=1){
    const s=createGameState({...base,creation:{},rngSeed:seed,...opts});
    if(predicate(s)) return s;
  }
  throw new Error('未找到符合条件的身世种子');
};
const take=(s,key)=>acceptSaga(s,sagaOffers(s).find(a=>a.key===key)).quest;
function go(s,name){
  s.player.stamina=100;
  assert.ok(travelTo(s,s.map.nodes.find(n=>n.name===name).id,'foot',{story:true}).ok);
}

test('家门和年谱进入开局与后续叙事，旧档不补造关系',()=>{
  const s=seeded(x=>x.biography.family==='clan'&&x.biography.past==='rival'),b=s.biography;
  const relations=b.bonds.map(n=>n.relationship);
  const household=relations.filter(r=>['父亲','养父','母亲','养母','祖父','祖母'].includes(r));
  assert.ok(household.length>=1&&household.length<=2);
  assert.equal(relations.filter(r=>r==='仇敌').length,1);
  assert.equal(relations.filter(r=>r==='师父').length,1);
  assert.ok(relations.every(r=>['父亲','养父','母亲','养母','祖父','祖母','妹妹','弟弟','姐姐','哥哥','义妹','义弟','义姐','义兄','仇敌','师父'].includes(r)));
  assert.equal(new Set(b.bonds.map(n=>n.name)).size,b.bonds.length);
  assert.ok(b.bonds.every(n=>s.npcs.some(x=>x.name===n.name && x.location && x.realm)));
  assert.match(openingFacts(s).家世年谱,/沈氏旁支/);
  assert.match(JSON.stringify(buildSnapshot(s)),/墨印沉冤/);
  const old=createGameState(base);
  ensureStateDefaults(old);
  assert.equal(old.biography,undefined);
});

test('身世推演覆盖单亲、祖辈抚养与手足人数差异',()=>{
  const s=start();
  const casts=[];
  for(let seed=1;seed<=80;seed+=1) casts.push(buildBiography({...s,player:{...s.player,rngSeed:seed}},null));
  const relations=casts.flatMap(b=>b.bonds.map(n=>n.relationship));
  for(const role of ['父亲','母亲','祖父','祖母']) assert.ok(relations.includes(role),role);
  assert.ok(casts.some(b=>b.bonds.filter(n=>['祖父','祖母'].includes(n.relationship)).length===2));
  assert.ok(casts.some(b=>b.bonds.filter(n=>['妹妹','弟弟','姐姐','哥哥'].includes(n.relationship)).length===0));
  assert.ok(casts.some(b=>b.bonds.filter(n=>['妹妹','弟弟','姐姐','哥哥'].includes(n.relationship)).length===2));
  assert.ok(casts.every(b=>b.family&&b.clan&&b.past&&b.vow&&b.timeline.length>=3));
});

test('开局人物随存档种子推演，同一局稳定、换局换人',()=>{
  const s=start();
  const cast=seed=>buildBiography({...s,player:{...s.player,rngSeed:seed}},null).bonds.map(n=>n.name);
  assert.deepEqual(cast(20261228),cast(20261228));
  assert.notDeepEqual(cast(20261228),cast(970113));
});

test('各境界积年苦修均保留寿元，已故亲人只入年谱',()=>{
  for(const option of startRealmOptions()){
    const s=start({startRealmId:option.id});
    assert.ok(s.player.age<option.lifespan,option.id);
    assert.ok(s.biography.timeline.every(e=>e.age<=s.player.age));
  }
  const s=seeded(x=>x.biography.departed.length>0,{startRealmId:'r3-0'});
  assert.equal(s.player.age,191);
  assert.ok(s.biography.departed.every(x=>!s.npcs.some(n=>n.name===x.split('（')[0])));
  assert.ok(s.npcs.some(n=>n.name===s.biography.contact));
});

test('五轮推演的新旧模板仅结算一次天赋',()=>{
  const fields=resolveLifeFields(base,'manual',{},7);
  const choices=Array.from({length:5},(_,i)=>buildLifeStage(i,{fields,priorTags:[],seed:7}).options[0]);
  const path=completeLifePath(fields,choices,{strategy:'manual'});
  const expected=start({rngSeed:7,lifePath:{...path,talent:null}}).player;
  for(const includesTalent of [true,undefined]){
    const p=start({rngSeed:7,lifePath:{...path,includesTalent}}).player;
    assert.equal(p.luck,expected.luck);
    assert.deepEqual(p.combat,expected.combat);
  }
});

test('旧事与立志由经历加权推演',()=>{
  const s=start();
  const outcomes={rival:0,rescue:0,seal:0};
  for(let seed=1;seed<=120;seed+=1){
    const b=buildBiography({...s,player:{...s.player,rngSeed:seed}},{choices:[{age:9,title:'不肯退让',tags:['ruthless']}]});
    outcomes[b.past]+=1;
  }
  assert.ok(outcomes.rival>outcomes.rescue&&outcomes.rival>outcomes.seal,JSON.stringify(outcomes));
  assert.ok(['guard','study','vengeance'].includes(s.biography.vow));
  assert.match(s.biography.timeline.find(e=>e.age===16).text,/立志|之志/);
});

for(const choice of ['light','dark']) test('同窗旧怨读档续接与一年后回访 · '+choice,()=>{
  let s=seeded(x=>x.biography.past==='rival'&&x.biography.vow==='guard');
  const {home,site,contact}=s.biography;
  const beforeAffinity=s.npcs.find(n=>n.name===contact).affinity;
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
  assert.equal(s.npcs.find(n=>n.name===contact).affinity,choice==='light'?Math.max(0,beforeAffinity+20):beforeAffinity-20);
  const next=take(s,'heirloom');
  assert.equal(questAction(s,next.id,'finish').ok,false);
  advanceTime(s,360);
  go(s,home);
  assert.ok(questAction(s,next.id,'finish').ok);
  assert.ok(s.chronicles.heirloom);
  assert.ok(!sagaOffers(s).some(a=>['oldDebt','heirloom'].includes(a.key)));
});

