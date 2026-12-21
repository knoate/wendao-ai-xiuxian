import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_BOOK_ID,
  filterLoreByBook,
  normalizeBookId,
  normalizeBookState,
  normalizeLoreEntry,
  uniqueBookName
} from '../src/main/lore-books.js';

test('缺省或非法 bookId 归入默认方案', () => {
  assert.equal(normalizeBookId(undefined), DEFAULT_BOOK_ID);
  assert.equal(normalizeBookId('  '), DEFAULT_BOOK_ID);
  assert.equal(normalizeBookId('book_a'), 'book_a');
  assert.equal(normalizeLoreEntry({ id: 'x', title: '旧条目' }).bookId, DEFAULT_BOOK_ID);
  assert.equal(normalizeLoreEntry({ id: 'x', bookId: 'book_a' }).bookId, 'book_a');
});

test('方案状态始终包含默认方案，非法 activeId 回退', () => {
  const empty = normalizeBookState({});
  assert.equal(empty.activeId, DEFAULT_BOOK_ID);
  assert.equal(empty.books.length, 1);
  assert.equal(empty.books[0].id, DEFAULT_BOOK_ID);

  const state = normalizeBookState({
    activeId: 'missing',
    books: [
      { id: 'book_a', name: '凡人修仙传' },
      { id: 'book_a', name: '重复方案' },
      { name: '无名方案' }
    ]
  });
  assert.equal(state.activeId, DEFAULT_BOOK_ID);
  assert.deepEqual(
    state.books.map((book) => book.id),
    [DEFAULT_BOOK_ID, 'book_a']
  );
  assert.equal(state.books[1].name, '凡人修仙传');

  const active = normalizeBookState({ activeId: 'book_a', books: [{ id: 'book_a', name: 'A' }] });
  assert.equal(active.activeId, 'book_a');
});

test('新建方案重名时自动加序号，重命名排除自身', () => {
  const books = [
    { id: 'default', name: '默认方案' },
    { id: 'book_a', name: '凡人修仙传' }
  ];
  assert.equal(uniqueBookName(books, '凡人修仙传'), '凡人修仙传 (2)');
  assert.equal(uniqueBookName(books, '新世界'), '新世界');
  assert.equal(uniqueBookName(books, '凡人修仙传', 'book_a'), '凡人修仙传');
  assert.equal(uniqueBookName(books, '  '), '新方案');
});

test('按方案筛选条目，只返回当前方案', () => {
  const entries = [
    { id: 'a', title: '默认条目' },
    { id: 'b', title: '方案一条目', bookId: 'book_a' },
    { id: 'c', title: '方案二条目', bookId: 'book_b' }
  ];
  assert.deepEqual(
    filterLoreByBook(entries, 'book_a').map((entry) => entry.id),
    ['b']
  );
  assert.deepEqual(
    filterLoreByBook(entries, DEFAULT_BOOK_ID).map((entry) => entry.id),
    ['a']
  );
  assert.equal(filterLoreByBook(entries, undefined).length, 1);
});
