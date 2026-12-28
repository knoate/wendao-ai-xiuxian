import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,gainExp,travelTo,enterMapPlace} from '../src/renderer/js/game/state.js';
import {BACKGROUNDS,TRAITS,baselineCombat} from '../src/renderer/js/game/stats.js';
import {WORLD_POIS} from '../src/renderer/js/game/worldmap.js';
import {worldStartOfPoi,startSceneFromWorldStart} from '../src/renderer/js/game/worldstart.js';
import {questNode,tracked} from '../src/renderer/js/game/quest-progress.js';
import {roadRoute} from '../src/renderer/js/game/journey.js';
import {exploreSite} from '../src/renderer/js/game/exploration.js';
import {creationRules,localOpening,openingMessages,parseOpening,traitCost} from '../src/renderer/js/game/opening.js';

const start=(options={})=>createGameState({name:'秋白',gender:'女',rootId:'dual',backgroundId:'rogue',startSceneId:'qixuanmen_gate',creation:{mode:'free'},...options});

test('逍遥保留资源，逆天限制命格与收益，自定义规则读档有效',()=>{
  const normal=start(),hard=start({creation:{mode:'hard'}});
  assert.equal(hard.player.stones,Math.round(normal.player.stones/2));
  gainExp(hard,20);
  assert.equal(hard.player.exp,17);
  const traits=TRAITS.filter(t=>['swordheart','keen'].includes(t.id));
  assert.equal(traitCost(traits),25);
  assert.throws(()=>start({traitIds:traits.map(t=>t.id),creation:{mode:'hard'}}),/超出预算/);
  const custom=start({creation:{mode:'custom',stones:200,exp:50,budget:35}});
  assert.equal(custom.player.stones,normal.player.stones*2);
  const saved=ensureStateDefaults(JSON.parse(JSON.stringify(custom)));
  gainExp(saved,20);
  assert.equal(saved.player.exp,11);
  assert.equal(creationRules({mode:'custom',budget:1000}).budget,200);
});

test('传承遗泽和序章来源在读档后保留，初始资源不重复结算',()=>{
  const state=start({legacyBoonId:'stones',creation:{mode:'hard'}});
  state.opening.source='ai';
  const loaded=ensureStateDefaults(JSON.parse(JSON.stringify(state)));
  assert.equal(loaded.opening.source,'ai');
  assert.equal(loaded.opening.legacyBoonName,'灵石余荫');
  assert.equal(loaded.player.stones,state.player.stones);
  assert.equal(loaded.player.stones,Math.round((start().player.stones+300)/2));
});

test('凡人开局不带入前次掷出的高境界属性',()=>{
  const s=start({startRealmId:'mortal',startCombat:{atk:9000}});
  assert.equal(s.player.combat.atk,baselineCombat(0,0).atk+(s.biography.vow==='vengeance'?3:0));
  assert.equal(s.player.mortal,true);
  assert.ok(exploreSite(s,'scan').ok);
  assert.equal(s.player.mortal,true);
});

test('八种出身同一地点有独立任务、正文、行动选项且能完成',()=>{
  const titles=new Set();
  for(const bg of BACKGROUNDS){
    const s=start({backgroundId:bg.id});
    const q=tracked(s),o=q.objectives[0];
    const opening=localOpening(s);
    titles.add(q.title);
    assert.ok(opening.text.includes(bg.name));
    assert.equal(opening.choices.length,3);
    const n=questNode(s,o.target);
    if(n.id!==s.map.currentId) assert.ok(travelTo(s,n.id,'foot',{story:true}).ok);
    if(o.type==='explore') assert.ok(exploreSite(s,'scan').ok);
    if(o.type==='visit' && o.target!==n.name) assert.ok(enterMapPlace(s,n.places.find(p=>o.target.endsWith(p.name)).id).ok);
    assert.equal(q.status,'done',bg.name);
  }
  assert.equal(titles.size,8);
});

test('所有世界地点和出身组合都有可达的首个任务',()=>{
  for(const p of WORLD_POIS){
    const scene=startSceneFromWorldStart(worldStartOfPoi(p));
    for(const bg of BACKGROUNDS){
      const s=start({backgroundId:bg.id,startScene:scene,startSceneId:scene.id});
      const target=tracked(s).objectives[0].target;
      assert.ok(roadRoute(s.map,questNode(s,target),{travel:1}),p.name+bg.name);
      assert.doesNotMatch(localOpening(s).text,/undefined/);
    }
  }
});

test('序章使用履历与天赋，模型只能写入叙事、选项及任务文案',()=>{
  const s=start({lifePath:{summary:'学医三年',talent:{name:'悬壶'}}});
  const data=JSON.parse(openingMessages(s)[1].content);
  assert.equal(data.前半生,'学医三年');
  assert.equal(data.天赋,'悬壶');
  const raw={...localOpening(s),stones:9999,title:'松下问药',hook:'山风送来药香。'};
  const parsed=parseOpening(JSON.stringify(raw));
  assert.equal(parsed.stones,undefined);
  assert.equal(parsed.title,raw.title);
  assert.equal(parseOpening('invalid'),null);
  assert.equal(parseOpening(JSON.stringify({...raw,text:raw.text+'<state>{}</state>'})),null);
  assert.equal(parseOpening(JSON.stringify({...raw,choices:['重复','重复']})),null);
});

