import test from 'node:test';
import assert from 'node:assert/strict';
import { advanceLives, connect, lifePlan, remember } from '../src/renderer/js/game/npc-destiny.js';
import { npcContext } from '../src/renderer/js/game/memory.js';
import { createGameState, advanceTime, advanceHours, ensureStateDefaults, addItem } from '../src/renderer/js/game/state.js';
import { mediate, canInteract, giftToNpc, talkToNpc, offendNpc } from '../src/renderer/js/game/npc-actions.js';

function setup() {
  const s = createGameState({name:'清风',gender:'男',rootId:'dual',backgroundId:'rogue'});
  s.id='destiny-test';
  s.npcs=['青岚','松石'].map(name=>({name,realm:'炼气一层',age:20,location:s.location,affinity:20}));
  return s;
}

test('闭关、跨日与逐日推进结果相同，已故、凡人、境界不详不自动突破',()=>{
  const a=setup();
  a.npcs.push({name:'樵夫',realm:'凡人'},{name:'旧友',age:32,dead:true},{name:'行客',realm:'不详'});
  const b=structuredClone(a);
  advanceTime(a,360);
  for(let i=0;i<360;i++) advanceHours(b,24);
  assert.deepEqual(a.npcs,b.npcs);
  assert.equal(a.npcs[0].age,21);
  assert.notEqual(a.npcs[0].realm,'炼气一层');
  assert.equal(a.npcs[2].realm,'凡人');
  assert.deepEqual(a.npcs[3],{name:'旧友',age:32,dead:true});
  assert.equal(a.npcs[4].realm,'不详');
  assert.ok(a.npcs[0].destiny.history.length<=12);
});

test('旧存档不倒推，修行进度和私人往来跨存读延续',()=>{
  const s=setup();
  s.time.year=50;
  s.npcs[1].location='远山';
  ensureStateDefaults(s);
  assert.equal(s.npcs[0].age,20);
  advanceTime(s,89);
  const loaded=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
  assert.match(lifePlan(loaded.npcs[0],loaded.time),/98%/);
  assert.ok(advanceTime(loaded,1).some(t=>t.includes('突破至炼气期二层')));
  assert.deepEqual(loaded.npcs[0].destiny.bonds,[]);
  assert.equal(loaded.npcs[0].destiny.effort,0);
});

test('礼物与结怨分别影响下一次交谈，重复闲谈不会刷回礼',()=>{
  const s=setup(), n=s.npcs[0];
  addItem(s,'heal_pill',1);
  assert.ok(giftToNpc(s,n,'heal_pill').ok);
  assert.match(talkToNpc(s,n).message,/道了谢/);
  s.turn++;
  assert.doesNotMatch(talkToNpc(s,n).message,/道了谢/);
  assert.ok(offendNpc(s,n).ok);
  const before=n.affinity;
  s.turn++;
  assert.match(talkToNpc(s,n).message,/争执/);
  assert.equal(n.affinity,before);
  assert.match(npcContext(s,n.name),/结仇/);
  for(let i=0;i<20;i++) remember(n,s.time,'交谈','talk',true);
  assert.equal(n.destiny.memories.length,8);
  assert.ok(n.destiny.memories.some(e=>e.kind==='gift'));
});

test('同地关系双向记录，调解需双方在场并消耗两人交谈机会',()=>{
  const s=setup(), [a,b]=s.npcs;
  advanceTime(s,30);
  assert.equal(a.destiny.bonds[0].name,b.name);
  assert.equal(a.destiny.bonds[0].score,b.destiny.bonds[0].score);
  connect(a,b,-4,s.time,'起了争执');
  const score=a.destiny.bonds[0].score;
  b.location='外地';
  assert.equal(mediate(s,a,b).ok,false);
  b.location=s.location;
  assert.ok(mediate(s,a,b).ok);
  assert.equal(b.destiny.bonds[0].score,score+1);
  assert.equal(a.destiny.bonds[0].score,score+1);
  assert.equal(canInteract(s,b,'talk'),false);
  assert.equal(mediate(s,b,a).ok,false);
});

test('挚友同地修行有加成，大境界失败保留一半积累',()=>{
  const s=setup(), [a,b]=s.npcs;
  connect(a,b,3,s.time,'共修');
  advanceLives(s,5);
  assert.equal(a.destiny.effort,6);
  a.realm='炼气十三层';
  a.destiny.realm=a.realm;
  a.destiny.effort=629;
  const outcomes=new Set();
  for(let i=0;i<100;i++){
    const sample=structuredClone(s);
    sample.id=String(i);
    advanceLives(sample,1);
    const n=sample.npcs[0];
    outcomes.add(n.realm);
    assert.equal(n.destiny.effort,n.realm===a.realm?315:0);
  }
  assert.deepEqual(outcomes,new Set(['炼气十三层','筑基初期']));
});

test('模糊境界不会被当成第一层，手动改变境界后旧进度不沿用',()=>{
  const s=setup(), [a,b]=s.npcs;
  b.realm='筑基巅峰';
  advanceTime(s,89);
  a.realm='筑基中期';
  advanceTime(s,1);
  assert.equal(a.destiny.effort,1);
  assert.equal(a.realm,'筑基中期');
  assert.equal(b.realm,'筑基巅峰');
  assert.equal(b.destiny.effort,0);
});

test('沈衡无地点与异常积累均不会每日突破，正常积累到第810日才进阶',()=>{
  for(const location of [undefined,null,'','  ']){
    const s=setup();
    const n={name:'沈衡',realm:'结丹初期',location};
    s.npcs=[n];
    advanceLives(s,5);
    assert.equal(n.realm,'结丹初期');
    assert.equal(n.destiny.effort,5);
    assert.equal(n.destiny.history.length,0);
    for(const invalid of [NaN,Infinity,undefined,-5,99999]){
      n.destiny.effort=invalid;
      advanceLives(s,1);
      assert.equal(n.destiny.effort,1);
    }
    advanceLives(s,808);
    assert.equal(n.realm,'结丹初期');
    advanceLives(s,1);
    assert.equal(n.realm,'结丹中期');
  }
});

test('旧档连续五日异常冲境仅提供建议，确认后保留其他纪事与记忆',async()=>{
  const {rapidRise,correctRise}=await import('../src/renderer/js/game/npc-destiny.js');
  const s=setup();
  const n={name:'沈衡',realm:'元婴中期'};
  s.npcs=[n];
  remember(n,s.time,'授业','news');
  remember(n,s.time,'往来','talk',true);
  n.destiny.realm=n.realm;
  ['结丹中期','结丹后期','结丹大圆满','元婴初期','元婴中期'].forEach((v,i)=>
    remember(n,{...s.time,day:4+i},'沈衡突破至'+v+'。','realm'));
  const loaded=ensureStateDefaults(JSON.parse(JSON.stringify(s))).npcs[0];
  const plan=rapidRise(loaded);
  assert.equal(loaded.realm,'元婴中期');
  assert.equal(plan.from,'结丹初期');
  assert.equal(plan.steps,5);
  assert.ok(correctRise(loaded,plan).ok);
  assert.equal(loaded.realm,'结丹初期');
  assert.equal(loaded.destiny.history[0].text,'授业');
  assert.equal(loaded.destiny.memories[0].text,'往来');
  assert.equal(rapidRise(loaded),null);
  assert.ok(!correctRise(loaded,plan).ok);
  n.realm='元婴后期';
  assert.equal(rapidRise(n),null);
  const good=setup();
  advanceLives(good,360);
  assert.equal(rapidRise(good.npcs[0]),null);
});

test('亲属依生计行事，旬末纪事与人物志一致',()=>{
  const s=setup();
  s.time.day=10;
  const m={name:'柳含烟',identity:'萧逸母亲',note:'性格温和慈爱，常年在家中整理草药',realm:'凡人',life:{goal:'盼孩子平安顺遂'}};
  const f={name:'萧长风',identity:'萧一家主/操持家业者',realm:'凡人'};
  s.npcs=[m,f];
  const task=lifePlan(m,s.time);
  assert.match(task,/药/);
  assert.match(lifePlan(f,s.time),/族/);
  advanceLives(s,1);
  assert.equal(m.destiny.history.at(-1).text,task);
  assert.notEqual(lifePlan(m,{...s.time,day:11}),task);
  m.status='重伤';
  assert.match(lifePlan(m,s.time),/静养/);
  delete m.status;
  m.note='已不再操心家事';
  m.tradeSkill='辨识药材';
  assert.equal(lifePlan(m,s.time),task);
});
