import test from 'node:test';
import assert from 'node:assert/strict';
import { extractSpeakerNames, parseNarrative } from '../src/renderer/js/util/dialogue.js';

const players = { names: ['萧听澜', '陆青'], playerName: '萧听澜', characters: [] };

function speakers(text, options = players) {
  return parseNarrative(text, options)
    .filter((segment) => segment.type === 'dialogue')
    .map((segment) => `${segment.name}：${segment.text}`);
}

test('两人交替对白不会全归给同一个人', () => {
  const text = [
    '手指在袍子上抹了抹。',
    '',
    '“三层里头，你这纯度少见。练几年了？”少年问。',
    '',
    '“功法入门两年，前头练得慢，近半年才快起来。”萧听澜答。',
    '',
    '“嗯。”少年点点头。'
  ].join('\n');
  const result = speakers(text);
  assert.equal(result.length, 3);
  assert.match(result[0], /^少年：/);
  assert.match(result[1], /^萧听澜：/);
  assert.match(result[2], /^少年：/);
});

test('前置写法的说话人也能区分', () => {
  const text = [
    '少年抬眼看他：“练几年了？”',
    '萧听澜答：“两年。”',
    '陆青在旁笑道：“我作证。”'
  ].join('\n');
  const result = speakers(text);
  assert.ok(result.some((line) => line.startsWith('少年：')));
  assert.ok(result.some((line) => line.startsWith('萧听澜：')));
  assert.ok(result.some((line) => line.startsWith('陆青：')));
});

test('未登记的人名也能从“某某说道”里读出说话人', () => {
  const text = '“让开些。”周姓散修说道。\n\n“急什么。”李掌柜冷哼。';
  const result = speakers(text, { names: [], playerName: '', characters: [] });
  assert.ok(result.includes('周姓散修：让开些。'), result.join(' | '));
  assert.ok(result.includes('李掌柜：急什么。'), result.join(' | '));
});

test('动作词不会被误当成说话人', () => {
  const text = '“走吧。”他摇头道。\n\n“好。”她低声道。';
  const result = speakers(text, { names: [], playerName: '', characters: [] });
  assert.ok(!result.some((line) => line.startsWith('他摇：')), result.join(' | '));
  assert.ok(!result.some((line) => line.startsWith('点头：')), result.join(' | '));
  assert.ok(!result.some((line) => line.startsWith('低声：')), result.join(' | '));
});

test('连续空行分隔的同一人台词仍可继承', () => {
  const text = '少年道：“你先说。”\n\n“说完我再说。”';
  const result = speakers(text, { names: [], playerName: '', characters: [] });
  assert.equal(result.length, 2);
  assert.equal(result[0].startsWith('少年：'), true);
  assert.equal(result[1].startsWith('少年：'), true);
});

test('AI 显式标注【角色名】时以标记为准', () => {
  const text = [
    '孙执事往棚子外头一指，压低声音。',
    '【孙执事（冷笑）】「还有一句话。」',
    '',
    '【萧听澜】「师叔请讲。」'
  ].join('\n');
  const segments = parseNarrative(text, players);
  const dialogues = segments.filter((item) => item.type === 'dialogue');
  assert.equal(dialogues.length, 2);
  assert.equal(dialogues[0].name, '孙执事');
  assert.equal(dialogues[0].tag, '冷笑');
  assert.equal(dialogues[0].text, '还有一句话。');
  assert.equal(dialogues[1].name, '萧听澜');
  // 标记本身不应残留在旁白里
  assert.ok(!segments.some((item) => item.type === 'narration' && item.text.includes('【')));
});

test('标记优先于正文里的猜测线索', () => {
  const text = '孙执事叹了口气，转身看向别处。【赵师叔】「跟我来。」';
  const dialogues = parseNarrative(text, players).filter((item) => item.type === 'dialogue');
  assert.equal(dialogues.length, 1);
  assert.equal(dialogues[0].name, '赵师叔');
});

test('显式标注的说话人会被补录进人物名册', () => {
  const text = '【赵师叔】「跟我来。」\n【赵师叔】「别多问。」';
  const names = extractSpeakerNames(text);
  assert.ok(names.some((item) => item.name === '赵师叔' && item.count === 2));
});

test('只是被提及的对象不会抢走台词归属', () => {
  const text = [
    '赵师叔伸手把那两株拿过去，翻过来对着天光看，又把两株草并排搁在萧听澜面前的石板上。',
    '「金线蕨，赤须根。长在一个坡上，叶形差不离，药性差得远。」'
  ].join('\n\n');
  const dialogues = parseNarrative(text, { names: ['赵师叔'], playerName: '萧听澜' }).filter(
    (item) => item.type === 'dialogue'
  );
  assert.equal(dialogues.length, 1);
  assert.equal(dialogues[0].name, '赵师叔');
});

test('后一句只写「他」时沿用上一位说话人', () => {
  const text = [
    '赵师叔把两株草并排搁在萧听澜面前的石板上。',
    '「金线蕨，赤须根。这两样混了，一炉药就废。」',
    '他直起身，',
    '「你明日再来取药。」'
  ].join('\n\n');
  const dialogues = parseNarrative(text, { names: ['赵师叔'], playerName: '萧听澜' }).filter(
    (item) => item.type === 'dialogue'
  );
  assert.deepEqual(
    dialogues.map((item) => item.name),
    ['赵师叔', '赵师叔']
  );
});
