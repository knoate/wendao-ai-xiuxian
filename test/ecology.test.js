import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,advanceTime,ensureStateDefaults} from '../src/renderer/js/game/state.js';
import {ensureEcology,wildEncounter,leader,matchWild,wildTravel,inTide} from '../src/renderer/js/game/ecology.js';
import {createBattle,finishBattle} from '../src/renderer/js/game/battle.js';
import {questDay} from '../src/renderer/js/game/quest-progress.js';
const start=()=>createGameState({name:'方行',rootId:'dual',backgroundId:'rogue',startSceneId:'caixia_wilds'});
function local(s){return ensureEcology(s).find(p=>p.at===s.map.currentId)}
function fight(s,p,outcome,choice){
 const enemy=wildEncounter(s,leader(p).id);
 const b=createBattle(s,enemy);
 b.over=true;b.winner=outcome;
 enemy.hp=outcome==='player'?0:Math.ceil(enemy.hp*.4);
 const result=finishBattle(s,b,choice);
 assert.equal(finishBattle(s,b,choice),result);
 return enemy;
}
test('旧档初始化及日历推进，不随对话或读档重置',()=>{
 const s=start();delete s.ecology;ensureStateDefaults(s);
 const p=local(s);
 assert.ok(p && p.members.length>=3);
 assert.ok(ensureEcology(s).some(x=>x.qi>=7 && leader(x).realm>=1));
 const snap=structuredClone(s);
 advanceTime(s,56);
 for(let i=0;i<56;i++) advanceTime(snap,1);
 assert.deepEqual(s.ecology,snap.ecology);
});
test('战后跨存档保留个体伤势，角色升阶不重算兽阶',()=>{
 const s=start(),p=local(s);
 const e=fight(s,p,'fled');
 const r=JSON.parse(JSON.stringify(s));ensureStateDefaults(r);
 r.player.realm=4;
 const next=matchWild(r,{name:e.name});
 assert.equal(next.wildId,e.wildId);
 assert.equal(next.hp,e.hp);
 assert.equal(next.realm,e.realm);
 advanceTime(r,1);
 assert.ok(wildEncounter(r,e.wildId).hp>e.hp);
});
test('猎物不足时迁徙、争夺地盘，隐藏地点不生成兽群',()=>{
 const s=start(),p=local(s);
 p.food=0;p.moveAfter=0;
 while(p.members.length<6)p.members.push({...p.members[0],id:'m'+p.members.length});
 advanceTime(s,7);
 assert.notEqual(p.at,p.home);
 assert.ok(s.ecology.news.some(e=>e.text.includes('争夺猎场')));
 assert.ok(ensureEcology(s).every(x=>s.map.nodes.find(n=>n.id===x.at).discovered!==false));
});
test('兽潮拦路，击退后平息，收服不再野外刷新',()=>{
 const s=start(),p=local(s);
 p.tide=questDay(s)+7;
 const e=wildTravel(s,null).encounter;
 assert.equal(e.wildId,leader(p).id);
 fight(s,p,'player','bond');
 assert.equal(inTide(s,p),false);
 assert.equal(wildEncounter(s,e.wildId),null);
 assert.ok(s.beasts.some(b=>b.name===e.name && b.species===p.species));
});
test('放生后暂时隐匿，七日后可再遇',()=>{
 const s=start(),p=local(s);
 const e=fight(s,p,'player','mercy');
 assert.equal(wildEncounter(s,e.wildId),null);
 advanceTime(s,7);
 s.map.currentId=p.at;
 assert.ok(wildEncounter(s,e.wildId));
});
test('高灵气秘境的首领自然引发兽潮，七日后退潮',()=>{
 const s=start(),p=ensureEcology(s).find(x=>x.qi>=7);
 p.moveAfter=1000;
 while(p.members.length<4) p.members.push({...p.members[1],id:'helper'+p.members.length});
 for(let i=0;i<5 && !inTide(s,p);i++){
   p.food=1;
   advanceTime(s,7);
 }
 assert.ok(inTide(s,p));
 assert.ok(s.ecology.news.some(x=>x.text.includes('兽潮将持续')));
 advanceTime(s,7);
 assert.ok(!inTide(s,p));
});
