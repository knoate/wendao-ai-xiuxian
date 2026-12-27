import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, applyStateDelta } from '../src/renderer/js/game/state.js';
import {
  addMemory,
  resolveMemory,
  forgetMemory,
  memoryCount,
  memoryText,
  normalizeMemory
} from '../src/renderer/js/game/memory.js';

function makeState() {
  return createGameState({
    name: '测试道子',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue'
  });
}

test('结构化记忆写入、去重与勾销', () => {
  const state = makeState();
  state.turn = 3;
  assert.ok(addMemory(state, { kind: 'event', text: '拜入七玄门' }));
  assert.ok(addMemory(state, { kind: 'promise', text: '替墨大夫寻一株灵草' }));
  assert.ok(addMemory(state, { kind: 'clue', text: '墨大夫袖口沾着黑泥' }));
  assert.equal(addMemory(state, { kind: 'promise', text: ' 替墨大夫寻一株灵草 ' }), null);
  assert.equal(memoryCount(state), 3);

  const removed = resolveMemory(state, '灵草');
  assert.deepEqual(removed, ['替墨大夫寻一株灵草']);
  assert.equal(memoryCount(state), 2);
  assert.doesNotMatch(memoryText(state), /寻一株灵草/);
  assert.match(memoryText(state), /大事：拜入七玄门/);
  assert.match(memoryText(state), /未解伏笔：墨大夫袖口沾着黑泥/);
});

test('记忆按类别限量，最新条目优先保留', () => {
  const state = makeState();
  for (let i = 0; i < 35; i += 1) {
    addMemory(state, { kind: 'event', text: `事件 ${i}` });
  }
  assert.equal(state.memory.events.length, 30);
  assert.equal(state.memory.events.at(-1).text, '事件 34');
  assert.equal(state.memory.events[0].text, '事件 5');
});

test('旧存档缺失或损坏的记忆字段会被归一化', () => {
  const raw = {
    memory: {
      events: [{ text: '   ' }, { text: '旧事', turn: -2 }],
      promises: null,
      clues: 'bad'
    }
  };
  normalizeMemory(raw);
  assert.equal(raw.memory.events.length, 1);
  assert.equal(raw.memory.events[0].text, '旧事');
  assert.equal(raw.memory.events[0].turn, 0);
  assert.ok(raw.memory.events[0].id);
  assert.deepEqual(raw.memory.promises, []);
  assert.deepEqual(raw.memory.clues, []);
});

test('手动抹去记忆条目', () => {
  const state = makeState();
  addMemory(state, { kind: 'clue', text: '后山有异响' });
  const entry = state.memory.clues[0];
  assert.equal(forgetMemory(state, 'clues', entry.id), '后山有异响');
  assert.equal(state.memory.clues.length, 0);
  assert.equal(forgetMemory(state, 'clues', 'missing'), '');
});

test('状态增量写入并勾销记忆', () => {
  const state = makeState();
  state.turn = 2;
  const added = applyStateDelta(state, {
    memoryAdd: [
      { kind: 'promise', text: '护送韩立下山' },
      { kind: 'bad', text: '忽略' }
    ]
  });
  assert.equal(memoryCount(state), 1);
  assert.ok(added.changes.some((text) => text.includes('记下承诺')));

  const resolved = applyStateDelta(state, { memoryResolve: ['护送'] });
  assert.equal(memoryCount(state), 0);
  assert.ok(resolved.changes.some((text) => text.includes('了却')));
});

import { npcContext,pastLifeContext } from '../src/renderer/js/game/memory.js';
test('已结清的约定只作回顾，切题旧事只给实际知情人',()=>{
  const s=makeState();
  s.npcs=[{name:'青山',companion:true}];
  addMemory(s,{kind:'promise',text:'修补玄冰古剑',witnesses:['青山']});
  resolveMemory(s,'玄冰古剑');
  for(let i=1;i<=6;i++){
    s.turn=i;
    addMemory(s,{kind:'event',text:'第'+i+'日种植药草',witnesses:['青山']});
  }
  addMemory(s,{kind:'event',text:'玄冰古剑下藏有密信',witnesses:['白云']});
  const text=npcContext(s,'青山可记得玄冰古剑');
  assert.match(text,/修补玄冰古剑/);
  assert.doesNotMatch(text,/藏有密信/);
  assert.doesNotMatch(memoryText(s,{input:'玄冰古剑'}),/可呼应的旧线索/);
});
test('前世隐私仅提最近一世和当前询问的人物',()=>{
  const s=makeState();
  assert.equal(pastLifeContext(s),'');
  s.lineage={history:['陆一','韩二','李三'].map((name,i)=>({name,life:3-i,realm:'筑基',ending:'寿终'}))};
  const text=pastLifeContext(s,'追忆韩二');
  assert.match(text,/陆一.*韩二/);
  assert.doesNotMatch(text,/李三/);
});
