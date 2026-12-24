/**
 * 批量复制世界书条目到另一个方案：生成新的 id 与 bookId，其余字段原样保留。
 */
export function buildLoreCopies(entries, targetBookId, stamp = Date.now().toString(36)) {
  const target = String(targetBookId || '').trim();
  if (!target) return [];
  return (Array.isArray(entries) ? entries : [])
    .filter((entry) => entry && entry.id)
    .map((entry, index) => ({
      ...entry,
      id: `${target}_copy_${stamp}_${index}`,
      bookId: target
    }));
}

/**
 * 依据关键词匹配世界书条目，并按优先级与字数预算裁剪。
 */
export function matchLore(entries, text, { budget = 1500 } = {}) {
  const source = String(text || '');
  const scored = [];

  for (const entry of entries || []) {
    if (!entry || entry.enabled === false) continue;
    const keys = (entry.keys || []).filter(Boolean);
    const secondaries = (entry.secondaryKeys || []).filter(Boolean);
    let score = -1;
    let reason = '';

    if (entry.constant) {
      score = 1000 + (Number(entry.priority) || 0);
      reason = '常驻设定';
    } else if (keys.length) {
      const primary = keys.find((key) => source.includes(key));
      if (primary && (!secondaries.length || secondaries.some((key) => source.includes(key)))) {
        score = 100 + (Number(entry.priority) || 0);
        reason = `命中「${primary}」`;
      }
    } else if (secondaries.length) {
      const secondary = secondaries.find((key) => source.includes(key));
      if (secondary) {
        score = 50 + (Number(entry.priority) || 0);
        reason = `命中「${secondary}」`;
      }
    }

    if (score >= 0) scored.push({ entry, reason, score });
  }

  scored.sort((a, b) => b.score - a.score);

  const used = [];
  let total = 0;
  for (const item of scored) {
    const length = (item.entry.content || '').length + (item.entry.title || '').length;
    if (used.length > 0 && total + length > budget) continue;
    used.push(item);
    total += length;
  }
  return used;
}

export function loreText(matches) {
  return matches
    .map(({ entry }) => `【${entry.title || '设定'}】${entry.content || ''}`)
    .join('\n');
}

function toKeyList(value) {
  if (Array.isArray(value)) {
    return value.map((item) => String(item || '').trim()).filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(/[,，、]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function baseNameOf(fileName) {
  return String(fileName || '')
    .replace(/^.*[\\/]/, '')
    .replace(/\.[^.]+$/, '')
    .trim();
}

/**
 * 将 SillyTavern 世界书（World Info / character_book）转换为问道世界书条目。
 */
export function sillyTavernToLore(input, fileName = '') {
  let data = input;
  if (typeof data === 'string') {
    try {
      data = JSON.parse(data);
    } catch {
      throw new Error('文件不是合法 JSON');
    }
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('不是有效的 SillyTavern 世界书文件');
  }

  const embedded =
    data.character_book ||
    data.data?.character_book ||
    data.world_info ||
    data.worldInfo ||
    null;
  const book = embedded && typeof embedded === 'object' ? embedded : data;
  const rawEntries = book.entries ?? data.entries;
  let list = [];
  if (Array.isArray(rawEntries)) list = rawEntries;
  else if (rawEntries && typeof rawEntries === 'object') list = Object.values(rawEntries);
  if (!list.length) throw new Error('未找到世界书条目');

  const base = Date.now().toString(36);
  const entries = [];
  const seen = new Set();
  let skipped = 0;

  list.forEach((raw, index) => {
    if (!raw || typeof raw !== 'object') {
      skipped += 1;
      return;
    }
    if (raw.disable === true || raw.enabled === false || raw.disable === 'true') {
      skipped += 1;
      return;
    }
    const content = String(raw.content ?? raw.entry ?? raw.text ?? '').trim();
    if (!content) {
      skipped += 1;
      return;
    }
    const keys = toKeyList(raw.key ?? raw.keys ?? raw.keywords ?? raw.trigger);
    const secondaryKeys = toKeyList(
      raw.keysecondary ?? raw.secondary_keys ?? raw.secondaryKeys ?? raw.secondary_key
    );
    const title =
      String(raw.comment ?? raw.name ?? raw.title ?? keys[0] ?? `世界书条目 ${index + 1}`)
        .trim()
        .slice(0, 80) || `世界书条目 ${index + 1}`;
    const signature = `${title}\n${content}`;
    if (seen.has(signature)) {
      skipped += 1;
      return;
    }
    seen.add(signature);

    const directPriority = Number(raw.priority);
    const orderRaw = Number(raw.order ?? raw.insertion_order ?? raw.insertionOrder);
    const priority = Number.isFinite(directPriority)
      ? Math.max(0, Math.min(20, Math.round(directPriority)))
      : Number.isFinite(orderRaw)
        ? Math.max(0, Math.min(20, Math.round(orderRaw / 10)))
        : 5;

    entries.push({
      id: `st_lore_${base}_${entries.length}`,
      title,
      keys,
      secondaryKeys,
      content: content.slice(0, 6000),
      priority,
      constant: raw.constant === true || raw.constant === 'true',
      enabled: true
    });
  });

  if (!entries.length) throw new Error('没有可导入的启用条目');
  const title =
    String(book.name || data.name || baseNameOf(fileName) || 'SillyTavern 世界书')
      .trim()
      .slice(0, 60) || 'SillyTavern 世界书';
  return {
    entries,
    meta: { entryCount: entries.length, skipped, title, fileName }
  };
}
