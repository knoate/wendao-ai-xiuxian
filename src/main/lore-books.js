/**
 * 世界书方案（多套世界书）的纯数据处理，便于独立测试。
 */
export const DEFAULT_BOOK_ID = 'default';

export function createDefaultBook() {
  return { id: DEFAULT_BOOK_ID, name: '默认方案', createdAt: new Date().toISOString() };
}

export function normalizeBookId(value) {
  const id = typeof value === 'string' ? value.trim() : '';
  return id || DEFAULT_BOOK_ID;
}

export function normalizeBookState(raw) {
  const source = Array.isArray(raw?.books) ? raw.books : [];
  const books = [];
  const seen = new Set();
  for (const item of source) {
    if (!item || typeof item !== 'object') continue;
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id || seen.has(id)) continue;
    seen.add(id);
    books.push({
      id,
      name: String(item.name || '').trim() || `方案 ${books.length + 1}`,
      createdAt: item.createdAt || new Date().toISOString()
    });
  }
  const defaultIndex = books.findIndex((book) => book.id === DEFAULT_BOOK_ID);
  if (defaultIndex < 0) books.unshift(createDefaultBook());
  else if (defaultIndex > 0) books.unshift(books.splice(defaultIndex, 1)[0]);
  const activeId = books.some((book) => book.id === raw?.activeId) ? raw.activeId : DEFAULT_BOOK_ID;
  return { activeId, books };
}

export function uniqueBookName(books, desired, excludeId = '') {
  const base = String(desired || '').trim() || '新方案';
  const taken = new Set(
    (books || []).filter((book) => book.id !== excludeId).map((book) => book.name)
  );
  if (!taken.has(base)) return base;
  let index = 2;
  while (taken.has(`${base} (${index})`)) index += 1;
  return `${base} (${index})`;
}

export function normalizeLoreEntry(entry) {
  if (!entry || typeof entry !== 'object') return entry;
  return { ...entry, bookId: normalizeBookId(entry.bookId) };
}

export function filterLoreByBook(entries, bookId) {
  const target = normalizeBookId(bookId);
  return (entries || []).filter((entry) => normalizeBookId(entry?.bookId) === target);
}
