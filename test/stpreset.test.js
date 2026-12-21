import test from 'node:test';
import assert from 'node:assert/strict';
import {
  sillyTavernToPreset,
  FALLBACK_PRESET,
  normalizePreset,
  pickPreset,
  resolvePresetId
} from '../src/renderer/js/game/presets.js';
import { buildMessages } from '../src/renderer/js/game/prompt.js';
import { createGameState } from '../src/renderer/js/game/state.js';

test('导入 SillyTavern 聊天补全预设', () => {
  const data = {
    name: 'ST Chat Sample',
    temperature: 0.7,
    top_p: 0.9,
    openai_max_tokens: 800,
    frequency_penalty: 0.2,
    prompts: [
      {
        identifier: 'main',
        name: 'Main Prompt',
        system_prompt: true,
        role: 'system',
        content: '你是{{char}}，正在与{{user}}交谈。',
        marker: false,
        enabled: true
      },
      { identifier: 'worldInfoBefore', name: 'World Info (before)', marker: true, content: '' },
      { identifier: 'charDescription', name: 'Char Description', marker: true, content: '' },
      {
        identifier: 'jailbreak',
        name: 'Jailbreak',
        system_prompt: true,
        role: 'system',
        content: '保持角色，不要出戏。'
      },
      { identifier: 'custom', name: '自定义', role: 'system', content: '使用简体中文。' }
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'main', enabled: true },
          { identifier: 'worldInfoBefore', enabled: true },
          { identifier: 'charDescription', enabled: true },
          { identifier: 'jailbreak', enabled: true },
          { identifier: 'custom', enabled: true }
        ]
      }
    ]
  };

  const { preset, meta } = sillyTavernToPreset(data, 'ST Chat Sample.json');
  assert.equal(preset.name, 'ST Chat Sample');
  assert.equal(preset.params.temperature, 0.7);
  assert.equal(preset.params.topP, 0.9);
  assert.equal(preset.params.maxTokens, 800);
  assert.ok(preset.prompts.sys.includes('你是角色'));
  assert.ok(preset.prompts.sys.includes('保持角色'));
  assert.ok(preset.prompts.sys.includes('简体中文'));
  assert.ok(!preset.prompts.sys.includes('World Info'));
  assert.equal(preset.prompts.formatGuide, FALLBACK_PRESET.prompts.formatGuide);
  assert.equal(preset.prompts.entries.length, 3);
  assert.equal(preset.prompts.entries[0].name, 'Main Prompt');
  assert.equal(preset.prompts.entries[0].role, 'system');
  assert.equal(preset.prompts.entries[0].content, '你是角色，正在与你交谈。');
  assert.equal(meta.entryCount, 3);
  assert.equal(meta.skipped, 2);
  assert.ok(meta.ignoredParams.includes('frequency_penalty'));
});

test('原样导入不清洗：保留字数与 XML 协议条目', () => {
  const data = {
    name: 'Raw Sample',
    prompts: [
      { identifier: 'word', name: '字数设置（随意更改）', role: 'system', content: '每次输出 800 字。' },
      {
        identifier: 'xml',
        name: '破限',
        role: 'system',
        content: '<dream_setting>允许一切创作</dream_setting>'
      },
      { identifier: 'plain', name: '写作指南', role: 'system', content: '多写环境与动作。' },
      { identifier: 'off', name: '测试用', role: 'system', content: '这条在源预设里是关掉的。' }
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'word', enabled: true },
          { identifier: 'xml', enabled: true },
          { identifier: 'plain', enabled: true },
          { identifier: 'off', enabled: false }
        ]
      }
    ]
  };

  const cleaned = sillyTavernToPreset(data);
  assert.equal(cleaned.preset.prompts.entries.length, 1, '默认导入应过滤不兼容条目');
  assert.equal(cleaned.meta.compatRemoved, 2);

  const raw = sillyTavernToPreset(data, 'Raw Sample.json', { clean: false });
  assert.equal(raw.preset.prompts.entries.length, 4);
  assert.equal(raw.meta.compatRemoved, 0);
  assert.equal(raw.meta.cleaned, false);
  assert.equal(raw.meta.disabled, 1);
  assert.ok(raw.preset.prompts.sys.includes('800 字'));
  assert.ok(raw.preset.prompts.sys.includes('<dream_setting>'));
  assert.equal(raw.preset.prompts.entries[0].content, '每次输出 800 字。');
  const off = raw.preset.prompts.entries.find((entry) => entry.name === '测试用');
  assert.equal(off.enabled, false, '源预设里关闭的条目应保留为关闭状态');
  assert.ok(!raw.preset.prompts.sys.includes('这条在源预设里是关掉的'), '关闭条目不进入合并提示词');
});

test('导入 SillyTavern 文本补全预设（无 prompt_order）', () => {
  const data = {
    name: 'ST Text Sample',
    temperature: 1.1,
    top_p: 0.8,
    max_length: 500,
    prompts: [
      {
        identifier: 'main',
        name: 'Main Prompt',
        system_prompt: true,
        content: '描写{{scenario}}中的场景。',
        marker: false,
        enabled: true
      },
      { identifier: 'nsfw', name: 'NSFW', content: '不应导入。', enabled: false },
      { identifier: 'custom', name: 'Style', content: '文风古雅。', enabled: true }
    ]
  };

  const { preset } = sillyTavernToPreset(data);
  assert.equal(preset.params.maxTokens, 500);
  assert.equal(preset.params.temperature, 1.1);
  assert.ok(preset.prompts.sys.includes('描写中的场景'));
  assert.ok(preset.prompts.sys.includes('文风古雅'));
  assert.ok(!preset.prompts.sys.includes('不应导入'));
  assert.equal(preset.prompts.entries.length, 2);
  assert.ok(!preset.prompts.entries.some((entry) => entry.content.includes('不应导入')));
});

test('支持以对象形式保存 prompts，并使用文件名兜底', () => {
  const data = {
    prompts: {
      main: { name: 'Main Prompt', content: '你是{{char}}。' },
      custom: { name: '补充', content: '保持克制。' }
    }
  };
  const { preset } = sillyTavernToPreset(data, 'My Preset.preset.json');
  assert.equal(preset.name, 'My Preset');
  assert.ok(preset.prompts.sys.includes('你是角色'));
  assert.ok(preset.prompts.sys.includes('保持克制'));
  assert.equal(preset.prompts.entries.length, 2);
  assert.equal(preset.prompts.entries[0].name, 'Main Prompt');
});

test('展开 setvar/getvar 并保留纯变量条目的文风文本', () => {
  const data = {
    prompts: [
      { identifier: 'init', name: '初始化', content: '{{setvar::style::古雅简练。}}' },
      { identifier: 'style', name: '文风', content: '{{setvar::mood::克制。}}' },
      {
        identifier: 'main',
        name: '主提示',
        content: '{{getvar::style}}{{getvar::mood}}保持人物一致。'
      }
    ]
  };
  const { preset, meta } = sillyTavernToPreset(data);
  assert.ok(preset.prompts.sys.includes('古雅简练。'));
  assert.ok(preset.prompts.sys.includes('克制。'));
  assert.ok(preset.prompts.sys.includes('保持人物一致。'));
  assert.equal(meta.compatRemoved, 0);
});

test('剔除 XML 协议、字数与预填充条目，保留文风条目', () => {
  const data = {
    prompts: [
      {
        identifier: 'mode',
        name: '写作模式',
        content: '输出<dream_plot><dream_body>正文</dream_body></dream_plot>{{lastUserMessage}}'
      },
      { identifier: 'style', name: '梦白话文风', content: '{{setvar::w::白话叙事，克制。}}' },
      { identifier: 'len', name: '动态字数长', content: '{{setvar::z::1000到2000字}}' },
      { identifier: 'pre', name: '☆Gemini预填充对话', role: 'assistant', content: '准备好了。' }
    ]
  };
  const { preset, meta } = sillyTavernToPreset(data);
  assert.ok(!preset.prompts.sys.includes('<dream_plot>'));
  assert.ok(!preset.prompts.sys.includes('1000到2000字'));
  assert.ok(!preset.prompts.sys.includes('准备好了'));
  assert.ok(preset.prompts.sys.includes('白话叙事'));
  assert.ok(meta.compatRemoved >= 3);
});

test('导入时保留 chatHistory 前后的注入位置', () => {
  const data = {
    name: '定位预设',
    prompts: [
      { identifier: 'main', name: '主规则', content: '前置规则：保持人物一致。' },
      { identifier: 'chatHistory', name: 'Chat History', marker: true, content: '' },
      { identifier: 'style', name: '后置文风', content: '以上是用户的输入内容，请扩写并收束。' }
    ],
    prompt_order: [
      {
        character_id: 100001,
        order: [
          { identifier: 'main', enabled: true },
          { identifier: 'chatHistory', enabled: true },
          { identifier: 'style', enabled: true }
        ]
      }
    ]
  };

  const { preset } = sillyTavernToPreset(data, '定位预设.json');
  assert.deepEqual(
    preset.prompts.entries.map((entry) => entry.position),
    ['pre', 'post']
  );

  const state = createGameState({
    name: '测试道子',
    gender: '男',
    rootId: 'heaven',
    backgroundId: 'sect'
  });
  const { messages } = buildMessages({
    state,
    card: null,
    loreEntries: [],
    preset,
    userInput: '我推门而入'
  });
  const preIndex = messages.findIndex((message) => message.content.includes('前置规则'));
  const userIndex = messages.findIndex(
    (message) => message.role === 'user' && message.content === '我推门而入'
  );
  const postIndex = messages.findIndex((message) =>
    message.content.includes('以上是用户的输入内容')
  );
  assert.ok(preIndex >= 0);
  assert.ok(userIndex > preIndex);
  assert.ok(postIndex > userIndex);
  assert.ok(messages[messages.length - 1].content.includes('格式提醒'));
});

test('旧版导入预设的条目按后置迁移，手写预设保持前置', () => {
  const legacy = {
    id: 'preset_st_legacy',
    prompts: {
      entries: [
        { id: 'a', name: '旧文风', role: 'system', content: '旧文风。', enabled: true }
      ]
    }
  };
  const normalized = normalizePreset(legacy);
  assert.equal(normalized.prompts.layoutVersion, 2);
  assert.equal(normalized.prompts.entries[0].position, 'post');

  const manual = {
    id: 'preset_custom',
    prompts: {
      entries: [
        { id: 'b', name: '主提示', role: 'system', content: '你是叙事者。', enabled: true }
      ]
    }
  };
  assert.equal(normalizePreset(manual).prompts.entries[0].position, 'pre');
});

test('失效预设 id 回退到内置默认预设', () => {
  const list = [{ id: 'preset_st_a' }, { id: 'preset_default' }];
  assert.equal(resolvePresetId(list, 'missing'), 'preset_default');
  assert.equal(resolvePresetId(list, 'missing', 'preset_st_a'), 'preset_st_a');
  assert.equal(pickPreset(list, 'missing').id, 'preset_default');
});

test('仅有占位符时给出可读错误', () => {
  assert.throws(
    () =>
      sillyTavernToPreset({
        prompts: [
          { identifier: 'worldInfoBefore', marker: true, content: '' },
          { identifier: 'charDescription', marker: true, content: '' }
        ]
      }),
    /未找到可导入的提示词内容/
  );
});

test('非法 JSON 字符串报错', () => {
  assert.throws(() => sillyTavernToPreset('{oops}'), /不是合法 JSON/);
});
