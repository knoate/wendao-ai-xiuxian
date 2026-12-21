import test from 'node:test';
import assert from 'node:assert/strict';
import {
  splitResponse,
  parseStateDelta,
  extractChoices,
  parseChoiceList,
  mergeStateDelta,
  needsResourceSupplement
} from '../src/renderer/js/game/protocol.js';

test('splitResponse 分离叙事与状态块', () => {
  const result = splitResponse('山雨欲来。\n\n<state>{"exp":12}</state>');
  assert.equal(result.narrative, '山雨欲来。');
  assert.equal(result.rawState, '{"exp":12}');
  assert.equal(result.hadStateBlock, true);
});

test('splitResponse 无状态块', () => {
  const result = splitResponse('只有正文。');
  assert.equal(result.narrative, '只有正文。');
  assert.equal(result.rawState, null);
  assert.equal(result.hadStateBlock, false);
});

test('splitResponse 清理梦鲸思客 XML 包装并提取状态块', () => {
  const text = [
    '<dream_scene><date>第 1 年 1 月 1 日</date><time>早上</time></dream_scene>',
    '<dream_plot>',
    '<dream_body>',
    '你推门而入，山风灌了满室。',
    '</dream_body>',
    '<dream_after_format><state>{"exp":5}</state></dream_after_format>',
    '</dream_plot>'
  ].join('\n');
  const result = splitResponse(text);
  assert.equal(result.narrative, '你推门而入，山风灌了满室。');
  assert.equal(result.rawState, '{"exp":5}');
  assert.equal(result.hadStateBlock, true);
  assert.ok(!result.narrative.includes('dream_'));
  assert.ok(!result.narrative.includes('<date>'));
});

test('splitResponse 无状态块时也剥离 XML 包装与信息栏', () => {
  const text =
    '<dream_scene><location>青云镇</location></dream_scene>\n<dream_plot><dream_body>雨声渐急。<br>你按住剑柄。</dream_body></dream_plot>';
  const result = splitResponse(text);
  assert.equal(result.narrative, '雨声渐急。\n你按住剑柄。');
  assert.equal(result.rawState, null);
  assert.equal(result.hadStateBlock, false);
});

test('剧情提到灵石增减但状态块漏写时会触发补全', () => {
  assert.equal(needsResourceSupplement('你接过灵石收入怀中。', {}), true);
  assert.equal(needsResourceSupplement('你花去十块灵石，买下符箓。', {}), true);
  assert.equal(needsResourceSupplement('你接过灵石收入怀中。', { stones: 3 }), false);
  assert.equal(needsResourceSupplement('你采得凝露草三株。', {}), true);
  assert.equal(needsResourceSupplement('你采得凝露草三株。', { addItems: [{ id: 'spirit_herb' }] }), false);
  assert.equal(needsResourceSupplement('他谈及灵石的价值。', {}), false);
});

test('清点式列举多件所得时也会触发物品补全', () => {
  const narrative =
    '你揣着玉简出了藏经阁，站在台阶上掂了掂怀里的东西——十块灵石、一枚聚气丹、一枚烈焰指玉简。加上之前攒的，灵石一共五十二块了。';
  assert.equal(needsResourceSupplement(narrative, { stones: 10 }), true);
  assert.equal(
    needsResourceSupplement(narrative, {
      stones: 10,
      addItems: [
        { id: 'qi_pill', qty: 1 },
        { id: 'flame_slip', qty: 1 }
      ]
    }),
    false
  );
});

test('补全增量不会覆盖模型已写的字段', () => {
  const target = { stones: 5, addItems: [{ id: 'a', qty: 1 }] };
  mergeStateDelta(target, {
    stones: 99,
    exp: 30,
    addItems: [{ id: 'a', qty: 2 }, { id: 'b', qty: 1 }],
    skills: ['新功法']
  });
  assert.equal(target.stones, 5);
  assert.equal(target.exp, 30);
  assert.deepEqual(
    target.addItems.map((item) => item.id),
    ['a', 'b']
  );
  assert.deepEqual(target.skills, ['新功法']);
});

test('parseStateDelta 解析合法增量', () => {
  const { delta, errors } = parseStateDelta(
    '{"hp":-12,"spirit":8,"exp":30,"stones":5,"attrs":{"wit":1},"addItems":[{"id":"heal_pill","qty":2}],"karma":["欠李四一份人情"],"timeAdvance":2,"summary":"雨夜入镇"}'
  );
  assert.deepEqual(errors, []);
  assert.equal(delta.hp, -12);
  assert.equal(delta.exp, 30);
  assert.equal(delta.attrs.wit, 1);
  assert.deepEqual(delta.addItems, [{ id: 'heal_pill', qty: 2 }]);
  assert.deepEqual(delta.karma, ['欠李四一份人情']);
  assert.equal(delta.timeAdvance, 2);
  assert.equal(delta.summary, '雨夜入镇');
});

test('parseStateDelta 解析并限制时辰推进', () => {
  const { delta } = parseStateDelta('{"timeHours":8}');
  assert.equal(delta.timeHours, 8);

  const clamped = parseStateDelta('{"timeHours":99}');
  assert.equal(clamped.delta.timeHours, 24);
  assert.ok(clamped.warnings.some((text) => text.includes('timeHours')));
});

test('parseStateDelta 拒绝坏 JSON 并忽略未知字段/物品', () => {
  const bad = parseStateDelta('{oops}');
  assert.equal(bad.errors.length, 1);
  assert.deepEqual(bad.delta, {});

  const { delta, warnings } = parseStateDelta('{"unknown":1,"addItems":["不存在之物"]}');
  assert.equal(delta.unknown, undefined);
  assert.equal(delta.addItems, undefined);
  assert.equal(warnings.length, 2);
});

test('parseStateDelta 限制超大数值与属性增量', () => {
  const { delta } = parseStateDelta('{"hp":99999,"attrs":{"str":50}}');
  assert.equal(delta.hp, 600);
  assert.equal(delta.attrs.str, 5);
});

test('parseStateDelta 支持代码围栏', () => {
  const { delta, errors } = parseStateDelta('```json\n{"exp":5}\n```');
  assert.deepEqual(errors, []);
  assert.equal(delta.exp, 5);
});

test('parseStateDelta 解析并约束舆图增量', () => {  const { delta, errors } = parseStateDelta(
    JSON.stringify({
      mapAdd: [
        { name: '听雨亭', type: 'town', danger: 9, links: ['青云镇'], x: 120, y: -5 },
        { name: '', type: 'town' },
        { name: '无类型之地', type: 'unknown' }
      ],
      mapUpdate: [
        { target: '青云镇', name: '青云旧镇', desc: '残破', danger: 3, status: 'ruined' },
        { target: '', status: 'normal' },
        { target: '落霞谷', status: '乱写' }
      ],
      mapDiscover: ['落霞谷', '', 3]
    })
  );

  assert.deepEqual(errors, []);
  assert.equal(delta.mapAdd.length, 2);
  assert.equal(delta.mapAdd[0].danger, 5);
  assert.equal(delta.mapAdd[0].x, 100);
  assert.equal(delta.mapAdd[0].y, 0);
  assert.equal(delta.mapAdd[1].type, 'wilds');
  assert.equal(delta.mapUpdate.length, 1);
  assert.equal(delta.mapUpdate[0].name, '青云旧镇');
  assert.equal(delta.mapUpdate[0].status, 'ruined');
  assert.deepEqual(delta.mapDiscover, ['落霞谷']);
});

test('parseStateDelta 解析 AI 技能定义并裁剪越界值', () => {
  const { delta, warnings } = parseStateDelta(
    JSON.stringify({
      skillDefs: [
        {
          name: '业火红莲',
          element: 'fire',
          cost: 99,
          power: 99,
          desc: '业火凝莲。',
          effect: { preset: 'bloom', projectile: 'orb', color: '#ff6b3d' }
        },
        { name: '火球术', element: 'fire', cost: 10, power: 10 },
        {
          name: '寒江引',
          element: 'water',
          cost: 1,
          power: 1,
          effect: { preset: 'bad', projectile: 'bad', color: 'red' }
        }
      ]
    })
  );

  assert.ok(warnings.some((text) => text.includes('技能定义')));
  assert.equal(delta.skillDefs.length, 2);
  assert.equal(delta.skillDefs[0].active.cost, 30);
  assert.equal(delta.skillDefs[0].active.power, 40);
  assert.equal(delta.skillDefs[0].effect.preset, 'bloom');
  assert.equal(delta.skillDefs[0].effect.color, '#ff6b3d');
  assert.equal(delta.skillDefs[1].effect.preset, 'beam');
  assert.equal(delta.skillDefs[1].effect.projectile, 'orb');
  assert.equal(delta.skillDefs[1].effect.color, '#6fb7d8');
});

test('parseStateDelta 解析道路变化与剧情位移', () => {
  const { delta } = parseStateDelta(
    JSON.stringify({
      mapUpdate: [
        { target: '青牛镇', links: ['黑风寨', ''], unlink: ['七玄门'] },
        { target: '落霞谷', status: 'ruined' }
      ],
      mapMove: '古修洞府'
    })
  );
  assert.deepEqual(delta.mapUpdate[0].links, ['黑风寨']);
  assert.deepEqual(delta.mapUpdate[0].unlink, ['七玄门']);
  assert.equal(delta.mapMove, '古修洞府');
});

test('parseStateDelta 解析功法与被动技能定义', () => {
  const { delta } = parseStateDelta(
    JSON.stringify({
      skillDefs: [
        { kind: 'art', name: '长春功', element: 'wood', desc: '养生心法', passive: { hp: 999, spirit: 20 } },
        { kind: 'passive', name: '铁骨诀', element: 'earth', desc: '护体', passive: { def: 4 } },
        { kind: 'passive', name: '无根之术', element: 'light', desc: '无加成', passive: {} },
        { kind: 'art', name: '火球术', passive: { atk: 1 } }
      ]
    })
  );
  assert.equal(delta.skillDefs.length, 2);
  assert.equal(delta.skillDefs[0].category, 'art');
  assert.equal(delta.skillDefs[0].passive.hp, 80);
  assert.equal(delta.skillDefs[0].passive.spirit, 20);
  assert.equal(delta.skillDefs[1].passive.def, 4);
  assert.equal(delta.skillDefs[1].active, undefined);
});

test('parseStateDelta 解析剧情遭遇并约束档位', () => {
  const { delta } = parseStateDelta(
    JSON.stringify({
      encounter: { name: ' 灰背妖狼 ', tier: 9, desc: '林中扑出的妖兽' }
    })
  );
  assert.equal(delta.encounter.name, '灰背妖狼');
  assert.equal(delta.encounter.tier, 3);
  assert.equal(delta.encounter.desc, '林中扑出的妖兽');

  const simple = parseStateDelta(JSON.stringify({ encounter: '黑衣人' }));
  assert.equal(simple.delta.encounter.name, '黑衣人');
  assert.equal(simple.delta.encounter.tier, 0);
});

test('parseStateDelta 解析群敌遭遇并去重限数', () => {
  const { delta } = parseStateDelta(
    JSON.stringify({
      encounter: {
        name: '赤背狼王',
        tier: 1,
        desc: '狼群围了上来',
        enemies: [
          { name: '灰背妖狼', tier: 0 },
          '赤背狼王',
          { name: '灰背妖狼' },
          { name: '瘦狼', tier: 9 },
          { name: '独眼狼' }
        ]
      }
    })
  );
  assert.equal(delta.encounter.name, '赤背狼王');
  assert.deepEqual(
    delta.encounter.enemies.map((enemy) => enemy.name),
    ['灰背妖狼', '瘦狼']
  );
  assert.equal(delta.encounter.enemies[1].tier, 3);
});

test('extractChoices 解析抉择选项', () => {
  const result = extractChoices('雨声渐急。\n\n【抉择】1. 起身查看 2. 继续参悟 3. 躲到神像后');
  assert.equal(result.body, '雨声渐急。');
  assert.deepEqual(result.choices, ['起身查看', '继续参悟', '躲到神像后']);
});

test('extractChoices 多行与甲乙丙格式', () => {
  const result = extractChoices('你该如何？\n【抉择】\n甲、拔剑\n乙、退走');
  assert.equal(result.body, '你该如何？');
  assert.deepEqual(result.choices, ['拔剑', '退走']);
});

test('parseStateDelta 解析长期记忆与勾销关键词', () => {
  const { delta } = parseStateDelta(
    JSON.stringify({
      memoryAdd: [
        { kind: 'event', text: '  拜入七玄门  ' },
        { kind: 'promise', text: '替墨大夫寻药' },
        { kind: 'unknown', text: '忽略' },
        { kind: 'clue', text: '不应进入' }
      ],
      memoryResolve: ['寻药', '', 3, '黑泥']
    })
  );
  assert.deepEqual(delta.memoryAdd, [
    { kind: 'event', text: '拜入七玄门' },
    { kind: 'promise', text: '替墨大夫寻药' }
  ]);
  assert.deepEqual(delta.memoryResolve, ['寻药', '黑泥']);
});

test('parseStateDelta 解析人物档案并约束非法字段', () => {
  const { delta } = parseStateDelta(
    JSON.stringify({
      npcs: [
        {
          name: ' 韩立 ',
          gender: '男',
          age: 22.6,
          realm: '炼气四层',
          identity: '七玄门弟子',
          faction: '七玄门',
          location: '铁岩山',
          personality: '谨慎',
          appearance: '相貌平平',
          relationship: '友善',
          affinity: 120,
          note: '同门师兄'
        },
        { name: '墨大夫', gender: '妖', age: -5, relation: '亲近', affinity: -120 },
        { name: '路人', relationship: '乱写' },
        { name: '' },
        { name: '第五人' }
      ]
    })
  );
  assert.equal(delta.npcs.length, 3);
  const han = delta.npcs[0];
  assert.equal(han.name, '韩立');
  assert.equal(han.age, 23);
  assert.equal(han.relationship, '友善');
  assert.equal(han.affinity, 100);
  assert.equal(han.identity, '七玄门弟子');
  const mo = delta.npcs[1];
  assert.equal(mo.gender, undefined);
  assert.equal(mo.age, undefined);
  assert.equal(mo.relationship, '亲近');
  assert.equal(mo.affinity, -100);
  assert.equal(delta.npcs[2].relationship, undefined);
  assert.equal(delta.npcs[2].affinity, undefined);
});

test('行动选项兼容编号、中文序号、项目符号与 JSON', () => {
  assert.deepEqual(parseChoiceList('1. 上前见礼\n2. 绕道而行\n3. 静观其变'), [
    '上前见礼',
    '绕道而行',
    '静观其变'
  ]);
  assert.deepEqual(parseChoiceList('一、上前见礼\n二、绕道而行'), ['上前见礼', '绕道而行']);
  assert.deepEqual(parseChoiceList('- 上前见礼\n- 绕道而行'), ['上前见礼', '绕道而行']);
  assert.deepEqual(parseChoiceList('{"choices":["上前见礼","绕道而行"]}'), [
    '上前见礼',
    '绕道而行'
  ]);
  assert.deepEqual(parseChoiceList('选项如下：\n1）上前见礼\n2）绕道而行'), [
    '上前见礼',
    '绕道而行'
  ]);
});

test('状态块之后的行动选项也能单独提取', () => {
  const result = splitResponse('正文。\n<state>{}</state>\n【抉择】1. 上前 2. 后退');
  assert.equal(result.narrative, '正文。');
  assert.deepEqual(extractChoices(result.trailing).choices, ['上前', '后退']);
});

test('parseStateDelta 解析地点内部小地点 placeAdd', () => {
  const { delta, errors } = parseStateDelta(
    JSON.stringify({
      placeAdd: [
        {
          node: '黄枫谷',
          places: [
            { name: '藏经阁', type: 'library', desc: '典籍与功法玉简。' },
            { name: '', type: 'unknown' }
          ]
        }
      ]
    })
  );

  assert.deepEqual(errors, []);
  assert.equal(delta.placeAdd.length, 1);
  assert.equal(delta.placeAdd[0].node, '黄枫谷');
  assert.equal(delta.placeAdd[0].places.length, 1);
  assert.equal(delta.placeAdd[0].places[0].name, '藏经阁');
  assert.equal(delta.placeAdd[0].places[0].type, 'library');
});
