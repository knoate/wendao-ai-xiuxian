import { uid } from '../util/id.js';

export const BEAST_KINDS = {
  spirit: '灵兽',
  puppet: '傀儡'
};

export const BEAST_STATUS = {
  wild: '未驯',
  friendly: '亲近',
  bonded: '认主',
  lost: '失散'
};

export const BEAST_FIELDS = [
  'name',
  'kind',
  'species',
  'rank',
  'status',
  'location',
  'abilities',
  'note'
];

export function beastKindLabel(beast) {
  return BEAST_KINDS[beast?.kind] || BEAST_KINDS.spirit;
}

export function beastStatusLabel(beast) {
  if (beast?.status === 'bonded' && beast?.kind === 'puppet') return '已炼化';
  return BEAST_STATUS[beast?.status] || BEAST_STATUS.wild;
}

export function normalizeBeastAbilities(list) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const result = [];
  for (const value of list) {
    const text = typeof value === 'string' ? value.trim().slice(0, 20) : '';
    if (!text || seen.has(text)) continue;
    seen.add(text);
    result.push(text);
    if (result.length >= 4) break;
  }
  return result;
}

/**
 * 归一化一条灵兽/傀儡记录。传入 base 时只覆盖本次提供的字段。
 */
export function sanitizeBeast(raw, base = null) {
  if (!raw || typeof raw !== 'object') return null;
  const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
  const name = text(raw.name, 40) || base?.name || '';
  if (!name) return null;
  const kind = BEAST_KINDS[raw.kind] ? raw.kind : base?.kind || 'spirit';
  const status = BEAST_STATUS[raw.status]
    ? raw.status
    : base?.status || (kind === 'puppet' ? 'bonded' : 'wild');
  const abilities =
    raw.abilities !== undefined ? normalizeBeastAbilities(raw.abilities) : base?.abilities || [];
  return {
    ...(base || {}),
    name,
    kind,
    status,
    abilities,
    ...(raw.elementHint ? {elementHint:text(raw.elementHint,10)} : {}),
    species: text(raw.species, 30) || base?.species || '',
    rank: text(raw.rank, 24) || base?.rank || '',
    location: text(raw.location, 40) || base?.location || '',
    note: text(raw.note, 160) || base?.note || ''
  };
}

/** 旧存档迁移：补齐 id、回合与默认字段，按名称去重，上限 40 条。 */
export function normalizeBeasts(list, turn = 0) {
  const seen = new Set();
  const result = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const beast = sanitizeBeast(raw);
    if (!beast) continue;
    const key=beast.name+'|'+(beast.status==='bonded'?'bonded':beast.location);
    if (seen.has(key) || result.some(b=>b.name===beast.name && (!beast.location || !b.location))) continue;
    seen.add(key);
    result.push({
      ...beast,
      ...(beast.kind==='puppet' && ['fang','guard'].includes(raw.construct?.style)
        ? {construct:{style:raw.construct.style,realm:Math.max(0,Math.min(12,Number(raw.construct.realm)||0)),source:raw.construct.source}} : {}),
      ...(raw.care && typeof raw.care==='object' ? {care:raw.care} : {}),
      id: typeof raw.id === 'string' && raw.id ? raw.id : uid('beast'),
      firstMetTurn: Number.isFinite(Number(raw.firstMetTurn))
        ? Number(raw.firstMetTurn)
        : Number(turn) || 0,
      updatedTurn: Number.isFinite(Number(raw.updatedTurn))
        ? Number(raw.updatedTurn)
        : Number(turn) || 0
    });
    if (result.length >= 40) break;
  }
  return result;
}
