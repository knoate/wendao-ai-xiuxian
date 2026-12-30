import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EVOLUTION_STAGES,
  EVOLUTION_FIELDS,
  buildEvolutionMessages,
  parseEvolutionDelta,
  extractJsonText
} from '../src/renderer/js/game/evolution.js';
import { buildMessages } from '../src/renderer/js/game/prompt.js';
import { createGameState } from '../src/renderer/js/game/state.js';

function makeState() {
  return createGameState({
    name: '测试道子',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    presetId: ''
  });
}

test('三路演化各自只带对应协议与状态快照', () => {
  const state = makeState();
  for (const stage of EVOLUTION_STAGES) {
    const messages = buildEvolutionMessages(stage.key, {
      state,
      input: '打坐修炼',
      narrative: '你盘膝而坐，灵气缓缓汇入丹田。'
    });
    assert.equal(messages[0].role, 'system');
    assert.ok(messages[0].content.includes('只输出一个 JSON 对象'));
    assert.ok(messages[1].content.includes('打坐修炼'));
    assert.ok(messages[1].content.includes('灵气缓缓汇入丹田'));
  }
  assert.ok(buildEvolutionMessages('map', { state, input: '', narrative: '' })[1].content.includes('当前地点'));
  assert.ok(buildEvolutionMessages('items', { state, input: '', narrative: '' })[1].content.includes('灵石'));
  assert.ok(buildEvolutionMessages('character', { state, input: '', narrative: '' })[1].content.includes('道号'));
});

test('演化解析会丢弃越权字段', () => {
  const state = makeState();
  const parsed = parseEvolutionDelta(
    'items',
    '{"stones": 5, "exp": 999, "mapMove": "不该出现", "hp": -10}',
    { customItems: state.customItems }
  );
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.delta.stones, 5);
  assert.equal(parsed.delta.exp, undefined);
  assert.equal(parsed.delta.mapMove, undefined);
  assert.equal(parsed.delta.hp, undefined);

  const character = parseEvolutionDelta('character', '{"exp": 12, "stones": 100}', {
    customItems: state.customItems
  });
  assert.equal(character.delta.exp, 12);
  assert.equal(character.delta.stones, undefined);
});

test('演化解析容忍代码块与首尾杂质，非法内容报错', () => {
  assert.equal(extractJsonText('```json\n{"a":1}\n```'), '{"a":1}');
  const parsed = parseEvolutionDelta('map', '好的，以下是结算：\n```json\n{"timeHours": 2}\n```');
  assert.equal(parsed.errors.length, 0);
  assert.equal(parsed.delta.timeHours, 2);
  assert.ok(parseEvolutionDelta('map', '完全不是 JSON').errors.length > 0);
  assert.ok(parseEvolutionDelta('map', '').errors.length > 0);
  assert.ok(EVOLUTION_FIELDS.character.includes('exp'));
});

test('分阶段正文提示词剥离状态块要求，默认模式保持不变', () => {
  const state = makeState();
  const base = { state, loreEntries: [], preset: null, userInput: '四处走走' };
  const normal = buildMessages(base);
  assert.ok(normal.messages.some((message) => String(message.content).includes('<state>')));
  assert.ok(normal.messages.some((message) => String(message.content).includes('【舆图协议】')));

  const staged = buildMessages({ ...base, narrativeOnly: true });
  assert.ok(staged.messages.some((message) => String(message.content).includes('本回合只写正文')));
  assert.ok(!staged.messages.some((message) => String(message.content).includes('【舆图协议】')));
  assert.ok(!staged.messages.some((message) => String(message.content).includes('【物品同步提醒】')));
  assert.ok(!staged.messages.some((message) => String(message.content).includes('末尾 <state>')));
  assert.equal(staged.messages[staged.messages.length - 1].role, 'system');
  assert.ok(staged.messages.some((message) => message.role === 'user' && message.content === '四处走走'));
});

test('演化优先提供本轮相关档案，保留别称、旧人、百艺现值与长正文首尾',()=>{
  const state=makeState();
  state.npcs=Array.from({length:15},(_,i)=>({name:'行人'+i,location:'远镇'}));
  state.npcs.push({name:'沈衡',alias:'沈师兄',identity:'藏书阁守卷人'},{name:'顾明',dead:true});
  state.player.proficiency.talisman=12;
  const [rules,ctx]=buildEvolutionMessages('character',{state,input:'去藏书阁',narrative:'沈师兄递来符纸。'+'山'.repeat(6500)+'你画成了一张符。'});
  for(const word of ['沈师兄递来符纸','你画成了一张符','藏书阁守卷人','顾明【已故】','符箓(talisman)=12']) assert.ok(ctx.content.includes(word),word);
  assert.match(rules.content,/proficiency/);
  assert.equal(state.npcs[0].name,'行人0');
});
