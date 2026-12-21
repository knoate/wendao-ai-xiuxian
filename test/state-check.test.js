import test from 'node:test';
import assert from 'node:assert/strict';
import { detectStateIssues, hasTimePassage } from '../src/renderer/js/game/state-check.js';

function kinds(issues) {
  return issues.map((issue) => issue.kind).sort();
}

test('状态检测：普通叙事不误报', () => {
  const issues = detectStateIssues('他走进丹房，环顾四周，炉火尚温。', {}, {});
  assert.deepEqual(issues, []);
});

test('状态检测：时间流逝识别与普通场景区分', () => {
  assert.equal(hasTimePassage('接下来几日，你都在药圃忙碌。'), true);
  assert.equal(hasTimePassage('你走进丹房，环顾四周。'), false);
});

test('状态检测：第三方动作不误报为玩家状态变化', () => {
  const issues = detectStateIssues('他接过丹药，受了伤，又尝试安抚灵兽。', {}, {});
  assert.deepEqual(issues, []);
});

test('状态检测：时间流逝未同步', () => {
  const issues = detectStateIssues('接下来几日，你都在药圃里忙碌。', {}, {});
  assert.ok(kinds(issues).includes('time'));
  assert.deepEqual(
    detectStateIssues('接下来几日，你都在药圃里忙碌。', { timeAdvance: 3 }, {}),
    []
  );
});

test('状态检测：练习百艺但未提升熟练度', () => {
  const issues = detectStateIssues('你守在丹炉前反复控火，直到药液凝成。', {}, {});
  assert.ok(kinds(issues).includes('proficiency-alchemy'));
  assert.deepEqual(
    detectStateIssues('你守在丹炉前反复控火，直到药液凝成。', {
      proficiency: { alchemy: 2 }
    }),
    []
  );
});

test('状态检测：承诺与任务未写入状态', () => {
  const issues = detectStateIssues(
    '你与他约定三日后在药堂碰面，并接下了这桩任务。',
    {},
    {}
  );
  assert.ok(kinds(issues).includes('memory'));
  assert.ok(kinds(issues).includes('quest'));
});

test('状态检测：资源与物品变化未同步', () => {
  const issues = detectStateIssues('你花了三十枚灵石，得到一株凝露草。', {}, {});
  assert.ok(kinds(issues).includes('stones-loss'));
  assert.ok(kinds(issues).includes('items-gain'));
  assert.deepEqual(
    detectStateIssues('你花了三十枚灵石，得到一株凝露草。', {
      stones: -30,
      addItems: [{ id: 'spirit_herb', qty: 1 }]
    }),
    []
  );
});

test('状态检测：清点多件所得但缺少 addItems', () => {
  const narrative =
    '你掂了掂怀里的东西——十块灵石、一枚聚气丹、一枚烈焰指玉简。加上之前攒的，灵石一共五十二块了。';
  const issues = detectStateIssues(narrative, { stones: 10 }, {});
  assert.ok(kinds(issues).includes('items-gain'));
  assert.deepEqual(
    detectStateIssues(narrative, {
      stones: 10,
      addItems: [
        { id: 'qi_pill', qty: 1 },
        { id: 'flame_slip', qty: 1 }
      ]
    }),
    []
  );
});

test('状态检测：功法领悟与修为精进未同步', () => {
  const issues = detectStateIssues('你参悟了半日，终于领悟了这套剑诀，修为精进不少。', {}, {});
  assert.ok(kinds(issues).includes('skill'));
  assert.ok(kinds(issues).includes('exp'));
});

test('状态检测：受伤、灵力与交手未同步', () => {
  const issues = detectStateIssues('你被一掌击中，气血翻涌，灵力也几乎枯竭，对方随即攻了过来。', {}, {});
  assert.ok(kinds(issues).includes('hp'));
  assert.ok(kinds(issues).includes('spirit'));
  assert.ok(kinds(issues).includes('encounter'));
  assert.deepEqual(
    detectStateIssues('你被一掌击中，气血翻涌，灵力也几乎枯竭，对方随即攻了过来。', {
      hp: -15,
      spirit: -20,
      encounter: { tier: 1 }
    }),
    []
  );
});

test('状态检测：声望与因果变化未同步', () => {
  const issues = detectStateIssues('此事过后，你的名声大振，却也因果缠身。', {}, {});
  assert.ok(kinds(issues).includes('reputation'));
  assert.ok(kinds(issues).includes('karma'));
});

test('状态检测：状态块缺失与解析失败会高亮', () => {
  const missing = detectStateIssues('你花了十枚灵石。', {}, { hasStateBlock: false });
  assert.ok(kinds(missing).includes('state-missing'));
  assert.equal(missing[0].severity, 'error');

  const broken = detectStateIssues('你静静站着。', {}, { parseErrors: 1 });
  assert.ok(kinds(broken).includes('parse'));
  assert.equal(broken[0].severity, 'error');
});
