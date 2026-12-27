import test from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from '../src/renderer/js/mobile/store.js';

function memoryFs() {
  const files = new Map();
  return {
    files,
    label: 'memory/wendao-data',
    async readText(path) {
      return files.has(path) ? files.get(path) : null;
    },
    async writeText(path, text) {
      files.set(path, String(text));
    },
    async readBase64(path) {
      return files.has(path) ? files.get(path) : null;
    },
    async writeBase64(path, base64) {
      files.set(path, String(base64));
    },
    async list(dir) {
      const prefix = `${dir}/`;
      return [...files.keys()]
        .filter((key) => key.startsWith(prefix) && !key.slice(prefix.length).includes('/'))
        .map((key) => key.slice(prefix.length));
    },
    async remove(path) {
      files.delete(path);
    },
    async exists(path) {
      return files.has(path);
    },
    async mkdir() {}
  };
}

const cipher = {
  encrypt: async (value) => (value ? `safe:${value}` : ''),
  decrypt: async (value) => (value?.startsWith('safe:') ? value.slice(5) : '')
};

async function freshStore() {
  const fs = memoryFs();
  const store = createStore({ fs, cipher });
  await store.init();
  return { store, fs };
}

test('手机端仓库初始化后写入内置世界书与预设', async () => {
  const { store } = await freshStore();
  const lore = await store.listKind('lore');
  assert.ok(lore.length > 0, '应播种内置世界书');
  const presets = await store.listKind('presets');
  assert.equal(presets.length, 1);
  const books = await store.listLoreBooks();
  assert.equal(books.activeId, 'default');
});

test('设置默认值与 API Key 加密往返', async () => {
  const { store } = await freshStore();
  const initial = await store.getSettings();
  assert.equal(initial.hasKey, false);
  assert.equal(initial.reading.fontSize, 'medium');

  const saved = await store.setSettings({
    baseURL: 'https://api.example.com/v1',
    model: 'demo-model',
    apiKey: 'sk-test-123456',
    reading: { fontSize: 'large', theme: 'amber' }
  });
  assert.equal(saved.baseURL, 'https://api.example.com/v1');
  assert.equal(saved.hasKey, true);
  assert.match(saved.keyHint, /^sk-\*\*\*\*3456$/);
  assert.equal(saved.reading.fontSize, 'large');
  assert.equal(saved.reading.theme, 'amber');

  const config = await store.getApiConfig();
  assert.equal(config.apiKey, 'sk-test-123456');
  assert.equal(config.model, 'demo-model');

  const cleared = await store.clearKey();
  assert.equal(cleared.hasKey, false);
});

test('存档可写入、列出、读取并删除', async () => {
  const { store } = await freshStore();
  const state = {
    id: 'save_1',
    name: '测试道友',
    turn: 3,
    updatedAt: new Date().toISOString(),
    player: { realm: 2, stage: 1, age: 18 },
    location: '青云山',
    summary: '初入仙门'
  };
  await store.putSave(state);
  const list = await store.listSaves();
  assert.equal(list.length, 1);
  assert.equal(list[0].name, '测试道友');
  assert.equal(list[0].realm, 2);

  const full = await store.getSave('save_1');
  assert.equal(full.location, '青云山');

  await store.deleteSave('save_1');
  assert.deepEqual(await store.listSaves(), []);
});

test('导入非法存档会被拒绝，合法存档可导入', async () => {
  const { store } = await freshStore();
  await assert.rejects(() => store.importSaveData({ id: 'x' }), /不是有效的问道存档文件/);
  const imported = await store.importSaveData({
    id: 'save_2',
    player: { realm: 1 },
    name: '外来存档'
  });
  assert.equal(imported.id, 'save_2');
  assert.ok(imported.updatedAt);
  assert.equal((await store.listSaves()).length, 1);
});

test('世界书方案可新建、激活与删除', async () => {
  const { store } = await freshStore();
  const created = await store.saveLoreBook({ name: '洪荒卷', activate: true });
  assert.equal(created.ok, true);
  assert.equal((await store.listLoreBooks()).activeId, created.book.id);

  await store.saveKind('lore', {
    id: 'entry_1',
    bookId: created.book.id,
    title: '洪荒',
    content: '天地初开',
    keys: ['洪荒'],
    enabled: true
  });
  const active = await store.listActiveLore();
  assert.ok(active.some((entry) => entry.id === 'entry_1'));

  await store.setActiveLoreBook('default');
  assert.ok(!(await store.listActiveLore()).some((entry) => entry.id === 'entry_1'));

  await store.deleteLoreBook(created.book.id);
  assert.equal((await store.listLoreBooks()).books.length, 1);
  await assert.rejects(() => store.deleteLoreBook('default'), /默认方案不可删除/);
});

test('传承点获取与消耗', async () => {
  const { store } = await freshStore();
  const awarded = await store.awardLegacy({ points: 40, realm: 3, unlocked: ['a'] });
  assert.equal(awarded.points, 40);
  assert.equal(awarded.runs, 1);
  assert.equal(awarded.bestRealm, 3);

  const spent = await store.spendLegacy(15);
  assert.equal(spent.ok, true);
  assert.equal(spent.points, 25);

  const failed = await store.spendLegacy(999);
  assert.equal(failed.ok, false);
  assert.equal(failed.points, 25);
});

test('绘卷保存后可按 key 读回 data URL', async () => {
  const { store } = await freshStore();
  const dataUrl = 'data:image/png;base64,iVBORw0KGgo=';
  const saved = await store.saveIllustration({ key: 'ill_test', dataUrl });
  assert.equal(saved.key, 'ill_test');

  const images = await store.loadIllustrations(['ill_test', 'ill_missing']);
  assert.equal(images.ill_test, dataUrl);
  assert.equal(images.ill_missing, undefined);
});

test('同一世并发结算和重启重试仅到账一次，下一世独立计数',async()=>{
  const fs=memoryFs(),store=createStore({fs});
  const payload={runId:'life1',points:17};
  await Promise.all([store.awardLegacy(payload),store.awardLegacy(payload),store.spendLegacy(2)]);
  fs.files.set('legacy.json','{');
  const reload=createStore({fs});
  const r=await reload.awardLegacy(payload);
  assert.deepEqual([r.points,r.runs,r.gained],[15,1,0]);
  assert.equal((await reload.awardLegacy({...payload,runId:'life2'})).points,32);
});

test('模拟主文件写到一半断电，恢复完整存档，删除时清除备份',async()=>{
  const fs=memoryFs(),store=createStore({fs});
  const state={id:'slot',player:{realm:1},turn:7};
  await store.putSave(state);
  const write=fs.writeText;
  fs.writeText=async(p,t)=>{
    if(p==='saves/slot.json'){fs.files.set(p,'{"id":');throw Error('写入中断');}
    return write(p,t);
  };
  await assert.rejects(store.putSave({...state,turn:8}));
  const recovered=await store.getSave('slot');
  assert.ok(recovered.fromBackup);
  assert.deepEqual(recovered,state);
  assert.equal((await store.listSaves()).length,1);
  await store.deleteSave('slot');
  assert.equal(await store.getSave('slot'),null);
});

test('传承首次写入中断后能重新结算',async()=>{
  const fs=memoryFs(),store=createStore({fs}),write=fs.writeText;
  fs.writeText=async(p,t)=>{
    if(p==='legacy.json'){fs.files.set(p,'{');throw Error('中断');}
    return write(p,t);
  };
  const payload={runId:'first',points:7};
  await assert.rejects(store.awardLegacy(payload));
  fs.writeText=write;
  assert.equal((await store.awardLegacy(payload)).points,7);
});
