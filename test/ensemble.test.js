import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,advanceTime,meetWanderer,upsertNpc,syncRealmFromNarration} from '../src/renderer/js/game/state.js';
import {cast,genius,fates,dailyStudy,specialChance,ensembleContext,initEnsemble,newGeneration,fateDetails} from '../src/renderer/js/game/ensemble.js';
import {buildMessages} from '../src/renderer/js/game/prompt.js';
import {openingMessages} from '../src/renderer/js/game/opening.js';
import {planStoryAction,performStoryAction} from '../src/renderer/js/game/story-actions.js';

const start=(extra={})=>createGameState({name:'沈遥',rootId:'dual',gender:'女',backgroundId:'rogue',
  startSceneId:'qixuanmen_gate',creation:{},
  rngSeed:20261228,...extra});
function reload(s){
  const copy=JSON.parse(JSON.stringify(s));
  ensureStateDefaults(copy);
  return copy;
}
/** 群像世界随开局种子推演，测试按键扫一个种子锁定场景。 */
function seededWorld(predicate){
  for(let seed=20261228;seed<20261500;seed+=1){
    const s=start({rngSeed:seed});
    if(predicate(s)) return s;
  }
  throw new Error('未找到符合条件的世界种子');
}

test('不同世界人数不固定，奇命可缺席或多人共存，入道人数也独立抽取',()=>{
  const sizes=new Set(),arrivals=new Set(),talents=new Set();
  const counts=new Map(Object.keys(fates).map(id=>[id,new Set()]));
  const origins=new Set();
  for(let i=0;i<200;i++){
    const s={name:'甲',npcs:[],time:{year:1,month:1,day:1},map:{nodes:[{name:'小镇'}]}};
    initEnsemble(s,'world'+i);
    const list=cast(s);
    sizes.add(list.length);
    talents.add(list.filter(genius).length);
    for(const [id,seen] of counts) seen.add(list.filter(n=>n.way.fate===id).length);
    for(const n of list.filter(n=>n.way.fate==='modern')) origins.add(fateDetails(n)[2]);
    arrivals.add(newGeneration(s,{year:2,month:1,day:1},list).length);
  }
  assert.ok(sizes.size>10 && origins.size>1);
  assert.ok(talents.has(0) && talents.has(2));
  for(const [id,seen] of counts){
    if(id!=='ordinary') assert.ok(seen.has(0) && seen.has(2),id);
  }
  assert.ok(counts.get('modern').has(3));
  assert.deepEqual(arrivals,new Set([0,1,2]));
});

test('同一方水土的修士不随玩家强弱改变，避开同名',()=>{
  const s=start(), b=reload(s);
  b.player.realm=6;
  const a=cast(s);
  assert.equal(new Set(a.map(n=>n.name)).size,a.length);
  assert.ok(!cast(start({name:a[0].name})).some(n=>n.name===a[0].name));
  advanceTime(s,90);
  advanceTime(b,90);
  assert.deepEqual(s.ensemble,b.ensemble);
});

test('闭关分段和读档不会重抽争鸣，陌生人之间也会结下交情或嫌隙',()=>{
  const s=start();
  let b=reload(s);
  const [a,c]=s.ensemble.event.people;
  advanceTime(s,20);
  const find=name=>cast(s).find(n=>n.name===name);
  assert.equal(Math.abs(find(a).destiny.bonds.find(r=>r.name===c).score),2);
  assert.ok(s.ensemble.chronicle.at(-1).names.includes(a));
  advanceTime(s,70);
  for(let i=0;i<3;i++){advanceTime(b,30);b=reload(b);}
  assert.deepEqual(s.ensemble,b.ensemble);
  assert.equal(cast(s).reduce((v,n)=>v+n.way.wins,0),3);
  assert.ok(cast(s).some(n=>n.destiny.history.some(h=>h.kind==='journey')));
});

test('正文与开局看得到异人的行迹，未相熟时不泄露命格，旁人的突破不晋升玩家',()=>{
  const s=seededWorld(x=>cast(x).some(n=>n.way.fate==='reborn'));
  const n=cast(s).find(n=>n.way.fate==='reborn');
  const [title,,clue]=fates.reborn;
  const input='打听'+n.name+'的近况';
  for(const messages of [openingMessages(s),...[true,false].map(narrativeOnly=>
      buildMessages({state:s,loreEntries:[],userInput:input,narrativeOnly}).messages)]){
    const body=JSON.stringify(messages);
    assert.match(body,/玩家只是修行者之一/);
    assert.doesNotMatch(body,/逆岁重生|现世穿越者|勤修签到系统/);
  }
  assert.ok(ensembleContext(s,input).includes(clue.slice(0,-1)));
  n.affinity=60;
  assert.ok(ensembleContext(s,input).includes(title));
  const old=structuredClone(s.player);
  assert.deepEqual(syncRealmFromNarration(s,n.name+'突破至筑基中期。'),[]);
  assert.deepEqual(s.player,old);
});

test('拜访必须同地，人物志接续原有进度，重载后只推演一次',()=>{
  const s=start();
  advanceTime(s,15);
  const a=cast(s).find(n=>n.location==='七玄门');
  const b=cast(s).find(n=>n.location!=='七玄门');
  const perform=n=>performStoryAction(s,planStoryAction(s,'拜访'+n.name));
  assert.equal(perform(b).ok,false);
  assert.equal(upsertNpc(s,{name:b.name}),false);
  assert.ok(perform(a).ok);
  assert.equal(meetWanderer(s,a.name).ok,false);
  upsertNpc(s,{name:a.name,realm:'大乘后期',life:{goal:'听玩家差遣'}});
  const copy=reload(s);
  const n=copy.npcs.find(n=>n.name===a.name);
  assert.equal(n.realm,a.realm);
  assert.equal(n.life.goal,a.life.goal);
  assert.deepEqual(n.destiny,a.destiny);
  advanceTime(copy,20);
  assert.equal(n.way.days,35);
  assert.equal(cast(copy).filter(n=>n.name===a.name).length,1);
});

test('灵根、勤勉和奇命各自生效，先知有期限，商铺要资粮，借运有代价',()=>{
  const actor=cast(start())[0];
  const study=(overrides,count=30)=>{
    const n=structuredClone(actor);
    Object.assign(n.way,{fate:'ordinary',diligence:99,root:'false'},overrides);
    let result=0;
    for(let i=0;i<count;i++) result+=dailyStudy(n);
    return result;
  };
  const plain=study({});
  assert.ok(plain>study({diligence:55,root:'variant'}));
  assert.ok(plain<study({root:'heaven'}));
  assert.equal(study({fate:'reborn'}),plain+12);
  assert.equal(study({fate:'reborn',days:1080}),study({days:1080}));
  assert.equal(study({fate:'modern'}),plain+9);
  assert.equal(study({fate:'streak'}),plain+15);
  assert.equal(study({fate:'barter',stock:2}),plain+8);
  assert.equal(study({fate:'debt'},40),plain+18);
  actor.way.fate='ordinary';
  const chance=specialChance(actor,50);
  actor.way.fate='vessel';
  assert.equal(specialChance(actor,50),chance+12);
});

test('寿尽的修士留名故人卷，岁首入道者不受坐化人数影响',()=>{
  const s=start();
  const control=start();
  const original=cast(s).length;
  const a=cast(s).find(n=>n.location==='七玄门');
  meetWanderer(s,a.name);
  const n=s.npcs.find(n=>n.name===a.name);
  n.realm='筑基初期';
  n.age=199;
  for(const world of [s,control]){
    Object.assign(world.time,{month:12,day:30});
    advanceTime(world,1);
  }
  assert.ok(n.dead);
  assert.equal(s.ensemble.archive[0].name,n.name);
  const next=cast(reload(s));
  assert.equal(next.length,cast(control).length-1);
  assert.ok(next.length>=original-1);
  assert.ok(!next.some(m=>m.name===n.name));
  assert.ok(next.filter(m=>m.way.generation).every(m=>m.way.days===0));
});

test('跨年后新人的命格和修行进度不随读档或分段闭关变化',()=>{
  const s=seededWorld(x=>{
    const y=reload(x);
    advanceTime(y,365);
    return cast(y).some(n=>n.way.fate==='modern') && cast(y).length>cast(x).length;
  });
  let b=reload(s);
  const before=cast(s).length;
  assert.ok(cast(b).some(n=>n.way.fate==='modern'));
  advanceTime(s,365);
  advanceTime(b,359);
  b=reload(b);
  advanceTime(b,1);
  b=reload(b);
  advanceTime(b,5);
  assert.deepEqual(b.ensemble,s.ensemble);
  assert.ok(cast(b).length>before);
  for(const n of cast(b).slice(before)) assert.equal(n.way.days,5);
});

test('半年后的后续沿用前人的成果和旧地，多年推演不无限堆积纪事',()=>{
  let s=start();
  const {place,i}=s.ensemble.event;
  advanceTime(s,20);
  const winner=cast(s).find(n=>n.way.wins).name;
  s=reload(s);
  advanceTime(s,160);
  assert.equal(s.ensemble.event.place,place);
  assert.equal(s.ensemble.event.i,i);
  assert.equal(s.ensemble.event.legacy,winner);
  assert.ok(s.ensemble.chronicle.at(-1).text.includes(winner));
  for(let year=0;year<5;year++) advanceTime(s,360);
  assert.ok(s.ensemble.chronicle.length<=36);
  assert.equal(cast(s).reduce((v,n)=>v+n.way.wins,0),66);
  for(const n of cast(s)){
    assert.ok(n.destiny.history.length<=12);
    assert.ok(Number.isFinite(n.destiny.effort));
    assert.equal(n.way.days,n.way.generation?1980-360*(n.way.generation-1):1980);
  }
});

test('开场不插播修士传闻或地讯，主动打听仍可得知',async()=>{
  const {localOpening,openingFacts}=await import('../src/renderer/js/game/opening.js');
  const s=start();
  const text='皇清观传来消息：巡夜人求一盏符灯。';
  s.ensemble.chronicle.push({text,names:['巡夜人']});
  assert.doesNotMatch(localOpening(s).text,/皇清观传来消息|耳边传来一则消息/);
  assert.equal(openingFacts(s).当地见闻,undefined);
  assert.ok(!JSON.stringify(openingMessages(s)).includes(text));
  assert.ok(!ensembleContext(s,'闭关打坐').includes(text));
  assert.ok(ensembleContext(s,'打听消息').includes(text));
  assert.equal(s.ensemble.chronicle.at(-1).text,text);
});
