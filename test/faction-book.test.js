import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,applyStateDelta,ensureStateDefaults,upsertNpc,advanceTime,touch} from '../src/renderer/js/game/state.js';
import {factionConflict,factionContext,factionEvidence,syncFactions,registerFactions} from '../src/renderer/js/game/faction-book.js';
import {buildEvolutionMessages,parseEvolutionDelta} from '../src/renderer/js/game/evolution.js';
import {buildMessages} from '../src/renderer/js/game/prompt.js';
import {parseStateDelta} from '../src/renderer/js/game/protocol.js';
import {captureTurn,restoreTurn} from '../src/renderer/js/game/snapshots.js';

const start=()=>createGameState({name:'方越',gender:'男',rootId:'dual',backgroundId:'rogue',startSceneId:'qixuanmen_gate',
  creation:{mode:'free'},worldSettings:{societySeed:'world13'}});
const saved=s=>ensureStateDefaults(JSON.parse(JSON.stringify(s)));
const faction='青云宗';
const row=(s,name=faction)=>s.factionBook.find(r=>r.name===name);
const profile={name:faction,type:'sect',seat:'七玄门',counts:{炼气:85,筑基:12,金丹:3,元婴:1},branches:['执法堂巡山','丹殿炼药']};
const npc=(name,realm='元婴初期')=>({name,realm,faction});
function found(s,npcs=[],narrative='你从青云宗弟子口中得知了门中近况。'){
  const {delta,errors}=parseEvolutionDelta('character',JSON.stringify({factionProfiles:[profile],npcs}));
  assert.deepEqual(errors,[]);
  return applyStateDelta(s,delta,{narrative});
}

test('已探明山门与剧情专名入志，隐藏据点不泄漏，街谈不改写人数',()=>{
  const s=start();
  assert.ok(row(s,'七玄门'));
  s.map.nodes.push({id:'hidden',name:'潜龙宗',type:'sect',discovered:false,danger:5});
  syncFactions(s);
  assert.equal(row(s,'潜龙宗'),undefined);
  applyStateDelta(s,{},{narrative:'你加入了天剑宗，听闻天机阁和万宝商会的消息。传闻天剑宗有五名元婴。'});
  assert.ok(row(s,'天剑宗')&&row(s,'天机阁'));
  assert.equal(row(s,'万宝商会').type,'guild');
  assert.equal(row(s,'天剑宗').counts.元婴,undefined);
  assert.ok(!factionContext(s,'',true).includes('潜龙宗'));
  s.map.nodes.at(-1).discovered=true;
  syncFactions(s);
  assert.ok(row(s,'潜龙宗').counts.元婴);
});

test('编制仅由角色演化或普通状态块写入，绑定真实驻地，过滤无效数量与凭空势力',()=>{
  const s=start();
  const raw=JSON.stringify({factionProfiles:[{...profile,counts:{元婴:1,化神:-1,金丹:3,筑基:1.5,上仙:8}},
    {name:'幽冥殿',counts:{化神:300}}]});
  for(const k of ['map','items']) assert.equal(parseEvolutionDelta(k,raw).delta.factionProfiles,undefined);
  const {delta}=parseStateDelta(raw);
  assert.deepEqual(delta.factionProfiles[0].counts,{元婴:1,结丹:3});
  applyStateDelta(s,delta,{narrative:'青云宗传来了一封信。'});
  const r=row(s);
  assert.equal(r.source,'ai');
  assert.equal(factionEvidence(s,r).seat,'七玄门');
  assert.ok(r.branches.includes('执法堂巡山'));
  assert.ok(!row(s,'幽冥殿'));
  const prompt=buildEvolutionMessages('character',{state:s,input:'听信',narrative:'青云宗送信。'}).map(m=>m.content).join('');
  for(const t of ['factionProfiles','地图依据','七玄门','青云宗','元婴1人']) assert.ok(prompt.includes(t),t);
});

test('仅有一名元婴，同一人可复现，越额拒绝，重复推演和读档不能刷人数',()=>{
  const s=start();
  const result=found(s,[npc('沈河'),npc('赵衡')]);
  assert.ok(result.events.some(e=>e.includes('未增加')));
  assert.ok(s.npcs.some(n=>n.name==='沈河'));
  assert.ok(!s.npcs.some(n=>n.name==='赵衡'));
  assert.ok(upsertNpc(s,{...npc('沈河'),note:'闭关'}));
  assert.equal(upsertNpc(s,npc('赵衡')),false);
  const t=saved(s);
  applyStateDelta(t,{factionProfiles:[{...profile,counts:{元婴:9}}],npcs:[npc('赵衡')]},{narrative:'青云宗传来消息。'});
  assert.equal(row(t).counts.元婴,1);
  assert.equal(row(t).members.filter(m=>m.rank==='元婴').length,1);
  for(const narrativeOnly of [true,false]){
    const text=buildMessages({state:t,loreEntries:[],userInput:'去青云宗',narrativeOnly}).messages.map(m=>m.content).join('');
    assert.match(text,/青云宗.*元婴1人.*沈河.*尚未具名0人/);
  }
});

test('正文明确人数优先，草稿检查覆盖人数、别的长老与同段多次命名，不误伤来客',()=>{
  const s=start();
  registerFactions(s,'青云宗中仅有一位元婴修士，十名结丹修士。');
  assert.equal(row(s).counts.结丹,10);
  assert.equal(row(s).counts.元婴,1);
  const before=JSON.stringify(s);
  for(const line of ['青云宗走出两位元婴长老。','青云宗另一个元婴老祖。','青云宗元婴长老沈河，青云宗元婴长老赵衡。']){
    assert.ok(factionConflict(s,line),line);
  }
  assert.equal(factionConflict(s,'两名元婴散修前来拜访青云宗。'),'');
  assert.ok(factionConflict(s,'抵达青云宗。宗内有三位元婴老祖。'));
  assert.equal(factionConflict(s,'青云宗和天魔宗交战。两派共有三位元婴。'),'');
  assert.equal(JSON.stringify(s),before);
  found(s,[npc('沈河')]);
  assert.equal(row(s).counts.结丹,10);
  assert.ok(factionConflict(s,'青云宗元婴长老赵衡走来。'));
  assert.equal(factionConflict(s,'青云宗元婴长老沈河走来。'),'');
});

test('真实日历晋升使结丹减一、元婴增一，随后离世扣除，不会自动补位',()=>{
  const s=start();
  s.ensemble.seed='123';
  found(s,[npc('沈河','结丹大圆满'),npc('陈霄')]);
  const n=s.npcs.find(n=>n.name==='沈河');
  applyStateDelta(s,{npcs:[npc('沈河')]},{narrative:'沈河正在打坐。'});
  assert.equal(n.realm,'结丹大圆满');
  n.destiny={...n.destiny,realm:n.realm,effort:3239};
  advanceTime(s,1);
  assert.equal(n.realm,'元婴初期');
  assert.equal(row(s).counts.元婴,2);
  assert.equal(row(s).counts.结丹,2);
  assert.equal(factionConflict(s,'青云宗共有两位元婴修士。'),'');
  assert.match(row(s).events[0].text,/沈河.*结丹.*元婴/);
  n.dead=true;
  touch(s);
  const t=saved(s);
  assert.equal(row(t).counts.元婴,1);
  assert.equal(upsertNpc(t,npc('补位者')),false);
});

test('势力争夺与地图残破留下记录，保留具名成员与高阶人数',()=>{
  const s=start();
  const sides=s.tempest.current.sides;
  const totals=sides.map(name=>row(s,name).counts.炼气);
  const members=sides.map(name=>row(s,name).members.length);
  advanceTime(s,20);
  sides.forEach((name,i)=>{
    const r=row(s,name);
    assert.equal(r.members.length,members[i]);
    assert.ok(r.events.length);
    assert.equal(r.counts.炼气,i===s.tempest.current.winner?totals[i]+1:Math.max(totals[i]-1,r.members.filter(n=>n.rank==='炼气').length));
  });
  found(s);
  s.map.nodes.find(n=>n.name==='七玄门').status='ruined';
  syncFactions(s);
  assert.match(row(s).events[0].text,/残破/);
  assert.equal(row(s).counts.元婴,1);
});

test('旧存档可从最近正文补录，回退不残留未来势力',()=>{
  const s=start();
  delete s.factionBook;
  s.history.push({role:'assistant',content:'青云宗仅有一位元婴修士。'});
  const t=saved(s);
  assert.equal(row(t).counts.元婴,1);
  const backup=captureTurn(t,{userText:'探访新山门'});
  t.turn++;
  registerFactions(t,'你来到云梦宗。');
  assert.ok(row(t,'云梦宗'));
  assert.equal(row(restoreTurn(t,backup),'云梦宗'),undefined);
});
