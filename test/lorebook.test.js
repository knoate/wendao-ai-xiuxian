import test from 'node:test';
import assert from 'node:assert/strict';
import { buildLoreCopies, matchLore, sillyTavernToLore } from '../src/renderer/js/game/lorebook.js';
import { BAIYI_LORE } from '../src/main/baiyi-lore.js';

const entries = [
  {
    id: 'a',
    title: '常驻',
    keys: [],
    secondaryKeys: [],
    content: '常驻设定',
    priority: 1,
    constant: true,
    enabled: true
  },
  {
    id: 'b',
    title: '青云镇',
    keys: ['青云镇'],
    secondaryKeys: ['破庙'],
    content: '青云镇破庙的设定',
    priority: 5,
    constant: false,
    enabled: true
  },
  {
    id: 'c',
    title: '禁用',
    keys: ['青云镇'],
    secondaryKeys: [],
    content: '不应出现',
    priority: 9,
    constant: false,
    enabled: false
  }
];

test('常驻条目总是命中', () => {
  const matched = matchLore(entries, '无关文本');
  assert.deepEqual(matched.map((item) => item.entry.id), ['a']);
});

test('主关键词与次级关键词需同时命中', () => {
  const onlyPrimary = matchLore(entries, '我走进青云镇');
  assert.deepEqual(onlyPrimary.map((item) => item.entry.id), ['a']);

  const both = matchLore(entries, '我走进青云镇的破庙');
  assert.deepEqual(both.map((item) => item.entry.id), ['a', 'b']);
});

test('导入 SillyTavern 世界书对象格式', () => {
  const { entries: imported, meta } = sillyTavernToLore(
    {
      name: '七玄门世界书',
      entries: {
        0: {
          key: ['七玄门', '山门'],
          keysecondary: ['禁地'],
          comment: '七玄门',
          content: '七玄门是镜州大派。',
          order: 100,
          constant: true
        },
        1: {
          keys: '黄枫谷,药园',
          content: '黄枫谷以灵药闻名。',
          order: 30
        },
        2: { key: ['废弃'], content: '', comment: '空条目' },
        3: { key: ['停用'], content: '不应导入', disable: true }
      }
    },
    '七玄门.json'
  );
  assert.equal(meta.title, '七玄门世界书');
  assert.equal(meta.entryCount, 2);
  assert.equal(meta.skipped, 2);
  assert.deepEqual(imported[0].keys, ['七玄门', '山门']);
  assert.deepEqual(imported[0].secondaryKeys, ['禁地']);
  assert.equal(imported[0].priority, 10);
  assert.equal(imported[0].constant, true);
  assert.deepEqual(imported[1].keys, ['黄枫谷', '药园']);
  assert.equal(imported[1].priority, 3);
  assert.ok(imported[0].id.startsWith('st_lore_'));
});

test('导入 SillyTavern character_book 数组格式', () => {
  const { entries: imported, meta } = sillyTavernToLore({
    data: {
      name: '韩立',
      character_book: {
        name: '凡人世界',
        entries: [
          { keys: ['小瓶'], content: '神秘小瓶可催熟灵药。', insertion_order: 50 },
          { keys: ['掌天瓶'], content: '小瓶的真正来历。', enabled: false },
          { keys: ['墨大夫'], content: '墨大夫心怀鬼胎。', constant: false }
        ]
      }
    }
  });
  assert.equal(meta.title, '凡人世界');
  assert.equal(imported.length, 2);
  assert.equal(imported[0].priority, 5);
  assert.equal(imported[1].title, '墨大夫');
});

test('无效世界书文件会报错', () => {
  assert.throws(() => sillyTavernToLore({ foo: 'bar' }), /未找到世界书条目/);
  assert.throws(() => sillyTavernToLore('not json'), /不是合法 JSON/);
});

test('预算裁剪仍优先保留常驻条目', () => {
  const large = [
    { ...entries[0], content: 'x'.repeat(2000) },
    { ...entries[1], content: 'y'.repeat(100), keys: ['青云镇'], secondaryKeys: [] }
  ];
  const matched = matchLore(large, '青云镇', { budget: 500 });
  assert.deepEqual(matched.map((item) => item.entry.id), ['a']);
});

test('内置百艺知识书条目完整且关键词可命中', () => {
  assert.equal(BAIYI_LORE.length, 26);
  const ids = new Set(BAIYI_LORE.map((entry) => entry.id));
  assert.equal(ids.size, BAIYI_LORE.length);
  for (const entry of BAIYI_LORE) {
    assert.ok(entry.content.length > 0 && entry.content.length <= 1450);
  }
  const art = matchLore(BAIYI_LORE, '炼丹与丹方', { budget: 1500 });
  assert.ok(art.some(({ entry }) => entry.title.includes('炼丹')));
  const sect = matchLore(BAIYI_LORE, '铸痕门', { budget: 1500 });
  assert.ok(sect.some(({ entry }) => entry.title.includes('铸痕门')));
});

test('批量复制世界书条目：换新 id 与目标方案，内容原样保留', () => {
  const source = [
    { id: 'a', bookId: 'default', title: '黄枫谷', keys: ['黄枫谷'], content: '正文', priority: 7, constant: true },
    { id: 'b', bookId: 'default', title: '掩月宗', keys: [], content: '正文2', enabled: false }
  ];
  const copies = buildLoreCopies(source, 'book_x', 'stamp1');
  assert.equal(copies.length, 2);
  assert.deepEqual(
    copies.map((entry) => entry.id),
    ['book_x_copy_stamp1_0', 'book_x_copy_stamp1_1']
  );
  for (const copy of copies) assert.equal(copy.bookId, 'book_x');
  assert.equal(copies[0].title, '黄枫谷');
  assert.deepEqual(copies[0].keys, ['黄枫谷']);
  assert.equal(copies[0].constant, true);
  assert.equal(copies[1].enabled, false);
  // 原条目不被改写
  assert.equal(source[0].id, 'a');
  assert.equal(source[0].bookId, 'default');
  assert.deepEqual(buildLoreCopies([], 'book_x'), []);
  assert.deepEqual(buildLoreCopies(source, ''), []);
});
