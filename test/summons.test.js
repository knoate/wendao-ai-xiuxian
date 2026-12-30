import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,addItem,countItem} from '../src/renderer/js/game/state.js';
import {workshop,craftSummon,cloneName} from '../src/renderer/js/game/summons.js';
import {ensureEcology,leader,wildEncounter} from '../src/renderer/js/game/ecology.js';
import {battleAction,createBattle,finishBattle,battleTools,previewStrike} from '../src/renderer/js/game/battle.js';
import {getSkillDef,createSkillDef} from '../src/renderer/js/game/skills.js';
import {makeEnemy} from '../src/renderer/js/game/stats.js';

function start(){
 const s=createGameState({name:'方行',rootId:'dual',backgroundId:'rogue',startSceneId:'caixia_wilds'});
 s.player.stones=100;
 return s;
}
function hunt(s,choice='normal',props={}){
 const pack=ensureEcology(s).find(p=>p.at===s.map.currentId);
 const b=createBattle(s,wildEncounter(s,leader(pack).id));
 b.enemy.hp=0;
 Object.assign(b,{over:true,winner:'player'},props);
 const result=finishBattle(s,b,choice);
 assert.equal(finishBattle(s,b,choice),result);
 return result;
}
function practice(s){
 const enemy={...makeEnemy(0,0,22),hp:99999,maxHp:99999,skills:[],atk:1,mAtk:1};
 const b=createBattle(s,enemy);
 b.testMode=true;
 b.playerSpirit=80;
 return b;
}
test('分身技能独立协攻三次，不能叠加，不建永久档案',()=>{
 const s=start();
 assert.ok(craftSummon(s,'clone').ok);
 assert.equal(s.player.stones,70);
 assert.ok(!craftSummon(s,'clone').ok);
 const def=getSkillDef(s,cloneName),b=practice(s);
 assert.equal(def.mechanic,'summonClone');
 assert.ok(previewStrike(s,b,b.enemy,def).summon);
 assert.equal(createSkillDef({name:'化影术',summonClone:true}).mechanic,'summonClone');
 const count=s.beasts.length;
 battleAction(s,b,'skill',cloneName);
 assert.equal(b.clone.turns,2);
 const spirit=b.playerSpirit;
 battleAction(s,b,'skill',cloneName);
 assert.equal(b.playerSpirit,spirit);
 assert.equal(b.turn,1);
 battleAction(s,b,'defend');
 battleAction(s,b,'defend');
 assert.equal(b.clone,undefined);
 assert.equal(b.log.filter(e=>e.reaction==='分身协击').length,3);
 assert.equal(s.beasts.length,count);
});
test('放生、认主、切磋、演武及僵持均不掉遗骸',()=>{
 for(const [key,props] of [['mercy',{}],['bond',{}],['normal',{mode:'spar'}],['normal',{testMode:true}],['normal',{equalTurns:true}],['normal',{selfDestructed:true}]]){
   const s=start();
   hunt(s,key,props);
   assert.equal(s.player.husks?.length||0,0);
 }
});
for(const style of ['fang','guard']) test(style+' 尸傀：遗骸只用一次，存读档保持，召唤四轮后退场',()=>{
 const s=start();
 hunt(s);
 assert.equal(s.player.husks.length,1);
 addItem(s,'beast_core',1);
 const count=countItem(s,'beast_core');
 const row=workshop(s).find(r=>r.style===style);
 s.player.stones=0;
 assert.equal(craftSummon(s,row.key).ok,false);
 assert.equal(countItem(s,'beast_core'),count);
 s.player.stones=100;
 assert.ok(craftSummon(s,row.key).ok);
 assert.ok(!craftSummon(s,row.key).ok);
 assert.equal(s.player.stones,100-row.cost);
 assert.equal(countItem(s,'beast_core'),count-1);
 const t=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
 const b=practice(t);
 assert.equal(b.companion,'');
 const tool=()=>battleTools(t,b,b.enemy).find(x=>x.construct);
 assert.equal(tool().construct.style,style);
 b.mode='spar';assert.equal(tool(),undefined);b.mode='';
 battleAction(t,b,'tool',null,tool().key);
 assert.equal(b.construct.turns,3);
 assert.ok(tool().blocked);
 for(let i=0;i<3;i++)battleAction(t,b,'defend');
 assert.equal(b.construct,undefined);
 assert.ok(tool().blocked);
 assert.equal(b.log.filter(e=>style==='fang'?e.reaction==='破阵突袭':e.reaction===row.name).length,4);
});
