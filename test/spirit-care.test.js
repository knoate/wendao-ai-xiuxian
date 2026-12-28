import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,upsertBeast,advanceTime,addItem,countItem,ensureStateDefaults} from '../src/renderer/js/game/state.js';
import {tendPet,petStats,need} from '../src/renderer/js/game/spirit-care.js';
import {createBattle,battleAction} from '../src/renderer/js/game/battle.js';
import {choosePath} from '../src/renderer/js/game/battle-paths.js';
import {makeEnemy} from '../src/renderer/js/game/stats.js';

function setup(rank='炼气十三层'){
 const s=createGameState({name:'观澜',rootId:'dual',backgroundId:'rogue'});
 const b=upsertBeast(s,{name:'阿霜',species:'寒潭蛟',rank,status:'bonded'}).beast;
 return {s,b,p:b.care,act:key=>tendPet(s,b,key).ok};
}
test('喂养、陪练每日限次，突破与存档重载',()=>{
 const {s,b,p,act}=setup();
 addItem(s,'spirit_herb',2);
 const before=countItem(s,'spirit_herb');
 p.hp=0;p.spirit=0;
 assert.ok(!act('train') && act('feed') && !act('feed'));
 assert.equal(countItem(s,'spirit_herb'),before-1);
 assert.ok(act('train')&&!act('train'));
 assert.equal(p.xp,18);
 advanceTime(s,60);
 assert.equal(p.xp,need(p));
 assert.ok(act('rise'));
 assert.equal(b.rank,'筑基初期');
 const next=JSON.parse(JSON.stringify(s));
 ensureStateDefaults(next);
 assert.deepEqual(next.beasts.find(x=>x.id===b.id).care,p);
 upsertBeast(next,{name:b.name,rank:'渡劫大圆满'});
 assert.equal(next.beasts.find(x=>x.id===b.id).rank,'筑基初期');
});
test('觉醒、渡劫与化形有门槛，保留原契约',()=>{
 const {s,b,p,act}=setup('元婴初期');
 const base=petStats(b);
 addItem(s,'beast_core',1);
 const before=countItem(s,'beast_core');
 assert.ok(!act('awake')&&!act('trial')&&!act('human'));
 assert.equal(countItem(s,'beast_core'),before);
 p.bond=85;p.loyalty=90;
 assert.ok(act('awake')&&!act('awake'));
 assert.equal(countItem(s,'beast_core'),before-1);
 assert.ok(p.awake && petStats(b).hp>base.hp);
 p.hp=1;assert.ok(!act('trial'));
 advanceTime(s,8);
 assert.ok(act('trial')&&!act('human'));
 const partial=JSON.parse(JSON.stringify(s));ensureStateDefaults(partial);
 assert.equal(partial.beasts.find(x=>x.id===b.id).care.bolts,1);
 assert.ok(act('ward')&&act('trial')&&!act('trial')&&act('human')&&!act('human'));
 const r=JSON.parse(JSON.stringify(s));ensureStateDefaults(r);
 assert.ok(r.beasts.find(x=>x.id===b.id).care.human);
 assert.equal(r.npcs.length,s.npcs.length);
});
test('守御时灵兽独立施术，演武和切磋不扣除灵兽资源',()=>{
 const {s,p}=setup('炼气二层');
 const fight=(mode='',sandbox=false)=>{
   const e=makeEnemy(0,0,7,{name:'木人',playerStage:0});
   Object.assign(e,{hp:2000,maxHp:2000,trial:mode,skills:[]});
   const b=createBattle(s,e);b.testMode=sandbox;
   return b;
 };
 const prev=structuredClone(p);
 const trial=fight('spar');assert.ok(!choosePath(s,trial,'beast','阿霜'));
 battleAction(s,trial,'defend');
 battleAction(s,fight('',true),'defend');
 assert.deepEqual(p,prev);
 const b=fight();
 const result=battleAction(s,b,'defend');
 assert.ok(result.events.some(e=>e.text.includes('寒潮吐息')));
 assert.equal(p.spirit,prev.spirit-6);
 assert.equal(p.xp,2);
});
test('旧档补档、失散停修、傀儡不受影响',()=>{
 const {s}=setup();
 delete s.beasts[0].care;
 upsertBeast(s,{name:'甲卫',kind:'puppet',status:'bonded'});
 ensureStateDefaults(s);
 assert.ok(s.beasts[0].care);
 upsertBeast(s,{name:'阿霜',status:'lost'});
 advanceTime(s,2);
 assert.equal(s.beasts[0].care.xp,0);
 assert.equal(s.beasts[1].care,undefined);
});
