import test from 'node:test';
import assert from 'node:assert/strict';
import { parseNarrative, extractSpeakerNames } from '../src/renderer/js/util/dialogue.js';
import { paragraphHtml } from '../src/renderer/js/util/dom.js';

test('对话解析：纯旁白保持为旁白', () => {
  const segments = parseNarrative('夜色沉沉，山风穿林而过。\n\n你推门而入。');
  assert.equal(segments.length, 1);
  assert.equal(segments[0].type, 'narration');
  assert.match(segments[0].text, /夜色沉沉/);
  assert.match(segments[0].text, /你推门而入/);
});

test('对话解析：角色名（神态）：「台词」生成角色卡片', () => {
  const segments = parseNarrative('陈松（平静）：「你来了。」', { names: ['陈松'] });
  assert.deepEqual(segments, [
    { type: 'dialogue', name: '陈松', tag: '平静', text: '你来了。' }
  ]);
});

test('对话解析：角色名 + 冒号生成角色卡片', () => {
  const segments = parseNarrative('陈松：“坐吧。”', { names: ['陈松'] });
  assert.deepEqual(segments, [{ type: 'dialogue', name: '陈松', tag: '', text: '坐吧。' }]);
});

test('对话解析：旁白夹台词时拆成旁白与卡片', () => {
  const segments = parseNarrative(
    '他扒了口粥，陈松说：“你哪来的？”随后放下碗。',
    { names: ['陈松'] }
  );
  assert.equal(segments.length, 3);
  assert.equal(segments[0].type, 'narration');
  assert.match(segments[0].text, /扒了口粥/);
  assert.deepEqual(segments[1], {
    type: 'dialogue',
    name: '陈松',
    tag: '',
    text: '你哪来的？'
  });
  assert.equal(segments[2].type, 'narration');
  assert.match(segments[2].text, /放下碗/);
});

test('对话解析：台词后置归属与神态标签', () => {
  const segments = parseNarrative('“你来了。”陈松淡淡道。', { names: ['陈松'] });
  assert.deepEqual(segments, [{ type: 'dialogue', name: '陈松', tag: '', text: '你来了。' }]);

  const tagged = parseNarrative('陈松抬头。“你来了。”（冷笑）', { names: ['陈松'] });
  assert.equal(tagged.length, 2);
  assert.equal(tagged[0].type, 'narration');
  assert.deepEqual(tagged[1], {
    type: 'dialogue',
    name: '陈松',
    tag: '冷笑',
    text: '你来了。'
  });
});

test('对话解析：无名引号内容留在旁白中', () => {
  const segments = parseNarrative('他写下“剑修”二字，随即沉默。');
  assert.equal(segments.length, 1);
  assert.equal(segments[0].type, 'narration');
  assert.equal(segments[0].text, '他写下“剑修”二字，随即沉默。');
});

test('对话解析：动作说明不会被误当作神态标签', () => {
  const segments = parseNarrative('陈松（他扒了口粥）：“你来了。”', { names: ['陈松'] });
  const dialogue = segments.find((segment) => segment.type === 'dialogue');
  assert.ok(dialogue);
  assert.equal(dialogue.name, '陈松');
  assert.equal(dialogue.tag, '');
});

test('对话解析：下一行角色名不会误归属到上一句台词', () => {
  const segments = parseNarrative(
    '陈松（平静）：「你来了。」\n\n他扒了口粥：“你哪来的？”\n\n韩立（冷笑）：「你也配？」',
    { names: ['陈松', '韩立'] }
  );
  const dialogues = segments.filter((segment) => segment.type === 'dialogue');
  assert.deepEqual(
    dialogues.map((segment) => [segment.name, segment.tag, segment.text]),
    [
      ['陈松', '平静', '你来了。'],
      ['陈松', '', '你哪来的？'],
      ['韩立', '冷笑', '你也配？']
    ]
  );
});

test('对话解析：已知人物带动作前缀仍能识别', () => {
  const segments = parseNarrative('中年执事头也不抬：“周师兄，领了东西就请回。”', {
    names: ['中年执事']
  });
  const dialogue = segments.find((segment) => segment.type === 'dialogue');
  assert.ok(dialogue);
  assert.equal(dialogue.name, '中年执事');
});

test('对话解析：动作描写不会被当成角色名', () => {
  const text = [
    '看堂的老执事眯着眼拨算盘，头也不抬："青签无贡献，白签起记。自己挑，挑中了来我这里画押。"',
    '你正看着，身旁凑过来个圆脸弟子，凑趣道："师弟面生，新入门的吧？听我一句劝。"',
    '老执事头也不抬地哼了一声："肥是肥，伺候一个月炉火，火候错一分要挨骂，自己掂量。"'
  ].join('\n\n');
  const segments = parseNarrative(text, { names: ['中年执事', '陈松'] });
  assert.equal(segments.filter((segment) => segment.type === 'dialogue').length, 0);
  const joined = segments.map((segment) => segment.text).join('');
  assert.match(joined, /头也不抬/);
  assert.match(joined, /凑趣道/);
});

test('说话人提取：只收录可靠的角色名，过滤动作与泛称', () => {
  const names = extractSpeakerNames(
    [
      '周崇文（笑）：「这位师弟面生得很。」',
      '韩执事（平淡）：「什么灵根？」',
      '周崇文（平静）：「往后多走动。」',
      '头也不抬（冷笑）：「少来套近乎。」',
      '凑趣（笑）：「师弟面生。」',
      '来人（笑）：「韩执事，药堂催方子。」'
    ].join('\n\n')
  );
  assert.deepEqual(
    names.map((entry) => [entry.name, entry.count]),
    [
      ['周崇文', 2],
      ['韩执事', 1]
    ]
  );
});

test('说话人提取：识别台词中的自报姓名', () => {
  const names = extractSpeakerNames('“周崇文，东峰的。上回托人问候，没想今日在此遇上。”');
  assert.deepEqual(names, [{ name: '周崇文', count: 1 }]);
});

test('说话人提取：不会把门派或地点当成人物', () => {
  const names = extractSpeakerNames(
    '“我是青云门弟子。”\n\n“在下东峰执事。”\n\n“我是青云门弟子。”'
  );
  assert.equal(names.some((entry) => entry.name === '青云门'), false);
  assert.equal(names.some((entry) => entry.name === '东峰'), false);
});

test('对话解析：兽宠不会被当成说话人，少女台词归给少女', () => {
  const text = [
    '那少女没敢跟进来，只在洞口探着半个脑袋，手里还紧紧攥着那只灵猫。小黑倒是胆子大些，从她怀里跳下来，贴着地面嗅了嗅。',
    '少女的声音又响了起来，细细弱弱的，像是从很远的地方飘来。她缩在树洞最里面，抱着膝盖，那张脸在黑暗里模糊不清。',
    '“师兄……”',
    '“我……我还以为你走了。”'
  ].join('\n\n');
  const segments = parseNarrative(text, {
    characters: [
      { name: '小黑', kind: 'beast' },
      { name: '陈松', kind: 'npc', gender: '男' }
    ]
  });
  const dialogues = segments.filter((segment) => segment.type === 'dialogue');
  assert.equal(dialogues.length, 2);
  assert.deepEqual(
    dialogues.map((segment) => segment.name),
    ['少女', '少女']
  );
});

test('对话解析：台词自报姓名优先于上下文推测', () => {
  const segments = parseNarrative(
    '少女的声音又响了起来。她抬起头，眼里还挂着泪。\n\n“我……我叫阿枣……”',
    { characters: [{ name: '小黑', kind: 'beast' }] }
  );
  const dialogue = segments.find((segment) => segment.type === 'dialogue');
  assert.ok(dialogue);
  assert.equal(dialogue.name, '阿枣');
});

test('对话解析：她/他 与已知性别冲突时不套用上一个人', () => {
  const segments = parseNarrative('陈松收剑入鞘。她抬起头。\n\n“师叔，我们走么？”', {
    characters: [{ name: '陈松', kind: 'npc', gender: '男' }]
  });
  const dialogue = segments.find((segment) => segment.type === 'dialogue');
  assert.equal(dialogue, undefined);
  assert.match(segments.map((segment) => segment.text).join(''), /师叔/);
});

test('对话解析：描述型说话人比先前提到的人更新时，归给描述', () => {
  const segments = parseNarrative('苏叶收了剑，少女抬头看他。\n\n“师兄，我饿了。”', {
    characters: [{ name: '苏叶', kind: 'npc', gender: '女' }]
  });
  const dialogue = segments.find((segment) => segment.type === 'dialogue');
  assert.equal(dialogue.name, '少女');
});

test('对话解析：显式写出兽宠名字时仍可生成对话', () => {
  const segments = parseNarrative('小黑（喵）：“饿了。”', {
    characters: [{ name: '小黑', kind: 'beast' }]
  });
  assert.deepEqual(segments, [{ type: 'dialogue', name: '小黑', tag: '喵', text: '饿了。' }]);
});

test('对话解析：台词后面的「少女的声音」能确定说话人，主角台词归主角', () => {
  const text = [
    '你摇了摇头，将那念头甩出脑海。',
    '“师兄……”',
    '少女的声音又响了起来，细细弱弱的，像是从很远的地方飘来。她缩在树洞最里面，抱着膝盖。',
    '“我……我叫阿枣……”'
  ].join('\n\n');
  const segments = parseNarrative(text, {
    characters: [{ name: '小黑', kind: 'beast' }],
    playerName: '苏叶'
  });
  assert.deepEqual(
    segments
      .filter((segment) => segment.type === 'dialogue')
      .map((segment) => segment.name),
    ['少女', '阿枣']
  );

  const player = parseNarrative('你没好气地瞪了她一眼。\n\n“闭嘴。”', {
    characters: [{ name: '小黑', kind: 'beast' }],
    playerName: '苏叶'
  });
  const playerLine = player.find((segment) => segment.type === 'dialogue');
  assert.equal(playerLine.name, '苏叶');
});

test('对话解析：台词内容会被转义，避免 HTML 注入', () => {
  const segments = parseNarrative('陈松：“<img src=x onerror=alert(1)>”', { names: ['陈松'] });
  assert.equal(segments.length, 1);
  assert.equal(segments[0].type, 'dialogue');
  assert.equal(segments[0].text, '<img src=x onerror=alert(1)>');
  const html = paragraphHtml(segments[0].text);
  assert.ok(html.includes('&lt;img'));
  assert.ok(!html.includes('<img'));
});
