import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,advanceTime,ensureStateDefaults,upsertNpc,meetWanderer} from '../src/renderer/js/game/state.js';
import {initEnsemble} from '../src/renderer/js/game/ensemble.js';
import {autonomousDay,publicLives} from '../src/renderer/js/game/autonomy.js';
import {remember,connect} from '../src/renderer/js/game/npc-destiny.js';
import {npcEnemyFor} from '../src/renderer/js/game/npcs.js';
import {leader,ensureEcology} from '../src/renderer/js/game/ecology.js';
import {worldNewsPrompt} from '../src/renderer/js/game/world-news.js';
import {episodePrompt} from '../src/renderer/js/game/npc-episode.js';
function start(){
 const s=createGameState({name:'观澜',rootId:'dual',backgroundId:'rogue',startSceneId:'caixia_wilds'});
 s.id='course-tests';return s;
}
function pair(s){
 for(const [name,realm,age] of [['沈衡','筑基中期',62],['白溪','炼气三层',20]])
  upsertNpc(s,{name,realm,age,identity:'散修',location:'青牛镇'});
 return s.npcs;
}
function run(s,i){
 autonomousDay(s,{year:1,month:Math.ceil(i/3),day:10*((i-1)%3+1)},s.npcs,ensureEcology(s),remember,connect);
}
test('不同进度拆分与读档不改变行迹和兽群，经历有上限',()=>{
 const s=start();initEnsemble(s,'测试');
 const t=structuredClone(s);
 advanceTime(s,180);
 for(let i=0;i<180;i++) advanceTime(t,1);
 assert.deepEqual(s.lifeNews,t.lifeNews);
 assert.deepEqual(s.ecology,t.ecology);
 assert.ok(s.lifeNews.length<=30 && s.lifeNews.length>0);
 assert.ok(s.ensemble.strangers.every(n=>n.course.records.length<=24));
 const n=s.ensemble.strangers.find(n=>n.course.records.length);
 s.map.currentId=s.map.nodes.find(x=>x.name===n.location).id;
 const r=JSON.parse(JSON.stringify(s));ensureStateDefaults(r);
 assert.ok(meetWanderer(r,n.name).ok);
 const m=r.npcs.find(x=>x.name===n.name);
 assert.deepEqual(m.course,n.course);
 assert.deepEqual(m.foundation,n.foundation);
 assert.match(episodePrompt(r,m),/已结算经历/);
 assert.ok(worldNewsPrompt(s).includes(publicLives(s)));
});
test('师徒双方留档、不可拜自己为徒，跨地不结交',()=>{
 const s=start();const [a,b]=pair(s);
 connect(a,b,1,s.time,'交换心得');
 b.location='七玄门';run(s,1);
 assert.ok(!b.course.master);
 b.location=a.location;
 for(let i=2;i<24&&!b.course.master;i++)run(s,i);
 assert.equal(b.course.master,a.name);
 assert.deepEqual(a.course.students,[b.name]);
 assert.ok(!a.course.master);
});
test('交易和炼丹只动人物行囊，不动玩家资源',()=>{
 const s=start(),[a,b]=pair(s);a.identity='丹师';
 const before=structuredClone(s.player);
 run(s,1);
 assert.equal(a.course.pills,1);
 const inventory=structuredClone(s.inventory);
 let traded=false;
 for(let i=2;i<=35&&!traded;i++){
   a.course.herbs=1;b.course.herbs=0;a.course.pills=0;
   const sum=a.foundation.stones+b.foundation.stones;
   run(s,i);
   traded=a.course.records.at(-1)?.kind==='交易';
   if(traded)assert.equal(a.foundation.stones+b.foundation.stones,sum);
 }
 assert.ok(traded);
 assert.deepEqual(s.player,before);assert.deepEqual(s.inventory,inventory);
});
test('收服移走真实个体，不取首领，参战有灵兽招式',()=>{
 const s=start(),[a,b]=pair(s);a.identity='驭兽师';a.location='彩霞山外围';
 const pack=ensureEcology(s).find(p=>p.at===s.map.currentId);
 const first=leader(pack),ids=pack.members.map(m=>m.id);
 for(let i=1;i<20&&!a.course?.pet;i++)run(s,i);
 const pet=a.course.pet;
 assert.ok(ids.includes(pet.id)&&pet.id!==first.id);
 assert.ok(!pack.members.some(m=>m.id===pet.id));
 assert.ok(npcEnemyFor(s,a.name).skills.some(x=>x.name.includes(pet.attack)));
 assert.equal(s.beasts.length,0);
});
test('结盟后共同寻宝，反目后争斗解盟，冷却内不重复',()=>{
 const s=start(),[a,b]=pair(s);
 b.realm=a.realm;
 a.location=b.location='彩霞山外围';
 connect(a,b,4,s.time,'同行');
 let i=1;
 for(;i<=18 && !a.course?.allies.length;i++)run(s,i);
 assert.deepEqual(a.course.allies,[b.name]);
 assert.deepEqual(b.course.allies,[a.name]);
 for(;i<=36&&!s.lifeNews.some(r=>r.kind==='寻宝'&&r.people.length===2);i++)run(s,i);
 assert.ok(s.lifeNews.some(r=>r.kind==='寻宝'&&r.people.length===2));
 connect(a,b,-10,s.time,'反目');
 for(;i<=36&&!a.course.clash;i++)run(s,i);
 assert.equal(a.course.wins+b.course.wins,1);
 assert.equal(a.course.losses+b.course.losses,1);
 assert.equal(a.course.allies.length+b.course.allies.length,0);
 run(s,i);
 assert.equal(a.course.wins+b.course.wins,1);
});
