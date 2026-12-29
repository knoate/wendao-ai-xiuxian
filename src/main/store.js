import { normalizeRoutes, modelRoute, profileConfig } from '../shared/model-routes.js';
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { safeStorage } from 'electron';
import {
  DEFAULT_BOOK_ID,
  filterLoreByBook,
  normalizeBookId,
  normalizeBookState,
  normalizeLoreEntry,
  uniqueBookName
} from './lore-books.js';
import {
  DEFAULT_SETTINGS,
  BUILTIN_LORE,
  LEGACY_LORE,
  BUILTIN_PRESET
} from './default-data.js';
import { readIllustrationFiles, writeIllustrationFile } from './illustration-store.js';

let BASE = '';
let DIRS = {};
let SETTINGS_PATH = '';
let PROFILES_PATH = '';
let LORE_BOOKS_PATH = '';
let LEGACY_PATH = '';

export function initStore(userDataPath) {
  BASE = path.join(userDataPath, 'wendao-data');
  DIRS = {
    saves: path.join(BASE, 'saves'),
    lore: path.join(BASE, 'lore'),
    presets: path.join(BASE, 'presets'),
    illustrations: path.join(BASE, 'illustrations')
  };
  SETTINGS_PATH = path.join(BASE, 'settings.json');
  PROFILES_PATH = path.join(BASE, 'profiles.json');
  LORE_BOOKS_PATH = path.join(BASE, 'lore-books.json');
  LEGACY_PATH = path.join(BASE, 'legacy.json');
  for (const dir of [BASE, ...Object.values(DIRS)]) {
    fs.mkdirSync(dir, { recursive: true });
  }
  seedDefaults();
}

export function getDataPath() {
  return BASE;
}

function seedDefaults() {
  seedLore();
  ensureLoreBooks();
  if (listJson('presets').length === 0) writeJson(fileIn('presets', BUILTIN_PRESET.id), BUILTIN_PRESET);
}

// 首次创建方案元数据，并把旧条目归入默认方案
function ensureLoreBooks() {
  const state = normalizeBookState(readJson(LORE_BOOKS_PATH, {}));
  if (!fs.existsSync(LORE_BOOKS_PATH)) writeJson(LORE_BOOKS_PATH, state);
  const known = new Set(state.books.map((book) => book.id));
  for (const entry of listJson('lore')) {
    const rawBook = typeof entry.bookId === 'string' ? entry.bookId.trim() : '';
    if (rawBook && known.has(rawBook)) continue;
    writeJson(fileIn('lore', entry.id), { ...entry, bookId: DEFAULT_BOOK_ID });
  }
}

function sameLore(a, b) {
  if (!a || !b) return false;
  return (
    ['title', 'content', 'priority', 'constant', 'enabled'].every((key) => (a[key] ?? '') === (b[key] ?? '')) &&
    JSON.stringify(a.keys || []) === JSON.stringify(b.keys || []) &&
    JSON.stringify(a.secondaryKeys || []) === JSON.stringify(b.secondaryKeys || [])
  );
}

function seedLore() {
  const markerPath = path.join(BASE, 'lore-seeded.json');
  const seeded = new Set(readJson(markerPath, []) || []);
  const fresh = !seeded.size && listJson('lore').length === 0;

  if (fresh) {
    for (const entry of BUILTIN_LORE) writeJson(fileIn('lore', entry.id), entry);
    writeJson(markerPath, BUILTIN_LORE.map((entry) => entry.id));
    return;
  }

  // 旧版内置条目若原样未改，则停用，避免与新世界书冲突
  const legacyIds = [...new Set(LEGACY_LORE.map((entry) => entry.id))];
  for (const id of legacyIds) {
    const mark = `legacy:${id}`;
    if (seeded.has(mark)) continue;
    const file = fileIn('lore', id);
    const current = readJson(file);
    const untouched = current && LEGACY_LORE.some((legacy) => legacy.id === id && sameLore(current, legacy));
    if (untouched) writeJson(file, { ...current, enabled: false });
    seeded.add(mark);
  }

  // 增量补种新版世界书，不覆盖玩家改过的同名条目
  for (const entry of BUILTIN_LORE) {
    if (seeded.has(entry.id)) continue;
    const file = fileIn('lore', entry.id);
    if (!fs.existsSync(file)) writeJson(file, entry);
    seeded.add(entry.id);
  }

  writeJson(markerPath, [...seeded]);
}

function fileIn(kind, id) {
  return path.join(DIRS[kind], `${id}.json`);
}

function readJson(file, fallback = null) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  const tmp = `${file}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, file);
}

function listJson(kind) {
  try {
    return fs
      .readdirSync(DIRS[kind])
      .filter((name) => name.endsWith('.json'))
      .map((name) => readJson(path.join(DIRS[kind], name)))
      .filter(Boolean);
  } catch {
    return [];
  }
}

function readSettingsRaw() {
  return { ...DEFAULT_SETTINGS, ...(readJson(SETTINGS_PATH, {}) || {}) };
}

function encryptKey(key) {
  if (!key) return '';
  try {
    if (safeStorage.isEncryptionAvailable()) {
      return `safe:${safeStorage.encryptString(key).toString('base64')}`;
    }
  } catch {
    /* 降级为本地明文存储 */
  }
  return `plain:${Buffer.from(key, 'utf8').toString('base64')}`;
}

function decryptKey(cipher) {
  if (!cipher) return '';
  try {
    if (cipher.startsWith('safe:')) {
      return safeStorage.decryptString(Buffer.from(cipher.slice(5), 'base64'));
    }
    if (cipher.startsWith('plain:')) {
      return Buffer.from(cipher.slice(6), 'base64').toString('utf8');
    }
  } catch {
    return '';
  }
  return '';
}

export function getSettings() {
  const raw = readSettingsRaw();
  const image = { ...DEFAULT_SETTINGS.image, ...(raw.image || {}) };
  const summary = { ...DEFAULT_SETTINGS.summary, ...(raw.summary || {}) };
  const update = { ...DEFAULT_SETTINGS.update, ...(raw.update || {}) };
  const readingRaw = { ...DEFAULT_SETTINGS.reading, ...(raw.reading || {}) };
  const reading = {
    fontSize: ['small', 'medium', 'large'].includes(readingRaw.fontSize) ? readingRaw.fontSize : 'medium',
    lineHeight: ['compact', 'normal', 'loose'].includes(readingRaw.lineHeight)
      ? readingRaw.lineHeight
      : 'normal',
    width: ['narrow', 'normal', 'wide'].includes(readingRaw.width) ? readingRaw.width : 'normal',
    theme: ['ink', 'amber'].includes(readingRaw.theme) ? readingRaw.theme : 'ink',
    background: ['ink', 'paper', 'jade', 'sunset'].includes(readingRaw.background)
      ? readingRaw.background
      : 'ink',
    reduceMotion: Boolean(readingRaw.reduceMotion)
  };
  const key = decryptKey(raw.api.keyCipher);
  const imageKey = decryptKey(image.keyCipher);
  const summaryKey = decryptKey(summary.keyCipher);
  return {
    baseURL: raw.api.baseURL,
    model: raw.api.model,
    modelRoutes: normalizeRoutes(raw.modelRoutes),
    gen: raw.gen,
    reading,
    hasKey: Boolean(key),
    keyHint: key ? `${key.slice(0, 3)}****${key.slice(-4)}` : '',
    summary: {
      enabled: summary.enabled !== false,
      baseURL: summary.baseURL,
      model: summary.model,
      temperature: summary.temperature,
      maxTokens: summary.maxTokens,
      hasKey: Boolean(summaryKey),
      keyHint: summaryKey ? `${summaryKey.slice(0, 3)}****${summaryKey.slice(-4)}` : ''
    },
    update: {
      enabled: update.enabled !== false,
      checkURL: update.checkURL || ''
    },
    image: {
      provider: image.provider,
      baseURL: image.baseURL,
      model: image.model,
      size: image.size,
      naiModel: image.naiModel,
      naiSampler: image.naiSampler,
      naiNoise: image.naiNoise,
      naiCfgRescale: image.naiCfgRescale,
      naiUcPreset: image.naiUcPreset,
      naiQuality: Boolean(image.naiQuality),
      naiVariety: Boolean(image.naiVariety),
      naiUseCoords: Boolean(image.naiUseCoords),
      naiPrefix: image.naiPrefix,
      naiSuffix: image.naiSuffix,
      naiTranslate: image.naiTranslate !== false,
      style: image.style,
      negative: image.negative,
      autoScene: Boolean(image.autoScene),
      sceneMode: image.sceneMode === 'relaxed' ? 'relaxed' : 'key',
      count: Math.min(4, Math.max(1, Math.round(Number(image.count) || 1))),
      checkpoint: image.checkpoint,
      steps: image.steps,
      cfg: image.cfg,
      sampler: image.sampler,
      scheduler: image.scheduler,
      vae: image.vae,
      clip: image.clip,
      seed: image.seed,
      timeout: image.timeout,
      width: image.width,
      height: image.height,
      workflow: image.workflow,
      hasKey: Boolean(imageKey),
      keyHint: imageKey ? `${imageKey.slice(0, 3)}****${imageKey.slice(-4)}` : ''
    }
  };
}

export function setSettings(patch = {}) {
  const raw = readSettingsRaw();
  const api = { ...raw.api };
  if (typeof patch.baseURL === 'string') api.baseURL = patch.baseURL.trim();
  if (typeof patch.model === 'string') api.model = patch.model.trim();
  if (typeof patch.apiKey === 'string' && patch.apiKey.trim()) {
    api.keyCipher = encryptKey(patch.apiKey.trim());
  }
  if(api.baseURL!==raw.api.baseURL || api.keyCipher!==raw.api.keyCipher) delete api.channel;
  const gen = { ...raw.gen, ...(patch.gen || {}) };
  const image = { ...DEFAULT_SETTINGS.image, ...(raw.image || {}) };
  const summary = { ...DEFAULT_SETTINGS.summary, ...(raw.summary || {}) };
  const update = { ...DEFAULT_SETTINGS.update, ...(raw.update || {}) };
  const reading = { ...DEFAULT_SETTINGS.reading, ...(raw.reading || {}) };

  if (patch.reading && typeof patch.reading === 'object') {
    if (['small', 'medium', 'large'].includes(patch.reading.fontSize)) {
      reading.fontSize = patch.reading.fontSize;
    }
    if (['compact', 'normal', 'loose'].includes(patch.reading.lineHeight)) {
      reading.lineHeight = patch.reading.lineHeight;
    }
    if (['narrow', 'normal', 'wide'].includes(patch.reading.width)) {
      reading.width = patch.reading.width;
    }
    if (['ink', 'amber'].includes(patch.reading.theme)) {
      reading.theme = patch.reading.theme;
    }
    if (['ink', 'paper', 'jade', 'sunset'].includes(patch.reading.background)) {
      reading.background = patch.reading.background;
    }
    if (typeof patch.reading.reduceMotion === 'boolean') {
      reading.reduceMotion = patch.reading.reduceMotion;
    }
  }

  if (patch.update && typeof patch.update === 'object') {
    if (typeof patch.update.enabled === 'boolean') update.enabled = patch.update.enabled;
    if (typeof patch.update.checkURL === 'string') update.checkURL = patch.update.checkURL.trim();
  }

  if (patch.summary && typeof patch.summary === 'object') {
    for (const key of ['baseURL', 'model']) {
      if (typeof patch.summary[key] === 'string') summary[key] = patch.summary[key].trim();
    }
    if (typeof patch.summary.enabled === 'boolean') summary.enabled = patch.summary.enabled;
    for (const key of ['temperature', 'maxTokens']) {
      const value = Number(patch.summary[key]);
      if (Number.isFinite(value) && value > 0) summary[key] = value;
    }
    if (typeof patch.summary.apiKey === 'string' && patch.summary.apiKey.trim()) {
      summary.keyCipher = encryptKey(patch.summary.apiKey.trim());
    }
    if (patch.summary.clearKey === true) summary.keyCipher = '';
  }

  if (patch.image && typeof patch.image === 'object') {
    for (const key of [
      'provider',
      'baseURL',
      'model',
      'size',
      'checkpoint',
      'sampler',
      'scheduler',
      'vae',
      'clip',
      'naiModel',
      'naiSampler',
      'naiNoise'
    ]) {
      if (typeof patch.image[key] === 'string') image[key] = patch.image[key].trim();
    }
    for (const key of ['style', 'negative', 'workflow', 'naiPrefix', 'naiSuffix']) {
      if (typeof patch.image[key] === 'string') image[key] = patch.image[key];
    }
    for (const key of ['naiQuality', 'naiVariety', 'naiUseCoords']) {
      if (typeof patch.image[key] === 'boolean') image[key] = patch.image[key];
    }
    const cfgRescale = Number(patch.image.naiCfgRescale);
    if (Number.isFinite(cfgRescale) && cfgRescale >= 0) {
      image.naiCfgRescale = Math.min(1, cfgRescale);
    }
    const ucPreset = Number(patch.image.naiUcPreset);
    if (Number.isFinite(ucPreset)) image.naiUcPreset = Math.min(3, Math.max(0, Math.round(ucPreset)));
    if (typeof patch.image.autoScene === 'boolean') image.autoScene = patch.image.autoScene;
    if (typeof patch.image.naiTranslate === 'boolean') image.naiTranslate = patch.image.naiTranslate;
    if (['key', 'relaxed'].includes(patch.image.sceneMode)) image.sceneMode = patch.image.sceneMode;
    const count = Number(patch.image.count);
    if (Number.isFinite(count)) image.count = Math.min(4, Math.max(1, Math.round(count)));
    for (const key of ['steps', 'cfg', 'width', 'height', 'timeout']) {
      const value = Number(patch.image[key]);
      if (Number.isFinite(value) && value > 0) image[key] = value;
    }
    const seed = Number(patch.image.seed);
    if (Number.isFinite(seed) && seed >= -1) image.seed = Math.round(seed);
    if (typeof patch.image.apiKey === 'string' && patch.image.apiKey.trim()) {
      image.keyCipher = encryptKey(patch.image.apiKey.trim());
    }
    if (patch.image.clearKey === true) image.keyCipher = '';
  }

  writeJson(SETTINGS_PATH, { api, gen, summary, update, reading, image, modelRoutes: normalizeRoutes(patch.modelRoutes ?? raw.modelRoutes) });
  return getSettings();
}

export function getImageConfig() {
  const raw = readSettingsRaw();
  const image = { ...DEFAULT_SETTINGS.image, ...(raw.image || {}) };
  const imageKey = decryptKey(image.keyCipher);
  const fallbackKey = image.provider === 'openai' ? decryptKey(raw.api.keyCipher) : '';
  return { ...image, apiKey: imageKey || fallbackKey };
}

export function clearKey() {
  const raw = readSettingsRaw();
  const summary = { ...DEFAULT_SETTINGS.summary, ...(raw.summary || {}) };
  writeJson(SETTINGS_PATH, {
    ...raw,
    api: { ...raw.api, keyCipher: '' },
    summary: { ...summary, keyCipher: '' }
  });
  return getSettings();
}

export function getApiConfig(route = 'narrative') {
  const raw = readSettingsRaw();
  const {source,model}=modelRoute(raw.modelRoutes,route);
  if(source.startsWith('profile:')){
    const profile=readProfiles().find(p=>p.id===source.slice(8));
    const key=profile?.api?.keyCipher ? decryptKey(profile.api.keyCipher) : '';
    return profileConfig(profile,key,model);
  }
  if (source === 'summary') {
    const summary = { ...DEFAULT_SETTINGS.summary, ...(raw.summary || {}) };
    const summaryKey = decryptKey(summary.keyCipher);
    const hasOverride = Boolean(summary.baseURL || summary.model || summaryKey);
    if (hasOverride) {
      return {
        baseURL: summary.baseURL || raw.api.baseURL,
        model: model || summary.model || raw.api.model,
        apiKey: summaryKey || decryptKey(raw.api.keyCipher),
        temperature: summary.temperature ?? raw.gen.temperature,
        topP: raw.gen.topP,
        channel: summary.baseURL && summary.baseURL!==raw.api.baseURL ? undefined : raw.api.channel,
        advanced: summary.baseURL && summary.baseURL!==raw.api.baseURL ? undefined : raw.gen.advanced,
        maxTokens: summary.maxTokens ?? raw.gen.maxTokens
      };
    }
  }
  return {
    baseURL: raw.api.baseURL,
    model: model || raw.api.model,
    apiKey: decryptKey(raw.api.keyCipher),
    ...raw.gen,
    channel: raw.api.channel
  };
}

function readProfiles() {
  const list = readJson(PROFILES_PATH, []);
  return Array.isArray(list) ? list : [];
}

function writeProfiles(list) {
  writeJson(PROFILES_PATH, list);
}

function publicProfile(profile) {
  const key = decryptKey(profile?.api?.keyCipher);
  return {
    id: profile.id,
    name: profile.name,
    baseURL: profile.api?.baseURL || '',
    model: profile.api?.model || '',
    gen: profile.gen || {},
    hasKey: Boolean(key),
    keyHint: key ? `${key.slice(0, 3)}****${key.slice(-4)}` : '',
    updatedAt: profile.updatedAt || ''
  };
}

export function listProfiles() {
  return readProfiles()
    .map(publicProfile)
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function saveProfile(payload = {}) {
  const name = String(payload.name || '').trim();
  const baseURL = String(payload.baseURL || '').trim();
  const model = String(payload.model || '').trim();
  if (!name) throw new Error('请填写方案名称');
  if (!baseURL || !model) throw new Error('Base URL 与模型名不能为空');

  const list = readProfiles();
  let index = payload.id ? list.findIndex((item) => item.id === payload.id) : -1;
  if (index < 0) index = list.findIndex((item) => item.name === name);
  const existing = index >= 0 ? list[index] : null;

  let keyCipher = existing?.api?.keyCipher || '';
  if (typeof payload.apiKey === 'string' && payload.apiKey.trim()) {
    keyCipher = encryptKey(payload.apiKey.trim());
  } else if (!existing && payload.useCurrentKey !== false) {
    keyCipher = readSettingsRaw().api.keyCipher;
  }

  const profile = {
    id: existing?.id || randomUUID(),
    name,
    api: { baseURL, model, keyCipher },
    gen: { ...readSettingsRaw().gen, ...(payload.gen || {}) },
    updatedAt: new Date().toISOString()
  };

  if (index >= 0) list[index] = profile;
  else list.push(profile);
  writeProfiles(list);
  return publicProfile(profile);
}

export function deleteProfile(id) {
  const list = readProfiles().filter((item) => item.id !== id);
  writeProfiles(list);
  return true;
}

export function applyProfile(id) {
  const profile = readProfiles().find((item) => item.id === id);
  if (!profile) throw new Error('方案不存在');
  const raw = readSettingsRaw();
  writeJson(SETTINGS_PATH, {
    api: {
      baseURL: profile.api?.baseURL || '',
      model: profile.api?.model || '',
      keyCipher: profile.api?.keyCipher || '',
      channel: profile.id
    },
    gen: { ...DEFAULT_SETTINGS.gen, ...(profile.gen || {}) },
    modelRoutes: normalizeRoutes(raw.modelRoutes),
    summary: { ...DEFAULT_SETTINGS.summary, ...(raw.summary || {}) },
    update: { ...DEFAULT_SETTINGS.update, ...(raw.update || {}) },
    reading: { ...DEFAULT_SETTINGS.reading, ...(raw.reading || {}) },
    image: { ...DEFAULT_SETTINGS.image, ...(raw.image || {}) }
  });
  return getSettings();
}

export function saveIllustration(payload) {
  return writeIllustrationFile(DIRS.illustrations, payload);
}

export function loadIllustrations(keys) {
  return readIllustrationFiles(DIRS.illustrations, keys);
}

export function listSaves() {
  return listJson('saves')
    .map((save) => ({
      id: save.id,
      name: save.name,
      turn: save.turn,
      updatedAt: save.updatedAt,
      realm: save.player?.realm ?? 0,
      stage: save.player?.stage ?? 0,
      location: save.location || '',
      age: save.player?.age ?? 0,
      summary: save.summary || ''
    }))
    .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function getSave(id) {
  return readJson(fileIn('saves', id), null);
}

export function putSave(state) {
  if (!state?.id) throw new Error('存档缺少 id');
  writeJson(fileIn('saves', state.id), state);
  return true;
}

export function deleteSave(id) {
  try {
    fs.unlinkSync(fileIn('saves', id));
  } catch {
    /* 文件不存在时忽略 */
  }
  return true;
}

export function saveExportData(id) {
  return getSave(id);
}

export function importSaveData(data) {
  if (!data || typeof data !== 'object' || !data.id || !data.player) {
    throw new Error('不是有效的问道存档文件');
  }
  const next = { ...data };
  if (!next.updatedAt) next.updatedAt = new Date().toISOString();
  writeJson(fileIn('saves', next.id), next);
  return next;
}

export function listKind(kind) {
  const items = kind === 'lore' ? listJson(kind).map(normalizeLoreEntry) : listJson(kind);
  return items.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh'));
}

export function saveKind(kind, item) {
  if (!item?.id) throw new Error('缺少 id');
  const data = kind === 'lore' ? normalizeLoreEntry(item) : item;
  writeJson(fileIn(kind, item.id), data);
  return data;
}

function readLegacy() {
  const raw = fs.existsSync(LEGACY_PATH) ? JSON.parse(fs.readFileSync(LEGACY_PATH,'utf8')) : {};
  return {
    points: Math.max(0, Math.round(Number(raw.points) || 0)),
    settled: Array.isArray(raw.settled) ? raw.settled : [],
    runs: Math.max(0, Math.round(Number(raw.runs) || 0)),
    unlocked: Array.isArray(raw.unlocked)
      ? [...new Set(raw.unlocked.filter((id) => typeof id === 'string'))].slice(0, 200)
      : [],
    bestRealm: Math.max(0, Math.round(Number(raw.bestRealm) || 0)),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : ''
  };
}

export function getLegacy() {
  return readLegacy();
}

export function awardLegacy(payload = {}) {
  const legacy = readLegacy();
  if(typeof payload.runId==='string' && payload.runId){
    if(legacy.settled.includes(payload.runId)) return {ok:true,gained:0,...legacy};
    legacy.settled.push(payload.runId);
  }
  const gained = Math.max(0, Math.min(2500, Math.round(Number(payload.points) || 0)));
  legacy.points += gained;
  legacy.runs += 1;
  legacy.bestRealm = Math.max(
    legacy.bestRealm,
    Math.max(0, Math.min(20, Math.round(Number(payload.realm) || 0)))
  );
  if (Array.isArray(payload.unlocked)) {
    legacy.unlocked = [
      ...new Set([...legacy.unlocked, ...payload.unlocked.filter((id) => typeof id === 'string')])
    ].slice(0, 200);
  }
  legacy.updatedAt = new Date().toISOString();
  writeJson(LEGACY_PATH, legacy);
  return { ok: true, gained, ...legacy };
}

export function spendLegacy(cost) {
  const amount = Math.max(0, Math.min(999, Math.round(Number(cost) || 0)));
  const legacy = readLegacy();
  if (legacy.points < amount) return { ok: false, error: '传承点不足', ...legacy };
  legacy.points -= amount;
  legacy.updatedAt = new Date().toISOString();
  writeJson(LEGACY_PATH, legacy);
  return { ok: true, spent: amount, ...legacy };
}

function readLoreBooks() {
  const state = normalizeBookState(readJson(LORE_BOOKS_PATH, {}));
  if (!fs.existsSync(LORE_BOOKS_PATH)) writeJson(LORE_BOOKS_PATH, state);
  return state;
}

export function listLoreBooks() {
  return readLoreBooks();
}

export function listActiveLore() {
  const { activeId } = readLoreBooks();
  return filterLoreByBook(listKind('lore'), activeId);
}

export function saveLoreBook(payload = {}) {
  const state = readLoreBooks();
  const requestedId = typeof payload.id === 'string' ? payload.id.trim() : '';
  const existing = requestedId ? state.books.find((book) => book.id === requestedId) : null;

  if (existing) {
    existing.name = uniqueBookName(state.books, payload.name, existing.id);
    writeJson(LORE_BOOKS_PATH, state);
    return { ok: true, book: { ...existing }, books: state.books, activeId: state.activeId };
  }

  const book = {
    id: requestedId || `lorebook_${randomUUID().slice(0, 8)}`,
    name: uniqueBookName(state.books, payload.name),
    createdAt: new Date().toISOString()
  };
  state.books.push(book);
  if (payload.activate) state.activeId = book.id;
  writeJson(LORE_BOOKS_PATH, state);
  return { ok: true, book, books: state.books, activeId: state.activeId };
}

export function setActiveLoreBook(id) {
  const state = readLoreBooks();
  const bookId = normalizeBookId(id);
  if (!state.books.some((book) => book.id === bookId)) throw new Error('方案不存在');
  state.activeId = bookId;
  writeJson(LORE_BOOKS_PATH, state);
  return { ok: true, books: state.books, activeId: state.activeId };
}

export function deleteLoreBook(id) {
  const bookId = String(id || '').trim();
  if (!bookId || bookId === DEFAULT_BOOK_ID) throw new Error('默认方案不可删除');
  const state = readLoreBooks();
  const index = state.books.findIndex((book) => book.id === bookId);
  if (index < 0) throw new Error('方案不存在');

  state.books.splice(index, 1);
  for (const entry of listJson('lore')) {
    if (normalizeBookId(entry.bookId) === bookId) deleteKind('lore', entry.id);
  }
  if (state.activeId === bookId) state.activeId = DEFAULT_BOOK_ID;
  writeJson(LORE_BOOKS_PATH, state);
  return { ok: true, books: state.books, activeId: state.activeId };
}

export function deleteKind(kind, id) {
  try {
    fs.unlinkSync(fileIn(kind, id));
  } catch {
    /* 忽略 */
  }
  return true;
}
