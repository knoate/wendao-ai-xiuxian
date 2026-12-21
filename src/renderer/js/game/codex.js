import { uid } from '../util/id.js';
import { clampInt } from '../util/clamp.js';
import { EQUIP_QUALITIES, getItemDef, itemKindOf, itemStatText } from './stats.js';

/** 万物谱（知识书）可收录的条目类型。 */
export const CODEX_KINDS = {
  herb: '灵草',
  material: '材料',
  item: '物品',
  formula: '丹方'
};

export const CODEX_KIND_ORDER = ['herb', 'material', 'item', 'formula'];

const MAX_ENTRIES = 400;
const MAX_MATERIALS = 8;

function text(value, max) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

/**
 * 校验并规整单条万物谱条目；不合法时返回 null。
 * 协议层与存档迁移共用这一处规则。
 */
export function sanitizeCodexEntry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const kind = typeof raw.kind === 'string' ? raw.kind.trim() : '';
  if (!CODEX_KINDS[kind]) return null;
  const name = text(raw.name, 24);
  if (!name) return null;

  const entry = { kind, name };
  for (const [field, max] of [
    ['effect', 120],
    ['desc', 160],
    ['grade', 20],
    ['source', 40]
  ]) {
    const value = text(raw[field], max);
    if (value) entry[field] = value;
  }

  if (kind === 'formula' && Array.isArray(raw.materials)) {
    const materials = [];
    for (const item of raw.materials.slice(0, 10)) {
      const materialName = text(typeof item === 'string' ? item : item?.name, 24);
      if (!materialName) continue;
      const qty = clampInt(Number(item?.qty) || 1, 1, 99);
      const found = materials.find((material) => material.name === materialName);
      if (found) found.qty = Math.min(99, found.qty + qty);
      else materials.push({ name: materialName, qty });
      if (materials.length >= MAX_MATERIALS) break;
    }
    if (materials.length) entry.materials = materials;
  }

  return entry;
}

/** 灵草与材料共用同一键，避免同一株灵草被重复收录。 */
export function codexKey(entry) {
  const kind = entry.kind === 'herb' || entry.kind === 'material' ? 'material' : entry.kind;
  return `${kind}:${entry.name}`;
}

function mergeCodexEntry(target, incoming, { overwrite = true } = {}) {
  if (incoming.kind === 'herb' && target.kind === 'material') target.kind = 'herb';
  for (const field of ['effect', 'desc', 'grade', 'source']) {
    if (!incoming[field]) continue;
    if (overwrite || !target[field]) target[field] = incoming[field];
  }
  if (!incoming.materials?.length) return;
  const materials = Array.isArray(target.materials) ? [...target.materials] : [];
  for (const material of incoming.materials) {
    const found = materials.find((item) => item.name === material.name);
    if (found) found.qty = material.qty;
    else materials.push(material);
  }
  target.materials = materials.slice(0, MAX_MATERIALS);
}

/** 规整整本万物谱：去重、合并、补全 id 与回合信息。 */
export function normalizeCodex(list) {
  if (!Array.isArray(list)) return [];
  const result = [];
  const seen = new Map();
  for (const raw of list) {
    const entry = sanitizeCodexEntry(raw);
    if (!entry) continue;
    const key = codexKey(entry);
    const existing = seen.get(key);
    if (existing) {
      mergeCodexEntry(existing, entry);
      continue;
    }
    const firstTurn = Math.max(0, Math.round(Number(raw.firstTurn ?? raw.turn) || 0));
    const updatedTurn = Math.max(
      firstTurn,
      Math.round(Number(raw.updatedTurn ?? raw.turn) || firstTurn)
    );
    const normalized = {
      id: typeof raw.id === 'string' && raw.id ? raw.id : uid('codex'),
      ...entry,
      firstTurn,
      updatedTurn
    };
    result.push(normalized);
    seen.set(key, normalized);
  }
  return result.slice(-MAX_ENTRIES);
}

/**
 * 把剧情增量写入万物谱；丹方的材料会自动补一条材料条目。
 */
export function applyCodexDelta(state, entries, turn = state?.turn, { overwrite = true } = {}) {
  const changes = [];
  const created = [];
  const updated = [];
  if (!state || !Array.isArray(entries) || !entries.length) return { changes, created, updated };

  state.codex = normalizeCodex(state.codex);
  const byKey = new Map(state.codex.map((entry) => [codexKey(entry), entry]));
  const turnNo = Math.max(0, Math.round(Number(turn) || 0));

  for (const raw of entries) {
    const incoming = sanitizeCodexEntry(raw);
    if (!incoming) continue;
    const key = codexKey(incoming);
    const existing = byKey.get(key);
    if (existing) {
      mergeCodexEntry(existing, incoming, { overwrite });
      existing.updatedTurn = turnNo;
      updated.push(existing);
      changes.push(`${CODEX_KINDS[existing.kind]}「${existing.name}」有补充`);
    } else if (state.codex.length < MAX_ENTRIES) {
      const entry = {
        id: uid('codex'),
        ...incoming,
        firstTurn: turnNo,
        updatedTurn: turnNo
      };
      state.codex.push(entry);
      byKey.set(key, entry);
      created.push(entry);
      changes.push(`收录${CODEX_KINDS[entry.kind]}「${entry.name}」`);
    }

    if (incoming.kind !== 'formula' || !incoming.materials?.length) continue;
    for (const material of incoming.materials) {
      const materialKey = `material:${material.name}`;
      if (byKey.has(materialKey) || state.codex.length >= MAX_ENTRIES) continue;
      const placeholder = {
        id: uid('codex'),
        kind: 'material',
        name: material.name,
        effect: `丹方「${incoming.name}」所需材料`,
        source: `丹方「${incoming.name}」`,
        firstTurn: turnNo,
        updatedTurn: turnNo
      };
      state.codex.push(placeholder);
      byKey.set(materialKey, placeholder);
      created.push(placeholder);
      changes.push(`收录材料「${material.name}」`);
    }
  }

  return { changes, created, updated };
}

/** 获得物品时顺带记入万物谱，已有同名条目只补充缺失信息。 */
export function recordCodexItem(state, itemId, turn = state?.turn) {
  const def = getItemDef(state, itemId);
  if (!state || !def?.name) return [];
  const entry = {
    kind: itemKindOf(def) === 'material' ? 'material' : 'item',
    name: def.name,
    effect: itemStatText(def),
    desc: def.desc || '',
    source: '剧情所得'
  };
  const quality = def.quality ? EQUIP_QUALITIES[def.quality]?.name : '';
  if (quality) entry.grade = quality;
  // 获得物品只补全缺失信息，不覆盖剧情里已经写明的功效与来历
  return applyCodexDelta(state, [entry], turn, { overwrite: false }).changes;
}

/** 生成提示词里的万物谱摘要，只保留最近收录的少量条目。 */
export function codexSnapshot(state, limit = 8) {
  const list = Array.isArray(state?.codex) ? state.codex : [];
  if (!list.length) return '无';
  const ranked = [...list].sort(
    (a, b) => (Number(b.updatedTurn) || 0) - (Number(a.updatedTurn) || 0)
  );
  const shown = ranked.slice(0, limit);
  const content = shown
    .map((entry) => {
      const label = CODEX_KINDS[entry.kind] || '知识';
      const effect = entry.effect ? `：${entry.effect.slice(0, 26)}` : '';
      const materials =
        entry.kind === 'formula' && entry.materials?.length
          ? `（需${entry.materials.map((material) => material.name).join('、')}）`
          : '';
      return `${label}「${entry.name}」${effect}${materials}`;
    })
    .join('；');
  return `${content}${list.length > shown.length ? `；等${list.length - shown.length}条` : ''}`;
}
