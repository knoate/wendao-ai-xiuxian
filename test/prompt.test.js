import test from 'node:test';
import assert from 'node:assert/strict';
import { addItem, createGameState, ensureStateDefaults, equipItem } from '../src/renderer/js/game/state.js';
import {
  buildChoiceMessages,
  buildMessages,
  buildSnapshot,
  DEFAULT_CHOICE_PROMPT
} from '../src/renderer/js/game/prompt.js';
import { addMemory } from '../src/renderer/js/game/memory.js';

function makeState() {
  return createGameState({
    name: '测试道子',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue'
  });
}

test('预设条目按顺序、按角色进入请求，并替换宏', () => {
  const state = makeState();
  state.history = [];
  const preset = {
    id: 'p1',
    name: '测试',
    prompts: {
      entries: [
        { id: 'e1', name: '主提示', role: 'system', content: '你是{{char}}。', enabled: true },
        { id: 'e2', name: '玩家', role: 'user', content: '玩家是{{user}}。', enabled: true },
        { id: 'e3', name: '风格', role: 'assistant', content: '保持古风。', enabled: true },
        { id: 'e4', name: '停用', role: 'system', content: '不应出现。', enabled: false }
      ],
      formatGuide: '输出<state>{"exp":1}</state>。'
    },
    params: { temperature: 0.8, topP: 1, maxTokens: 800 }
  };

  const { messages } = buildMessages({
    state,
    loreEntries: [],
    preset,
    userInput: '我推门而入。'
  });

  assert.equal(messages[0].role, 'system');
  assert.equal(messages[0].content, '你是测试道子。');
  assert.equal(messages[1].role, 'user');
  assert.equal(messages[1].content, '玩家是测试道子。');
  assert.equal(messages[2].role, 'assistant');
  assert.equal(messages[2].content, '保持古风。');
  assert.ok(!messages.some((message) => message.content.includes('不应出现')));
  assert.ok(messages.some((message) => message.content.includes('输出<state>{"exp":1}</state>')));
  assert.equal(messages[messages.length - 1].content, '我推门而入。');
});

test('主角状态锚点：当前境界、下一阶段与资源在状态和请求末尾明确', () => {
  const state = makeState();
  state.player.realm = 0;
  state.player.stage = 2;
  state.player.exp = 90;
  state.player.stones = 48;

  const snapshot = buildSnapshot(state);
  assert.match(
    snapshot,
    /主角当前：炼气期三层（修为 90\/114，距下一层还差 24；修为满时自动晋入下一层）· 下一阶段：炼气期四层/
  );

  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '继续。'
  });
  const system = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n');
  assert.match(system, /【主角状态协议】/);
  assert.match(system, /不能写“冲击三层壁垒”/);
  assert.match(
    system,
    /【主角状态锚点】炼气期三层，修为 90\/114（距下一层还差 24；修为满时自动晋层），下一阶段为炼气期四层/
  );
  assert.match(system, /灵石 48/);
});

test('主角身份锚点：无门无派时禁止写成门派弟子', () => {
  const state = makeState();
  const systemText = () =>
    buildMessages({ state, card: null, loreEntries: [], preset: null, userInput: '继续。' })
      .messages.filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n');

  const none = systemText();
  assert.match(none, /【主角身份锚点】/);
  assert.match(none, /主角目前无门无派/);
  assert.match(none, /不得把主角称作任何门派的弟子/);
  assert.match(none, /世界书资料都不能改变主角身份/);

  state.player.sect = { name: '黄枫谷', contribution: 60, rank: '外门弟子', note: '' };
  const joined = systemText();
  assert.match(joined, /主角当前是黄枫谷的外门弟子/);
  assert.doesNotMatch(joined, /主角目前无门无派/);
});

test('时间锚点：当前日期在状态开头和请求末尾都明确，并要求月份一致', () => {
  const state = makeState();
  state.time = { ...state.time, year: 1, month: 1, day: 27 };
  const snapshot = buildSnapshot(state);
  assert.match(snapshot, /时间基准：第 1 年 1 月 27 日/);

  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '继续。'
  });
  const system = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n');
  assert.match(system, /不得把当前月份写成其他月份/);
  assert.match(system, /【时间锚点】当前是第 1 年 1 月 27 日/);
});

test('旧预设只有 sys 时仍作为系统提示发送', () => {
  const state = makeState();
  const preset = {
    id: 'legacy',
    name: '旧预设',
    prompts: { sys: '你是一位说书人。', formatGuide: '输出 <state>{}</state>' },
    params: { temperature: 0.9, topP: 1, maxTokens: 600 }
  };
  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset,
    userInput: '打坐。'
  });
  assert.equal(messages[0].role, 'system');
  assert.equal(messages[0].content, '你是一位说书人。');
});

test('状态快照包含舆图信息，规则包含舆图协议', () => {
  const state = makeState();
  const snapshot = buildSnapshot(state);
  assert.ok(snapshot.includes('舆图：'));
  assert.ok(snapshot.includes('七玄门'));
  assert.ok(snapshot.includes('可前往'));

  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '四处看看。'
  });
  assert.ok(messages.some((message) => message.content.includes('【舆图协议】')));
  assert.ok(messages.some((message) => message.content.includes('mapAdd')));
});

test('状态快照与规则区分功法、主动技能与被动技能', () => {
  const state = makeState();
  state.player.skills = ['引气诀', '御风步', '火球术', '青木剑诀'];
  const snapshot = buildSnapshot(state);
  assert.match(snapshot, /功法：.*引气诀/);
  assert.match(snapshot, /主动技能：.*火球术/);
  assert.match(snapshot, /被动技能：.*御风步/);

  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '打坐。'
  });
  assert.ok(messages.some((message) => message.content.includes('【功法】')));
  assert.ok(messages.some((message) => message.content.includes('【主动技能】')));
  assert.ok(messages.some((message) => message.content.includes('【被动技能】')));
  assert.ok(messages.some((message) => message.content.includes('耗灵')));
  assert.ok(messages.some((message) => message.content.includes('群攻、横扫、范围术法写 all')));
});

test('物品协议与装备栏进入提示词', () => {
  const state = makeState();
  addItem(state, 'iron_sword', 1);
  assert.equal(equipItem(state, 'iron_sword').ok, true);

  const snapshot = buildSnapshot(state);
  assert.match(snapshot, /装备：兵器·右手：青铁剑/);
  assert.match(snapshot, /装备加成：.*攻击 \+4/);
  assert.match(snapshot, /护甲：空/);

  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '抚摸剑身。'
  });
  assert.ok(messages.some((message) => message.content.includes('【物品协议】')));
  assert.ok(messages.some((message) => message.content.includes('"itemDefs"')));
  assert.ok(messages.some((message) => message.content.includes('iron_sword（青铁剑）')));
  assert.ok(
    messages.some((message) => message.content.includes('同一回合获得多件物品时，必须全部写入'))
  );
  assert.ok(messages.some((message) => message.content.includes('【物品同步提醒】')));
});

test('战斗协议与遭遇字段进入提示词', () => {
  const state = makeState();
  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '拔剑相向。'
  });
  assert.ok(messages.some((message) => message.content.includes('【战斗协议】')));
  assert.ok(messages.some((message) => message.content.includes('"encounter"')));
  assert.ok(messages.some((message) => message.content.includes('斗法系统')));
});

test('任务与势力规则及快照进入提示词', () => {
  const state = makeState();
  state.quests = [
    {
      title: '采药七玄门',
      kind: 'sect',
      faction: '七玄门',
      status: 'active',
      objectives: [{ text: '采集凝露草', done: false }]
    }
  ];
  state.player.sect = { name: '七玄门', contribution: 60, rank: '外门弟子' };
  state.factions = [{ name: '黄枫谷', type: 'sect', reputation: 25 }];

  const snapshot = buildSnapshot(state);
  assert.match(snapshot, /任务：采药七玄门/);
  assert.match(snapshot, /门派：七玄门（贡献 60，外门弟子）/);
  assert.match(snapshot, /势力：黄枫谷（声望 25·友善）/);

  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '前往丹房。'
  });
  assert.ok(messages.some((message) => message.content.includes('【任务与势力协议】')));
  assert.ok(messages.some((message) => message.content.includes('"quests"')));
  assert.ok(messages.some((message) => message.content.includes('"sect"')));
});

test('长期记忆规则与记忆段进入提示词', () => {
  const state = makeState();
  state.turn = 2;
  addMemory(state, { kind: 'event', text: '拜入七玄门' });
  addMemory(state, { kind: 'promise', text: '替墨大夫寻药' });
  addMemory(state, { kind: 'clue', text: '后山夜半有异响' });

  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '下山。'
  });
  assert.ok(messages.some((message) => message.content.includes('【长期记忆协议】')));
  assert.ok(messages.some((message) => message.content.includes('"memoryAdd"')));
  assert.ok(messages.some((message) => message.content.includes('【长期记忆】')));
  assert.ok(messages.some((message) => message.content.includes('大事：拜入七玄门')));
  assert.ok(messages.some((message) => message.content.includes('未了承诺：替墨大夫寻药')));
  assert.ok(messages.some((message) => message.content.includes('未解伏笔：后山夜半有异响')));
});

test('人物规则与人物档案快照进入提示词', () => {
  const state = makeState();
  state.npcs = [
    {
      name: '韩立',
      realm: '炼气四层',
      identity: '七玄门弟子',
      relationship: '友善',
      affinity: 22,
      companion: true,
      traits: ['lucky'],
      life: { goal: '拜入黄枫谷' }
    },
    { name: '厉飞雨', note: '好勇斗狠' }
  ];
  const snapshot = buildSnapshot(state);
  assert.match(snapshot, /人物：.*韩立（炼气四层·七玄门弟子·友善·好感22·命:福缘深厚/);
  assert.match(snapshot, /韩立（.*·命:福缘深厚/);
  assert.match(snapshot, /·求:拜入黄枫谷/);
  assert.match(snapshot, /厉飞雨（好感0·好勇斗狠/);

  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '前行。'
  });
  assert.ok(messages.some((message) => message.content.includes('【人物协议】')));
  assert.ok(messages.some((message) => message.content.includes('"npcs"')));
});

test('行动选项支持自定义提示词并保持固定输出格式', () => {
  const state = makeState();
  const messages = buildChoiceMessages({
    state,
    story: '山道尽头传来一声铃响。',
    prompt: '多给一些谨慎的选项。'
  });

  assert.equal(messages.length, 2);
  assert.match(messages[0].content, /多给一些谨慎的选项/);
  assert.match(messages[0].content, /输出格式/);
  assert.match(messages[0].content, /1\. /);
  assert.match(messages[1].content, /当前状态/);
  assert.match(messages[1].content, /山道尽头传来一声铃响/);

  const fallback = buildChoiceMessages({ state, story: '静夜。' });
  assert.ok(fallback[0].content.includes(DEFAULT_CHOICE_PROMPT));

  const { messages: chat } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '向前走。',
    choicePrompt: '选项要短。'
  });
  assert.ok(chat.some((message) => message.content.includes('【行动选项偏好】选项要短。')));
});

test('历史消息中的行动选项会被保留并清洗', () => {
  const state = makeState();
  state.history = [
    { role: 'assistant', content: '你站在山门前。', choices: ['上前见礼', ' ', 3, '绕道而行'] }
  ];
  ensureStateDefaults(state);
  assert.deepEqual(state.history[0].choices, ['上前见礼', '绕道而行']);
});

test('战斗协议要求正文停在交手一瞬并留下标记', () => {
  const state = makeState();
  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '进入战斗'
  });
  const system = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n');
  assert.match(system, /\[\[交手\]\]/);
  assert.match(system, /不得预先叙写任何交手过程/);
});

test('上一场斗法结果作为锚点约束下一轮叙事', () => {
  const state = makeState();
  state.history = [
    { role: 'assistant', content: '你与络腮胡斗法得胜，气机渐平。', kind: 'battle' }
  ];
  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '搜刮络腮胡遗物'
  });
  assert.ok(messages.some((message) => message.content.includes('【斗法结算锚点】')));
  assert.ok(messages.some((message) => message.content.includes('你与络腮胡斗法得胜')));
  assert.ok(messages.some((message) => message.content.includes('不得改写胜负')));

  state.history[0].kind = undefined;
  const plain = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset: null,
    userInput: '继续。'
  });
  assert.ok(!plain.messages.some((message) => message.content.includes('【斗法结算锚点】')));
});
