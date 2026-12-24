import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFallbackIllustrationPlan,
  collectIllustrationHistory,
  deriveTags,
  deriveTitle,
  ensurePlanCount,
  extractIllustrationPlan,
  extractIllustrationPlans,
  isEnglishPrompt,
  parseIllustrationReply,
  sanitizeEnglishPrompt,
  stripIllustrationMarkers
} from '../src/renderer/js/game/illustration.js';
import { buildScenePrompt, shouldAutoIllustrate } from '../src/renderer/js/game/scene.js';
import { createGameState } from '../src/renderer/js/game/state.js';
import { buildMessages } from '../src/renderer/js/game/prompt.js';

test('插图标记：解析位置、标题与标签，并从正文移除', () => {
  const narrative = `你踏上飞舟，山风扑面。

他野蛮地释放元气，飞舟破空而行，云海在脚下翻涌。
[[插图：少年立于飞舟船头，掌舵破空，灵光成罩｜掌舵破空｜豪迈、轻快、疾速]]

夏长秋和田不忌目瞪口呆。`;
  const { body, plan } = extractIllustrationPlan(narrative);
  assert.equal(body.includes('[[插图'), false);
  assert.equal(plan.title, '掌舵破空');
  assert.equal(plan.tags, '豪迈、轻快、疾速');
  assert.match(plan.description, /掌舵破空/);
  assert.equal(plan.paragraphIndex, 1);
  assert.match(plan.anchorText, /飞舟破空/);
});

test('插图标记：AI 给出清单式标题时自动清理', () => {
  const { plan } = extractIllustrationPlan(
    '[[插图：少年持剑立于崖顶，山风猎猎｜第一条就写着：黑风洞猎杀｜凌厉、肃杀]]'
  );
  assert.equal(plan.title, '黑风洞猎杀');
});

test('插图标记：只有描述时自动补标题和标签', () => {
  const { plan } = extractIllustrationPlan(
    '你祭出飞剑，剑光如虹。\n\n[[插图：少年御剑破空，剑光撕裂云层]]'
  );
  assert.match(plan.title, /少年御剑破空/);
  assert.match(plan.tags, /凌厉|轻快/);
});

test('插图标记：没有标记时不影响正文', () => {
  const text = '你走进丹房，炉火尚温。';
  const { body, plan } = extractIllustrationPlan(text);
  assert.equal(body, text);
  assert.equal(plan, null);
});

test('插图流式清理：完整与未闭合标记都不会显示', () => {
  assert.equal(stripIllustrationMarkers('正文[[插图：画面]]继续'), '正文继续');
  assert.equal(
    stripIllustrationMarkers('正文[[插图：画面描述｜标题', { streaming: true }),
    '正文'
  );
});

test('插图兜底：从关键动作段落中选择插入位置', () => {
  const narrative = `你沿着石阶慢慢往上走。

前方妖兽扑来，你祭出飞剑，剑光轰然斩落。

四周重新安静下来。`;
  const plan = buildFallbackIllustrationPlan(narrative);
  assert.ok(plan);
  assert.match(plan.description, /妖兽/);
  assert.equal(plan.paragraphIndex, 1);
});

test('插图兜底：跳过任务清单与说明性段落，标题不重复旁白', () => {
  assert.equal(deriveTitle('第一条就写着：黑风洞猎杀'), '黑风洞猎杀');
  const narrative = `第一条就写着：黑风洞猎杀。
黑风洞妖兽皮糙肉厚，炼气四层以下慎接。

你祭出飞剑，剑光轰然斩落，妖兽血溅石壁。`;
  const plan = buildFallbackIllustrationPlan(narrative);
  assert.ok(plan);
  assert.match(plan.description, /剑光/);
  assert.equal(plan.paragraphIndex, 1);
  assert.equal(plan.title, '你祭出飞剑');
});

test('插图兜底：只有任务清单时不插图', () => {
  const narrative = `第一条就写着：黑风洞猎杀。

第二条：彩霞山南麓采集凝露草二十株，限期十日，报酬五块灵石。`;
  assert.equal(buildFallbackIllustrationPlan(narrative), null);
});

test('AI 重配：解析分镜 JSON 并按 anchor 定位段落', () => {
  const narrative =
    '夜色沉沉，山风掠过松林。\n\n少年拔剑出鞘，剑光如雪，斩向扑来的妖狼。\n\n妖狼哀嚎着退入林中。';
  const reply = `\`\`\`json
{"need":true,"description":"少年拔剑出鞘，剑光如雪斩向妖狼，松林夜风翻涌","title":"剑斩妖狼","tags":"凌厉、肃杀","anchor":"剑光如雪，斩向扑来的妖狼。"}
\`\`\``;
  const parsed = parseIllustrationReply(reply, narrative);
  assert.equal(parsed.need, true);
  assert.equal(parsed.plans[0].title, '剑斩妖狼');
  assert.equal(parsed.plans[0].tags, '凌厉、肃杀');
  assert.equal(parsed.plans[0].paragraphIndex, 1);
  assert.ok(parsed.plans[0].anchorText.includes('斩向扑来的妖狼'));
});

test('AI 重配：无需配图与坏 JSON 的处理', () => {
  assert.equal(parseIllustrationReply('{"need":false}', '随便一段叙事。').need, false);
  assert.equal(parseIllustrationReply('这不是 JSON', '随便一段叙事。'), null);
  assert.equal(parseIllustrationReply('{"need":true,"description":""}', '叙事。'), null);
});

test('AI 重配：anchor 对不上时退回有画面的段落', () => {
  const narrative = '风平浪静。\n\n他祭出飞剑，剑光破空，斩落一片云气。\n\n四下复归寂静。';
  const parsed = parseIllustrationReply(
    '{"need":true,"description":"修士祭出飞剑破空斩云","title":"飞剑破空","anchor":"原文里不存在的句子"}',
    narrative
  );
  assert.equal(parsed.plans[0].paragraphIndex, 1);
  assert.ok(parsed.plans[0].anchorText.length > 0);
});

test('AI 重配：多场景分镜各插一处且段落不重复', () => {
  const narrative = [
    '晨雾未散，山道上只有脚步声。',
    '少年踏出洞府，祭起飞剑，剑身在晨光里泛着冷色。',
    '远处山门的钟声穿过云层，惊起一群白鹤。',
    '他御剑破空而去，剑光在云海中划出长长一道。'
  ].join('\n\n');
  const reply = JSON.stringify({
    need: true,
    scenes: [
      {
        description: '少年踏出洞府，祭起飞剑，晨雾翻涌',
        title: '踏出洞府',
        tags: '清冷、启程',
        anchor: '剑身在晨光里泛着冷色。'
      },
      {
        description: '他御剑破空而去，剑光划破云层',
        title: '御剑破空',
        tags: '迅疾、开阔',
        anchor: '剑光在云海中划出长长一道。'
      }
    ]
  });
  const parsed = parseIllustrationReply(reply, narrative, 4);
  assert.equal(parsed.plans.length, 2);
  assert.deepEqual(parsed.plans.map((plan) => plan.paragraphIndex), [1, 3]);
});

test('每回合最少配图数不足时从正文补齐', () => {
  const narrative = [
    '天色微亮，山道上的薄雾还没散尽，远处传来几声鸟鸣。',
    '他挥剑劈开石门，碎石四溅，剑光在洞壁上划出一道白痕。',
    '风从裂口灌入洞中，吹得石壁上的苔藓簌簌落下。',
    '远处传来妖兽的低吼，像是被这边的动静惊动了。'
  ].join('\n\n');
  const plans = ensurePlanCount(narrative, [], 2);
  assert.equal(plans.length, 2);
  assert.notEqual(plans[0].paragraphIndex, plans[1].paragraphIndex);
});

test('多个插图标记会解析成多处分镜', () => {
  const narrative = '甲段。\n\n乙段有动作。[[插图：少年出剑｜出剑｜凌厉]]\n\n丙段。[[插图：妖兽扑来｜妖兽｜凶险]]\n\n丁段。';
  const { body, plans } = extractIllustrationPlans(narrative);
  assert.equal(plans.length, 2);
  assert.ok(!body.includes('[[插图'));
});

test('插图提示词：使用指定画面、标签、地点与人物', () => {
  const settings = { image: { style: '中国水墨仙侠风' } };
  const state = { name: '陈松', location: '黄枫谷' };
  const prompt = buildScenePrompt(settings, state, '整段叙事', {
    description: '少年立于飞舟船头，掌舵破空',
    tags: '豪迈、疾速'
  });
  assert.match(prompt, /中国水墨仙侠风/);
  assert.match(prompt, /少年立于飞舟船头/);
  assert.match(prompt, /画面气质：豪迈、疾速/);
  assert.match(prompt, /地点：黄枫谷/);
  assert.match(prompt, /人物：陈松/);
});

test('自动配图：开关、冷却与插图标记共同决定是否生成', () => {
  const state = { turn: 10, flags: { lastAutoImageTurn: 6 } };
  assert.equal(
    shouldAutoIllustrate(state, { image: { autoScene: false } }, '妖兽扑来', {}, null),
    false
  );
  assert.equal(
    shouldAutoIllustrate(state, { image: { autoScene: true } }, '普通对话', {}, {
      description: '飞舟破空'
    }),
    true
  );
  state.flags.lastAutoImageTurn = 9;
  assert.equal(
    shouldAutoIllustrate(state, { image: { autoScene: true } }, '妖兽扑来', {}, null),
    false
  );
});

test('插图协议进入系统提示词', () => {
  const state = createGameState({
    name: '插图提示词测试',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    startSceneId: 'caixia_wilds'
  });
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
  assert.match(system, /【插图协议】/);
  assert.match(system, /\[\[插图：/);
  assert.match(system, /同一段落只插一处/);
});

test('图库汇总：按剧情顺序收集绘卷与提示词，跳过未落盘的记录', () => {
  const state = {
    history: [
      { role: 'user', content: '进入密道。' },
      {
        role: 'assistant',
        content: '你转身走向那条下山的密道。',
        illustrations: {
          items: [
            {
              id: 'scene_1',
              keys: ['ill_a', 'ill_b'],
              title: '转身下山',
              tags: '危险、野性',
              anchorText: '你转身走向那条下山的密道。',
              request: {
                prompt: '水墨仙侠风，少女与灵猫立于山道',
                negative: '低清',
                size: '1024x1024'
              }
            },
            {
              id: 'scene_2',
              keys: [],
              title: '未落盘',
              request: { prompt: '不该出现' }
            }
          ]
        }
      },
      { role: 'assistant', content: '你按下云头。' }
    ]
  };
  const items = collectIllustrationHistory(state);
  assert.equal(items.length, 1);
  assert.equal(items[0].key, 'scene_1');
  assert.deepEqual(items[0].keys, ['ill_a', 'ill_b']);
  assert.equal(items[0].title, '转身下山');
  assert.equal(items[0].tags, '危险、野性');
  assert.equal(items[0].prompt, '水墨仙侠风，少女与灵猫立于山道');
  assert.equal(items[0].negative, '低清');
  assert.equal(items[0].size, '1024x1024');
  assert.ok(items[0].excerpt.includes('密道'));
});

test('图库汇总：空存档与缺字段时不报错', () => {
  assert.deepEqual(collectIllustrationHistory(null), []);
  assert.deepEqual(collectIllustrationHistory({ history: [] }), []);
  assert.deepEqual(
    collectIllustrationHistory({ history: [{ role: 'assistant', content: '无图' }] }),
    []
  );
});

test('NovelAI：分镜返回的英文 prompt 会被解析并清洗', () => {
  const narrative = '雨后的青砖地上积着几汪浅水。\n\n他握了握木剑，花纹边缘的毛刺扎手。';
  const reply = JSON.stringify({
    need: true,
    scenes: [
      {
        description: '萧听澜立于雨后庭院，握着木剑',
        title: '雨后庭院',
        tags: '凌厉、肃杀',
        anchor: '花纹边缘的毛刺扎手。',
        prompt:
          '```\n1boy, solo, black hair, high ponytail, white hanfu, holding wooden sword, rainy courtyard, wet stone floor, ancient chinese building, chinese ink wash painting\n```'
      }
    ]
  });
  const parsed = parseIllustrationReply(reply, narrative);
  assert.equal(parsed.plans[0].title, '雨后庭院');
  assert.ok(isEnglishPrompt(parsed.plans[0].prompt));
  assert.ok(parsed.plans[0].prompt.includes('holding wooden sword'));
  assert.ok(!parsed.plans[0].prompt.includes('```'));
});

test('NovelAI：中文 prompt 不会被当成英文 tag', () => {
  const narrative = '少年出剑。';
  const parsed = parseIllustrationReply(
    JSON.stringify({
      need: true,
      scenes: [{ description: '少年持剑而立，衣袂翻飞', anchor: '少年出剑。', prompt: '少年，持剑，白衣' }]
    }),
    narrative
  );
  assert.equal(parsed.plans[0].prompt, '');
  assert.equal(isEnglishPrompt('少年，持剑，白衣'), false);
  assert.equal(sanitizeEnglishPrompt('  "1boy, blue eyes" \n'), '1boy, blue eyes');
});

test('NovelAI：英文 prompt 直接作为生图提示词，不再拼中文结构', () => {
  const settings = { image: { style: '中国水墨仙侠风' } };
  const state = { name: '萧听澜', location: '清虚门' };
  const tags =
    '1boy, solo, black hair, high ponytail, white hanfu, holding wooden sword, rainy courtyard, medium shot';
  const prompt = buildScenePrompt(settings, state, '整段叙事', {
    description: '萧听澜立于雨后庭院',
    tags: '凌厉、肃杀',
    prompt: tags
  });
  assert.equal(prompt, tags);
  assert.equal(prompt.includes('场景：'), false);

  const withEnglishStyle = buildScenePrompt(
    { image: { style: 'chinese ink wash painting' } },
    state,
    '整段叙事',
    { description: '庭院', tags: '', prompt: tags }
  );
  assert.equal(withEnglishStyle, `chinese ink wash painting, ${tags}`);
});
