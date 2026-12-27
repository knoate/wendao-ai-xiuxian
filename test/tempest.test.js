import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults, addItem, countItem, advanceTime, advanceHours } from '../src/renderer/js/game/state.js';
import { forecast, intervene, tempestContext } from '../src/renderer/js/game/tempest.js';
import { startClosedCultivation } from '../src/renderer/js/game/cave-actions.js';

function setup() {
  const s=createGameState({name:'观澜',rootId:'dual',backgroundId:'sect'});
  s.player.stones=50;
  s.id='tempest';
  delete s.tempest;
  return ensureStateDefaults(s);
}
const reload=s=>ensureStateDefaults(JSON.parse(JSON.stringify(s)));
const act=(s,id)=>intervene(s,s.tempest.round,id);

test('旧档从读档当天起局，手动校时不结算，跨日按风声、争夺、余波推进',()=>{
  const s=setup();
  delete s.tempest;
  s.time={year:15,month:12,day:29,hour:23};
  ensureStateDefaults(s);
  assert.equal(forecast(s).phase,'风声');
  assert.equal(s.tempest.history.length,0);
  s.time.year=99;
  advanceHours(s,1);
  assert.equal(forecast(s).age,1);
  advanceTime(s,4);
  assert.equal(forecast(s).phase,'争夺');
  advanceTime(s,15);
  assert.equal(forecast(s).phase,'余波');
  assert.match(tempestContext(s),/取得水府渡口/);
  assert.equal(s.player.stones,50);
  advanceTime(s,10);
  assert.equal(s.tempest.round,1);
  assert.equal(intervene(s,0,'aid').ok,false);
});

test('探报读档保持，援军按期抵达；选边和物资不能重复扣除',()=>{
  const s=setup();
  const base=forecast(s).scores;
  assert.ok(act(s,'scout').ok);
  assert.equal(act(s,'scout').ok,false);
  const t=reload(s);
  const report=forecast(t).intel;
  assert.equal(report,forecast(s).intel);
  advanceTime(t,10);
  const actual=forecast(t).scores;
  const predicted=report.split('、').map(str=>Number(str.split(' ').at(-1)));
  assert.deepEqual(actual.map((x,i)=>x-base[i]),predicted);
  assert.equal(act(t,'scout').ok,false);
  assert.ok(act(t,'0').ok);
  assert.equal(act(t,'1').ok,false);
  assert.equal(t.player.stones,36);
  t.inventory=[];
  assert.equal(act(t,'supply').ok,false);
  addItem(t,'qi_pill',1);
  assert.ok(act(t,'supply').ok);
  assert.equal(countItem(t,'qi_pill'),0);
  assert.equal(act(t,'supply').ok,false);
  assert.equal(forecast(t).scores[0],actual[0]+20);
});

test('胜败结算宗势、对应门派声望和回款；余泽仅一次',()=>{
  for(const side of ['0','1']) {
    const s=setup();
    const r=s.tempest.current;
    r.strength=[85,20];
    const rep=()=>s.factions.find(f=>f.name===r.sides[Number(side)])?.reputation || 0;
    const before=rep();
    act(s,side);
    advanceTime(s,20);
    assert.equal(r.winner,0);
    assert.equal(rep()-before,side==='0'?6:2);
    assert.equal(s.player.stones,side==='0'?68:38);
    assert.deepEqual(s.tempest.ranks.map(x=>x.power),[58,44]);
    const qty=countItem(s,'qi_pill');
    assert.ok(act(s,'claim').ok);
    assert.equal(act(reload(s),'claim').ok,false);
    assert.equal(countItem(s,'qi_pill'),qty+1);
    advanceTime(s,9);
    assert.equal(s.tempest.history.length,1);
  }
});

test('长时间推演和逐日走过同样的四季；无参与不扣资源，旧闻有上限',()=>{
  const s=setup(), t=reload(s);
  advanceTime(s,360);
  for(let i=0;i<360;i++) advanceTime(t,1);
  assert.deepEqual(s.tempest,t.tempest);
  assert.equal(s.tempest.history.length,12);
  assert.equal(new Set(s.tempest.history.map(x=>x.title)).size,4);
  assert.equal(s.player.stones,50);
  advanceTime(s,360);
  advanceTime(s,360);
  assert.equal(s.tempest.history.length,24);
});

test('灵石不足可中立，闭关出关时汇报结果，声望只结算一次',()=>{
  const s=setup();
  s.player.stones=0;
  assert.equal(act(s,'1').ok,false);
  assert.ok(act(s,'aid').ok);
  assert.equal(act(s,'0').ok,false);
  const rep=s.player.reputation;
  s.cave.owned=true;
  s.player.stones=50;
  const result=startClosedCultivation(s,30,{rng:()=>0.8});
  assert.ok(result.messages.some(m=>m.includes('天地风云')));
  assert.equal(s.player.reputation,rep+3);
  assert.equal(s.tempest.round,1);
});
