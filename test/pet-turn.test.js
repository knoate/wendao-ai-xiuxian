import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,upsertBeast,upsertNpc,ensureStateDefaults} from '../src/renderer/js/game/state.js';
import {tendPet,petStats,petText} from '../src/renderer/js/game/spirit-care.js';
import {evolvePets,petMessages,canRetryPet} from '../src/renderer/js/game/pet-turn.js';

function setup(){
  const s=createGameState({name:'观澜',rootId:'dual',backgroundId:'rogue'});
  const b=upsertBeast(s,{name:'阿霜',species:'寒潭蛟',rank:'元婴初期',status:'bonded'}).beast;
  const tracker={start(){},finish(){},fail(k,v){assert.fail(v)}};
  const opts={since:{...s.time},tracker,story:'观澜心想要离开此地。阿霜拱了拱衣袖。'};
  return {s,b,opts};
}
const response=(b,extra={})=>({ok:true,text:JSON.stringify({name:b.name,form:b.care.form,text:b.name+'在溪边看着水中晃动的树影。',next:'等水面平静',...extra})});
test('灵兽逐只演化，排除野兽与傀儡，原形不读取私念，不改本地属性',async()=>{
  const {s,b,opts}=setup();
  upsertBeast(s,{name:'灵鹤',kind:'spirit',status:'bonded'});
  upsertBeast(s,{name:'铁甲',kind:'puppet',status:'bonded'});
  upsertBeast(s,{name:'野狼',kind:'spirit',status:'wild'});
  const seen=[];
  opts.request=async messages=>{
    const c=JSON.parse(messages[1].content);
    seen.push(c.本名);
    assert.equal(c.经过小时,0);
    assert.equal(c.所见,'阿霜拱了拱衣袖');
    const pet=s.beasts.find(x=>x.name===c.本名);
    return response(pet,{bond:999,human:true,hp:0,appearance:'错误'});
  };
  const hp=b.care.hp;
  await evolvePets(s,opts);
  await evolvePets(s,opts);
  assert.deepEqual(seen,['阿霜','灵鹤']);
  assert.equal(b.care.hp,hp);
  assert.equal(b.care.form,'beast');
  assert.equal(b.care.appearance,'');
  assert.equal(b.care.journal.length,1);
  assert.equal(tendPet(s,b,'form').ok,false);
});
test('旧档化形后共用一份契约，切换原形保留人形外貌、战力与记忆',async()=>{
  const {s,b,opts}=setup();
  Object.assign(b.care,{passed:true,human:true});
  delete b.care.form;
  const state=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
  const pet=state.beasts.find(x=>x.id===b.id);
  assert.equal(pet.care.form,'human');
  await evolvePets(state,{...opts,request:async()=>response(pet,{appearance:'银瞳，鬓边有霜纹'})});
  const before=petStats(pet);
  assert.ok(tendPet(state,pet,'form').ok);
  assert.equal(pet.care.form,'beast');
  assert.deepEqual(petStats(pet),before);
  assert.equal(upsertNpc(state,{name:pet.name}),false);
  const load=ensureStateDefaults(JSON.parse(JSON.stringify(state)));
  const same=load.beasts.find(x=>x.id===b.id);
  assert.equal(same.care.form,'beast');
  assert.match(petText(same),/水中晃动/);
  assert.ok(tendPet(load,same,'form').ok);
  assert.match(petText(same),/银瞳/);
  assert.equal(JSON.parse(petMessages(load,same,s.time)[1].content).近事.length,1);
});
test('拒绝错误形态，单独重试一次，过期结果不覆盖记录',async()=>{
  const {s,b,opts}=setup();
  let retry,again;
  opts.onRetry=t=>retry=t;
  opts.tracker.fail=(k,v,fn)=>again=fn;
  opts.request=async()=>response(b,{form:'human'});
  await evolvePets(s,opts);
  again();
  assert.ok(canRetryPet(s,retry));
  assert.equal(b.care.journal.length,0);
  await evolvePets(s,{...opts,retry,request:async()=>response(b)});
  assert.equal(b.care.journal.length,1);
  assert.ok(!canRetryPet(s,retry));
  s.turn++;
  await evolvePets(s,{...opts,request:async()=>{s.turn++;return response(b,{text:'阿霜跃入溪中，转身潜入水底。'});}});
  assert.equal(b.care.journal.length,1);
});
