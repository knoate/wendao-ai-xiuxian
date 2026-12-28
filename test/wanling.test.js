import test from 'node:test';
import assert from 'node:assert/strict';
import {applyStateDelta,createGameState,ensureStateDefaults,upsertNpc,upsertBeast} from '../src/renderer/js/game/state.js';
import {makeEnemy} from '../src/renderer/js/game/stats.js';
import {npcEnemyFor,npcCombat} from '../src/renderer/js/game/npcs.js';
import {parseEvolutionDelta} from '../src/renderer/js/game/evolution.js';
import {settleChoice} from '../src/renderer/js/game/battle-trials.js';
import {createBattle,battleAction} from '../src/renderer/js/game/battle.js';
const game=()=>createGameState({name:'观澜',rootId:'dual',backgroundId:'rogue'});
test('对白占位补齐、异门同名、重载和战力',()=>{
 const s=game();
 upsertNpc(s,{name:'沈衡'});
 const {delta}=parseEvolutionDelta('character',JSON.stringify({npcs:[{name:'沈衡',identity:'亲传弟子',age:18,root:'variant',elements:['thunder'],faction:'青云门',atk:999999}]}));
 upsertNpc(s,delta.npcs[0]);
 const n=s.npcs[0];
 assert.equal(n.foundation.root,'variant');
 assert.equal(n.foundation.elements[0],'thunder');
 assert.ok(n.realm && n.skills.length && n.foundation.stones>0);
 const c=npcCombat(n);
 assert.ok(c.atk<999999 && c.atk>npcCombat({...n,foundation:null}).atk);
 const saved=structuredClone(n.foundation);
 upsertNpc(s,{name:'沈衡',faction:'灵剑门',identity:'长老',age:96});
 upsertNpc(s,{name:'沈衡',faction:'灵剑门',note:'再次相遇'});
 assert.equal(s.npcs.length,2);
 assert.equal(s.npcs[1].note,'再次相遇');
 assert.equal(npcEnemyFor(s,'沈衡·灵剑门').npcId,s.npcs[1].id);
 ensureStateDefaults(s);
 assert.deepEqual(s.npcs[0].foundation,saved);
});
test('旧档不改原境界、命格、技能，凡人不获战力',()=>{
 const s=game();
 s.npcs=[{name:'甲',realm:'元婴中期'},{name:'乙',realm:'凡人'}];
 ensureStateDefaults(s);
 assert.equal(s.npcs[0].realm,'元婴中期');
 assert.deepEqual(s.npcs[0].skills,[]);
 assert.deepEqual(s.npcs[0].traits,[]);
 assert.equal(npcCombat(s.npcs[1]).hp,0);
});
test('种族决定术法、属性和战斗风格',()=>{
 for(const [name,el] of Object.entries({赤焰狼:'fire',青鸾:'wind',雷纹虎:'thunder',寒潭蛟:'ice',玄甲龟:'earth',噬魂蛛:'wood'})){
   const a=makeEnemy(0,0,1,{name}), b=makeEnemy(0,0,77,{name});
   assert.equal(a.element,el);
   assert.deepEqual(a.skills,b.skills);
 }
 assert.ok(makeEnemy(0,0,1,{name:'玄甲龟'}).def>makeEnemy(0,0,1,{name:'雷纹虎'}).def);
});
test('自创物种异地同名，认主只更新实际个体',()=>{
 const s=game();
 const {delta}=parseEvolutionDelta('character',JSON.stringify({beasts:[{name:'小白',species:'月羽貂',elementHint:'ice',abilities:['飞雪','霜网'],location:'北山'}]}));
 const a=upsertBeast(s,delta.beasts[0]).beast;
 const b=upsertBeast(s,{name:'小白',species:'月羽貂',location:'南山'}).beast;
 assert.notEqual(a.id,b.id);
 const e=makeEnemy(0,0,2,{name:b.name,beast:b});
 assert.equal(e.element,'ice');
 assert.equal(e.skills[0].name,'飞雪');
 e.beastId=b.id;
 settleChoice(s,{enemy:e,winner:'player'},'bond');
 ensureStateDefaults(s);
 assert.equal(s.beasts.length,2);
 assert.equal(s.beasts[1].status,'bonded');
 assert.equal(s.beasts[0].status,'wild');
});
test('赤焰狼咬中会造成灼烧',()=>{
 const s=game();
 const e=makeEnemy(0,0,3,{name:'赤焰狼',playerStage:0});
 e.skills=[{...e.skills[0],chance:100}];
 const b=createBattle(s,e);
 b.dice={pool:Array(100).fill(18),index:0,draws:0};
 for(let i=0;i<8&&!b.over;i++) battleAction(s,b,'defend');
 assert.ok(b.log.some(row=>row.reaction==='灼烧'));
});

test('剧情演化区分同名修士，保留新人的年龄与境界',()=>{
 const s=game();
 upsertNpc(s,{name:'陆平',identity:'散修',realm:'炼气二层',age:18});
 const d={npcs:[{name:'陆平',distinct:'西岭',identity:'剑修',age:56,realm:'筑基中期'}],encounter:{name:'陆平'}};
 applyStateDelta(s,d);
 const n=s.npcs.find(x=>x.name==='陆平·西岭');
 assert.equal(n.age,56);
 assert.equal(n.realm,'筑基中期');
 assert.equal(d.encounter.name,n.name);
 assert.equal(s.npcs[0].age,18);
});
