import { normalizeRoutes, modelRoute, profileConfig } from '../../../shared/model-routes.js';
import {
  DEFAULT_SETTINGS,
  BUILTIN_LORE,
  LEGACY_LORE,
  BUILTIN_PRESET
} from '../../../main/default-data.js';
import {
  DEFAULT_BOOK_ID,
  filterLoreByBook,
  normalizeBookId,
  normalizeBookState,
  normalizeLoreEntry,
  uniqueBookName
} from '../../../main/lore-books.js';
import {
  ILLUSTRATION_EXTENSIONS,
  extensionOf,
  isValidIllustrationKey,
  mimeOfExtension,
  parseDataUrl
} from '../../../shared/illustration-core.js';
import { base64ToText, textToBase64 } from '../../../shared/bytes.js';

const DIRS = ['saves', 'lore', 'presets', 'illustrations'];

function randomId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  const bytes = new Uint8Array(16);
  globalThis.crypto.getRandomValues(bytes);
  return [...bytes].map((item) => item.toString(16).padStart(2, '0')).join('');
}

function fileIn(kind, id) {
  return `${kind}/${id}.json`;
}

/**
 * 手机端数据仓库：接口与桌面端 src/main/store.js 保持一致，
 * 但改用 Capacitor 文件系统，并把密钥加密交给 Android Keystore 插件。
 */
export function createStore({ fs, cipher } = {}) {
  if (!fs) throw new Error('createStore 需要 fs 适配器');
  const secrets = cipher || {
    encrypt: async (value) => (value ? `plain:${textToBase64(value)}` : ''),
    decrypt: async (value) => {
      if (!value) return '';
      if (value.startsWith('plain:')) return base64ToText(value.slice(6));
      return '';
    }
  };

  // 先保留上一份完整数据，再写新版本。备份不进入存档列表。
  let writes=Promise.resolve();
  function serial(job){
    const next=writes.then(job);
    writes=next.catch(()=>{});
    return next;
  }
  function parsed(text){
    try {return text ? JSON.parse(text) : null;} catch {return null;}
  }
  function valid(path,data){
    if(!data || typeof data!=='object' || Array.isArray(data)) return false;
    return path==='legacy.json' ? Number.isFinite(Number(data.points)) : !!data.id && !!data.player;
  }
  async function protectedRead(path){
    const raw=await fs.readText(path);
    const data=parsed(raw);
    if(valid(path,data)) return data;
    const backup=await fs.readText(path+'.bak');
    const recovered=parsed(backup);
    if(valid(path,recovered)){
      if(path!=='legacy.json') Object.defineProperty(recovered,'fromBackup',{value:true});
      return recovered;
    }
    if(path==='legacy.json' && (raw!=null || backup!=null || await fs.exists(path)))
      throw new Error('传承记录无法读取，已停止写入');
    return null;
  }
  async function protectedWrite(path,text){
    const old=await fs.readText(path);
    if(valid(path,parsed(old))) await fs.writeText(path+'.bak',old);
    else if(path==='legacy.json' && old==null && !await fs.exists(path+'.bak')){
      await fs.writeText(path+'.bak','{"points":0}');
    }
    await fs.writeText(path,text);
    // 成功入账后同步回执，避免主文件损坏时丢失最近一次结算。
    if(path==='legacy.json') await fs.writeText(path+'.bak',text).catch(()=>{});
  }

  async function readJson(relative, fallback = null) {
    if(relative.startsWith('saves/') || relative==='legacy.json') return await protectedRead(relative) ?? fallback;
    const text = await fs.readText(relative);
    if (!text) return fallback;
    try {
      return JSON.parse(text);
    } catch {
      return fallback;
    }
  }

  async function writeJson(relative, data) {
    await fs.writeText(relative, JSON.stringify(data, null, 2));
  }

  async function listJson(kind) {
    const entries = await fs.list(kind);
    const names = kind==='saves' ? new Set(entries.map(n=>n.replace(/\.json\.bak$/,'.json'))) : entries;
    const result = [];
    for (const name of names) {
      if (!name.endsWith('.json')) continue;
      const data = await readJson(`${kind}/${name}`);
      if (data) result.push(data);
    }
    return result;
  }

  async function seedLore() {
    const seededRaw = await readJson('lore-seeded.json', []);
    const seeded = new Set(Array.isArray(seededRaw) ? seededRaw : []);
    const existing = await listJson('lore');
    const fresh = !seeded.size && existing.length === 0;

    if (fresh) {
      for (const entry of BUILTIN_LORE) await writeJson(fileIn('lore', entry.id), entry);
      await writeJson('lore-seeded.json', BUILTIN_LORE.map((entry) => entry.id));
      return;
    }

    // 旧版内置条目若原样未改，则停用，避免与新世界书冲突
    for (const id of [...new Set(LEGACY_LORE.map((entry) => entry.id))]) {
      const mark = `legacy:${id}`;
      if (seeded.has(mark)) continue;
      const current = await readJson(fileIn('lore', id));
      const untouched =
        current && LEGACY_LORE.some((legacy) => legacy.id === id && sameLore(current, legacy));
      if (untouched) await writeJson(fileIn('lore', id), { ...current, enabled: false });
      seeded.add(mark);
    }

    for (const entry of BUILTIN_LORE) {
      if (seeded.has(entry.id)) continue;
      if (!(await fs.exists(fileIn('lore', entry.id)))) {
        await writeJson(fileIn('lore', entry.id), entry);
      }
      seeded.add(entry.id);
    }

    await writeJson('lore-seeded.json', [...seeded]);
  }

  function sameLore(a, b) {
    if (!a || !b) return false;
    return (
      ['title', 'content', 'priority', 'constant', 'enabled'].every(
        (key) => (a[key] ?? '') === (b[key] ?? '')
      ) &&
      JSON.stringify(a.keys || []) === JSON.stringify(b.keys || []) &&
      JSON.stringify(a.secondaryKeys || []) === JSON.stringify(b.secondaryKeys || [])
    );
  }

  async function ensureLoreBooks() {
    const exists = await fs.exists('lore-books.json');
    const state = normalizeBookState(await readJson('lore-books.json', {}));
    if (!exists) await writeJson('lore-books.json', state);
    const known = new Set(state.books.map((book) => book.id));
    for (const entry of await listJson('lore')) {
      const rawBook = typeof entry.bookId === 'string' ? entry.bookId.trim() : '';
      if (rawBook && known.has(rawBook)) continue;
      await writeJson(fileIn('lore', entry.id), { ...entry, bookId: DEFAULT_BOOK_ID });
    }
  }

  async function init() {
    for (const dir of DIRS) await fs.mkdir(dir);
    await seedLore();
    await ensureLoreBooks();
    if ((await listJson('presets')).length === 0) {
      await writeJson(fileIn('presets', BUILTIN_PRESET.id), BUILTIN_PRESET);
    }
  }

  async function readSettingsRaw() {
    return { ...DEFAULT_SETTINGS, ...((await readJson('settings.json', {})) || {}) };
  }

  async function getSettings() {
    const raw = await readSettingsRaw();
    const image = { ...DEFAULT_SETTINGS.image, ...(raw.image || {}) };
    const summary = { ...DEFAULT_SETTINGS.summary, ...(raw.summary || {}) };
    const update = { ...DEFAULT_SETTINGS.update, ...(raw.update || {}) };
    const readingRaw = { ...DEFAULT_SETTINGS.reading, ...(raw.reading || {}) };
    const reading = {
      fontSize: ['small', 'medium', 'large'].includes(readingRaw.fontSize)
        ? readingRaw.fontSize
        : 'medium',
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
    const key = await secrets.decrypt(raw.api.keyCipher);
    const imageKey = await secrets.decrypt(image.keyCipher);
    const summaryKey = await secrets.decrypt(summary.keyCipher);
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

  async function setSettings(patch = {}) {
    const raw = await readSettingsRaw();
    const api = { ...raw.api };
    if (typeof patch.baseURL === 'string') api.baseURL = patch.baseURL.trim();
    if (typeof patch.model === 'string') api.model = patch.model.trim();
    if (typeof patch.apiKey === 'string' && patch.apiKey.trim()) {
      api.keyCipher = await secrets.encrypt(patch.apiKey.trim());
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
        summary.keyCipher = await secrets.encrypt(patch.summary.apiKey.trim());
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
      if (Number.isFinite(ucPreset)) {
        image.naiUcPreset = Math.min(3, Math.max(0, Math.round(ucPreset)));
      }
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
        image.keyCipher = await secrets.encrypt(patch.image.apiKey.trim());
      }
      if (patch.image.clearKey === true) image.keyCipher = '';
    }

    await writeJson('settings.json', { api, gen, summary, update, reading, image, modelRoutes: normalizeRoutes(patch.modelRoutes ?? raw.modelRoutes) });
    return getSettings();
  }

  async function getImageConfig() {
    const raw = await readSettingsRaw();
    const image = { ...DEFAULT_SETTINGS.image, ...(raw.image || {}) };
    const imageKey = await secrets.decrypt(image.keyCipher);
    const fallbackKey = image.provider === 'openai' ? await secrets.decrypt(raw.api.keyCipher) : '';
    return { ...image, apiKey: imageKey || fallbackKey };
  }

  async function clearKey() {
    const raw = await readSettingsRaw();
    const summary = { ...DEFAULT_SETTINGS.summary, ...(raw.summary || {}) };
    await writeJson('settings.json', {
      ...raw,
      api: { ...raw.api, keyCipher: '' },
      summary: { ...summary, keyCipher: '' }
    });
    return getSettings();
  }

  async function getApiConfig(route = 'narrative') {
    const raw = await readSettingsRaw();
    const {source,model}=modelRoute(raw.modelRoutes,route);
    if(source.startsWith('profile:')){
      const profile=(await readProfiles()).find(p=>p.id===source.slice(8));
      const key=profile?.api?.keyCipher ? await secrets.decrypt(profile.api.keyCipher) : '';
      return profileConfig(profile,key,model);
    }
    if (source === 'summary') {
      const summary = { ...DEFAULT_SETTINGS.summary, ...(raw.summary || {}) };
      const summaryKey = await secrets.decrypt(summary.keyCipher);
      const hasOverride = Boolean(summary.baseURL || summary.model || summaryKey);
      if (hasOverride) {
        return {
          baseURL: summary.baseURL || raw.api.baseURL,
          model: model || summary.model || raw.api.model,
          apiKey: summaryKey || (await secrets.decrypt(raw.api.keyCipher)),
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
      apiKey: await secrets.decrypt(raw.api.keyCipher),
      ...raw.gen,
      channel: raw.api.channel
    };
  }

  async function readProfiles() {
    const list = await readJson('profiles.json', []);
    return Array.isArray(list) ? list : [];
  }

  async function publicProfile(profile) {
    const key = await secrets.decrypt(profile?.api?.keyCipher);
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

  async function listProfiles() {
    const list = await readProfiles();
    const result = [];
    for (const profile of list) result.push(await publicProfile(profile));
    return result.sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
  }

  async function saveProfile(payload = {}) {
    const name = String(payload.name || '').trim();
    const baseURL = String(payload.baseURL || '').trim();
    const model = String(payload.model || '').trim();
    if (!name) throw new Error('请填写方案名称');
    if (!baseURL || !model) throw new Error('Base URL 与模型名不能为空');

    const list = await readProfiles();
    let index = payload.id ? list.findIndex((item) => item.id === payload.id) : -1;
    if (index < 0) index = list.findIndex((item) => item.name === name);
    const existing = index >= 0 ? list[index] : null;

    let keyCipher = existing?.api?.keyCipher || '';
    if (typeof payload.apiKey === 'string' && payload.apiKey.trim()) {
      keyCipher = await secrets.encrypt(payload.apiKey.trim());
    } else if (!existing && payload.useCurrentKey !== false) {
      keyCipher = (await readSettingsRaw()).api.keyCipher;
    }

    const profile = {
      id: existing?.id || randomId(),
      name,
      api: { baseURL, model, keyCipher },
      gen: { ...(await readSettingsRaw()).gen, ...(payload.gen || {}) },
      updatedAt: new Date().toISOString()
    };

    if (index >= 0) list[index] = profile;
    else list.push(profile);
    await writeJson('profiles.json', list);
    return publicProfile(profile);
  }

  async function deleteProfile(id) {
    const list = (await readProfiles()).filter((item) => item.id !== id);
    await writeJson('profiles.json', list);
    return true;
  }

  async function applyProfile(id) {
    const profile = (await readProfiles()).find((item) => item.id === id);
    if (!profile) throw new Error('方案不存在');
    const raw = await readSettingsRaw();
    await writeJson('settings.json', {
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

  async function saveIllustration({ key, dataUrl } = {}) {
    const name = String(key || '');
    if (!isValidIllustrationKey(name)) throw new Error('绘卷 id 不合法');
    const parsed = parseDataUrl(dataUrl);
    if (!parsed) throw new Error('绘卷数据不是合法图片');
    const base64 = String(dataUrl).replace(/^data:image\/[a-z0-9.+-]+;base64,/i, '');
    await fs.writeBase64(`illustrations/${name}.${extensionOf(parsed.mime)}`, base64);
    return { key: name };
  }

  async function loadIllustrations(keys = []) {
    const result = {};
    for (const key of (Array.isArray(keys) ? keys : []).slice(0, 12)) {
      const name = String(key || '');
      if (!isValidIllustrationKey(name)) continue;
      for (const ext of ILLUSTRATION_EXTENSIONS) {
        const base64 = await fs.readBase64(`illustrations/${name}.${ext}`);
        if (!base64) continue;
        result[name] = `data:${mimeOfExtension(ext)};base64,${base64}`;
        break;
      }
    }
    return result;
  }

  async function listSaves() {
    const saves = await listJson('saves');
    return saves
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

  async function getSave(id) {
    return readJson(fileIn('saves', id), null);
  }

  async function putSave(state) {
    if (!state?.id) throw new Error('存档缺少 id');
    const path=fileIn('saves',state.id), text=JSON.stringify(state);
    await serial(()=>protectedWrite(path,text));
    return true;
  }

  async function deleteSave(id) {
    const path=fileIn('saves',id);
    await serial(async()=>{await fs.remove(path+'.bak'); await fs.remove(path);});
    return true;
  }

  async function importSaveData(data) {
    if (!data || typeof data !== 'object' || !data.id || !data.player) {
      throw new Error('不是有效的问道存档文件');
    }
    const next = { ...data };
    if (!next.updatedAt) next.updatedAt = new Date().toISOString();
    await putSave(next);
    return next;
  }

  async function listKind(kind) {
    const items =
      kind === 'lore' ? (await listJson(kind)).map(normalizeLoreEntry) : await listJson(kind);
    return items.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh'));
  }

  async function saveKind(kind, item) {
    if (!item?.id) throw new Error('缺少 id');
    const data = kind === 'lore' ? normalizeLoreEntry(item) : item;
    await writeJson(fileIn(kind, item.id), data);
    return data;
  }

  async function deleteKind(kind, id) {
    await fs.remove(fileIn(kind, id));
    return true;
  }

  async function readLegacy() {
    const raw = (await readJson('legacy.json', {})) || {};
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

  async function awardLegacy(payload = {}) {
    const legacy = await readLegacy();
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
    await protectedWrite('legacy.json',JSON.stringify(legacy));
    return { ok: true, gained, ...legacy };
  }

  async function spendLegacy(cost) {
    const amount = Math.max(0, Math.min(999, Math.round(Number(cost) || 0)));
    const legacy = await readLegacy();
    if (legacy.points < amount) return { ok: false, error: '传承点不足', ...legacy };
    legacy.points -= amount;
    legacy.updatedAt = new Date().toISOString();
    await protectedWrite('legacy.json',JSON.stringify(legacy));
    return { ok: true, spent: amount, ...legacy };
  }

  async function readLoreBooks() {
    const exists = await fs.exists('lore-books.json');
    const state = normalizeBookState(await readJson('lore-books.json', {}));
    if (!exists) await writeJson('lore-books.json', state);
    return state;
  }

  async function listLoreBooks() {
    return readLoreBooks();
  }

  async function listActiveLore() {
    const { activeId } = await readLoreBooks();
    return filterLoreByBook(await listKind('lore'), activeId);
  }

  async function saveLoreBook(payload = {}) {
    const state = await readLoreBooks();
    const requestedId = typeof payload.id === 'string' ? payload.id.trim() : '';
    const existing = requestedId ? state.books.find((book) => book.id === requestedId) : null;

    if (existing) {
      existing.name = uniqueBookName(state.books, payload.name, existing.id);
      await writeJson('lore-books.json', state);
      return { ok: true, book: { ...existing }, books: state.books, activeId: state.activeId };
    }

    const book = {
      id: requestedId || `lorebook_${randomId().slice(0, 8)}`,
      name: uniqueBookName(state.books, payload.name),
      createdAt: new Date().toISOString()
    };
    state.books.push(book);
    if (payload.activate) state.activeId = book.id;
    await writeJson('lore-books.json', state);
    return { ok: true, book, books: state.books, activeId: state.activeId };
  }

  async function setActiveLoreBook(id) {
    const state = await readLoreBooks();
    const bookId = normalizeBookId(id);
    if (!state.books.some((book) => book.id === bookId)) throw new Error('方案不存在');
    state.activeId = bookId;
    await writeJson('lore-books.json', state);
    return { ok: true, books: state.books, activeId: state.activeId };
  }

  async function deleteLoreBook(id) {
    const bookId = String(id || '').trim();
    if (!bookId || bookId === DEFAULT_BOOK_ID) throw new Error('默认方案不可删除');
    const state = await readLoreBooks();
    const index = state.books.findIndex((book) => book.id === bookId);
    if (index < 0) throw new Error('方案不存在');

    state.books.splice(index, 1);
    for (const entry of await listJson('lore')) {
      if (normalizeBookId(entry.bookId) === bookId) await deleteKind('lore', entry.id);
    }
    if (state.activeId === bookId) state.activeId = DEFAULT_BOOK_ID;
    await writeJson('lore-books.json', state);
    return { ok: true, books: state.books, activeId: state.activeId };
  }

  return {
    init,
    getDataPath: () => fs.label || 'wendao-data',
    getSettings,
    setSettings,
    getImageConfig,
    clearKey,
    getApiConfig,
    listProfiles,
    saveProfile,
    deleteProfile,
    applyProfile,
    saveIllustration,
    loadIllustrations,
    listSaves,
    getSave,
    putSave,
    deleteSave,
    importSaveData,
    listKind,
    saveKind,
    deleteKind,
    getLegacy: readLegacy,
    awardLegacy:payload=>serial(()=>awardLegacy(payload)),
    spendLegacy:cost=>serial(()=>spendLegacy(cost)),
    listLoreBooks,
    listActiveLore,
    saveLoreBook,
    setActiveLoreBook,
    deleteLoreBook
  };
}
