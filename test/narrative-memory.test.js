import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults, applyStateDelta, upsertNpc } from '../src/renderer/js/game/state.js';
import { buildEvolutionMessages, parseEvolutionDelta } from '../src/renderer/js/game/evolution.js';
import { buildMessages } from '../src/renderer/js/game/prompt.js';
import { parseStateDelta } from '../src/renderer/js/game/protocol.js';
import { addMemory, memoryText, toggleMemoryPin, resolveMemory, knownFacts, npcContext,
  forgetMemory, PIN_LIMIT } from '../src/renderer/js/game/memory.js';

function setup() {
  const state=createGameState({name:'青岚',rootId:'dual',backgroundId:'rogue'});
  state.location='清溪镇';
  state.turn=1;
  state.history=[];
  return state;
}

test('角色演化支持旧字符串和结构化记忆，结清编号仅送到角色结算',()=>{
  const state=setup();
  const {delta}=parseEvolutionDelta('character',JSON.stringify({
    memoryAdd:['初入清溪镇',{kind:'clue',text:'河底的断剑刻有莲纹'}]
  }));
  applyStateDelta(state,delta);
  assert.equal(state.memory.events[0].text,'初入清溪镇');
  const id=state.memory.clues[0].id;
  const ctx={state,input:'下水寻剑',narrative:'你在河底发现旧日莲纹。'};
  const character=buildEvolutionMessages('character',ctx);
  assert.ok(character[0].content.includes('memoryResolve'));
  assert.ok(character[1].content.includes(id));
  assert.ok(!buildEvolutionMessages('map',ctx)[1].content.includes(id));
  const next=parseEvolutionDelta('character',JSON.stringify({memoryResolve:[id]}));
  applyStateDelta(state,next.delta);
  assert.equal(state.memory.clues.length,0);
  assert.equal(state.memory.archive[0].closedTurn,1);
});

test('同一关键词不会批量勾销，已结清伏笔仅以旧事召回',()=>{
  const state=setup();
  const a=addMemory(state,{kind:'promise',text:'在西峰归还青铜令'});
  const b=addMemory(state,{kind:'clue',text:'东峰石门也有青铜令纹路'});
  assert.deepEqual(resolveMemory(state,'青铜令'),[]);
  assert.deepEqual(resolveMemory(state,b.id),[b.text]);
  assert.deepEqual(resolveMemory(state,b.id),[]);
  assert.equal(state.memory.promises[0].id,a.id);
  const content=memoryText(state,{input:'查看东峰石门的青铜令'});
  assert.match(content,/已了旧事/);
  assert.doesNotMatch(content,/未解伏笔/);
  assert.ok(!memoryText(state,{pendingOnly:true,input:'青铜令'}).includes(b.text));
});

test('旧卷按人物和物品召回，铭记跨存档，抹去后不再检索',()=>{
  const state=setup();
  upsertNpc(state,{name:'柳七'});
  const old=addMemory(state,{kind:'event',text:'救下受伤的柳七，获赠白玉笛',witnesses:['柳七']});
  state.location='天南城';
  for(let i=0;i<45;i++) {
    state.turn++;
    addMemory(state,{kind:'event',text:'城中见闻'+i});
  }
  assert.ok(!memoryText(state).includes(old.text));
  assert.ok(memoryText(state,{input:'拜访柳七'}).includes(old.text));
  assert.ok(memoryText(state,{input:'取出白玉笛'}).includes(old.text));
  assert.ok(toggleMemoryPin(state,'archive',old.id));
  const saved=JSON.parse(JSON.stringify(state));
  ensureStateDefaults(saved);
  assert.ok(memoryText(saved).includes(old.text));
  assert.equal(knownFacts(saved,'柳七')[0].id,old.id);
  forgetMemory(saved,'archive',old.id);
  assert.equal(knownFacts(saved,'柳七').length,0);
});

test('铭记有上限，满额时不会挤掉已有铭记',()=>{
  const state=setup();
  for(let i=0;i<=PIN_LIMIT;i++) {
    const m=addMemory(state,{kind:'event',text:'门规'+i});
    assert.equal(toggleMemoryPin(state,'events',m.id),i<PIN_LIMIT);
  }
  for(let i=0;i<35;i++) addMemory(state,{kind:'event',text:'小事'+i});
  assert.equal(state.memory.events.filter(m=>m.pinned).length,PIN_LIMIT);
});

test('人物知情互相隔离，旧资料合并与读档保留口吻、习惯、情绪',()=>{
  const state=setup();
  state.history.push({role:'assistant',content:'你给柳七看了断笛。同行的沈玉走在前面。'});
  const {delta}=parseStateDelta(JSON.stringify({
    npcs:[{name:'柳七',voice:'说话简短',habit:'摩挲刀柄',mood:'戒备'},{name:'沈玉'},{name:'陆九'}],
    memoryAdd:[{kind:'event',text:'断笛在主角手中',witnesses:['柳七','柳七','陆九']}]
  }));
  applyStateDelta(state,delta);
  upsertNpc(state,{name:'柳七',note:'已至渡口'});
  const saved=JSON.parse(JSON.stringify(state));
  ensureStateDefaults(saved);
  assert.deepEqual(saved.memory.events[0].witnesses,['柳七']);
  assert.equal(knownFacts(saved,'沈玉').length,0);
  assert.equal(knownFacts(saved,'陆九').length,0);
  const profile=npcContext(saved,'请教柳七');
  assert.match(profile,/说话简短/);
  assert.match(profile,/摩挲刀柄/);
  assert.match(profile,/戒备/);
  assert.match(profile,/确认知情：断笛/);
  assert.doesNotMatch(npcContext(saved,'请教沈玉'),/确认知情：断笛/);
});

test('两种生成模式都提醒旧线索，但只有单请求正文携带写入协议',()=>{
  const state=setup();
  addMemory(state,{kind:'clue',text:'药铺有一张发黄的丹方'});
  state.turn=20;
  const copy=structuredClone(state);
  for(const narrativeOnly of [true,false]) {
    const {messages}=buildMessages({state,loreEntries:[],userInput:'回药铺查丹方',narrativeOnly});
    const text=messages.map(m=>m.content).join('\n');
    assert.match(text,/可呼应的旧线索/);
    assert.match(text,/不自动共享/);
    assert.equal(text.includes('【长期记忆协议】'),!narrativeOnly);
  }
  assert.deepEqual(state,copy);
});

test('长存档控制召回篇幅，较久的铭记和直接命中的伏笔仍优先',()=>{
  const state=setup();
  const old=addMemory(state,{kind:'event',text:'师承玄清道人'});
  toggleMemoryPin(state,'events',old.id);
  addMemory(state,{kind:'clue',text:'紫金铃上刻着古篆'});
  for(let i=0;i<40;i++){
    state.turn++;
    for(const kind of ['event','promise','clue']){
      addMemory(state,{kind,text:String(i)+kind+'无关旧闻'.repeat(40)});
    }
  }
  const result=memoryText(state,{input:'再探紫金铃'});
  assert.ok(result.length<3100);
  assert.match(result,/玄清道人/);
  assert.match(result,/紫金铃上刻着古篆/);
});
