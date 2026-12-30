import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,applyStateDelta,ensureStateDefaults} from '../src/renderer/js/game/state.js';
import {parseEvolutionDelta} from '../src/renderer/js/game/evolution.js';
import {nearby} from '../src/renderer/js/game/local-scene.js';
import {weatherGatherFactor} from '../src/renderer/js/game/weather.js';

function fixture(){
  const s=createGameState({name:'云山',rootId:'dual',backgroundId:'rogue'});
  s.weather={id:'clear',daysLeft:3};
  const localScene={location:s.location,sky:'下起了小雨',spots:[{dir:'东',name:'石桥',quote:'东边石桥下传来水声'}]};
  const text=JSON.stringify({localScene});
  const {delta}=parseEvolutionDelta('map',text);
  return {s,delta,text};
}
test('地图独占周边见闻，实况影响采集，读档与跨日隔离',()=>{
  const {s,delta,text}=fixture();
  assert.deepEqual(parseEvolutionDelta('character',text).delta,{});
  const count=s.map.nodes.length;
  applyStateDelta(s,delta,{narrative:'山间下起了小雨。东边石桥下传来水声。'});
  assert.equal(s.weather.id,'rain');
  assert.equal(weatherGatherFactor(s),1.15);
  assert.equal(s.map.nodes.length,count);
  const saved=JSON.parse(JSON.stringify(s));
  ensureStateDefaults(saved);
  assert.equal(nearby(saved)[0].name,'石桥');
  saved.time.day++;
  assert.deepEqual(nearby(saved),[]);
});
test('预报、术法、缺失原文和远方传闻均不可写入实况',()=>{
  for(const narrative of ['明天若下起了小雨。听说东边石桥下传来水声。','他施展术法，院中下起了小雨。','天气晴朗。']){
    const {s,delta}=fixture();
    applyStateDelta(s,delta,{narrative});
    assert.equal(s.weather.id,'clear');
    assert.deepEqual(nearby(s),[]);
  }
});
test('异地和错向地标不入志，同天重复天气不延长',()=>{
  const {s,delta}=fixture();
  const narrative='下起了小雨。东边石桥下传来水声。';
  s.weather={id:'rain',daysLeft:3};
  delta.localScene.spots[0].dir='西';
  applyStateDelta(s,delta,{narrative});
  assert.deepEqual(nearby(s),[]);
  assert.equal(s.weather.daysLeft,3);
  delta.localScene.location='北海';
  delta.localScene.spots[0].dir='东';
  applyStateDelta(s,delta,{narrative});
  assert.deepEqual(nearby(s),[]);
});
