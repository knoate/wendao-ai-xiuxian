import test from 'node:test';
import assert from 'node:assert/strict';
import {createLlm} from '../src/renderer/js/mobile/llm.js';
import {modelTasks} from '../src/shared/model-routes.js';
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

test('按功能分配模型，默认沿用原接口，同一接口可只替换模型名', async () => {
  const {store,fs}=await freshStore();
  await store.setSettings({baseURL:'https://main.invalid',model:'large',apiKey:'primary-secret',
    summary:{baseURL:'https://light.invalid',model:'small',apiKey:'aux-secret'}});
  assert.equal((await store.getApiConfig('action')).model,'large');
  assert.equal((await store.getApiConfig('map')).model,'small');
  const saved=await store.setSettings({modelRoutes:{
    action:{source:'summary',model:'tiny'},
    items:{source:'narrative'},
    map:{model:'geo'},
    unknown:{model:'bad'},
    narrative:{model:'bad'},
    choices:{source:'narrative',apiKey:'plain-secret',baseURL:'https://unknown.invalid'}
  }});
  assert.equal((await store.getApiConfig()).model,'large');
  assert.equal((await store.getApiConfig('items')).apiKey,'primary-secret');
  const action=await store.getApiConfig('action');
  assert.equal(action.apiKey,'aux-secret');
  assert.equal(action.baseURL,'https://light.invalid');
  assert.equal(action.model,'tiny');
  assert.equal((await store.getApiConfig('map')).model,'geo');
  assert.equal((await store.getApiConfig('character')).model,'small');
  assert.equal(saved.modelRoutes.unknown,undefined);
  assert.ok(!JSON.stringify(saved.modelRoutes).includes('secret'));
  assert.ok(!fs.files.get('settings.json').includes('plain-secret'));
  await store.setSettings({reading:{theme:'ink'}});
  assert.deepEqual((await store.getSettings()).modelRoutes,saved.modelRoutes);
  await store.setSettings({modelRoutes:{}});
  assert.equal((await store.getApiConfig('action')).model,'large');
});

test('独立方案使用自己的接口和密钥，方案失效不回退正文',async()=>{
  const {store}=await freshStore();
  await store.setSettings({model:'big',apiKey:'key-main'});
  const other=await store.saveProfile({name:'测试',model:'little',baseURL:'https://other.invalid',apiKey:'key-other'});
  const source='profile:'+other.id;
  await store.setSettings({modelRoutes:{choices:{source},npc:{source,model:'tiny'}}});
  const selected=await store.getApiConfig('choices');
  assert.equal(selected.model,'little');
  assert.equal(selected.apiKey,'key-other');
  assert.equal(selected.baseURL,'https://other.invalid');
  assert.equal((await store.getApiConfig('npc')).model,'tiny');
  await store.applyProfile(other.id);
  assert.equal((await store.getSettings()).modelRoutes.choices.source,source);
  await store.deleteProfile(other.id);
  const missing=await store.getApiConfig('choices');
  assert.ok(missing.error);
  assert.equal(missing.apiKey,undefined);
});

test('功能请求使用所选模型，三路并行演化日志保留独立用途且不写入密钥',async t=>{
  const {store,fs}=await freshStore();
  const requests=[];
  const original=globalThis.Capacitor;
  t.after(()=>{globalThis.Capacitor=original;});
  globalThis.Capacitor={Plugins:{Wendao:{
    chat:async payload=>{requests.push(payload);return {ok:true,text:'收到'};}
  }}};
  const profile=await store.saveProfile({name:'经济',baseURL:'https://eco.invalid',model:'eco',apiKey:'profile-secret'});
  await store.setSettings({model:'writer',apiKey:'writer-secret',summary:{model:'helper'},modelRoutes:{
    character:{source:'narrative'},map:{source:'profile:'+profile.id},items:{model:'items-only'}
  }});
  const llm=createLlm({store,fs});
  await Promise.all(['character','map','items'].map(route=>llm.chat('evo-'+route+'_abc',[{role:'user',content:'测试'}],{route})));
  const byId=id=>requests.find(r=>r.reqId==='evo-'+id+'_abc');
  assert.equal(byId('character').model,'writer');
  assert.equal(byId('map').model,'eco');
  assert.equal(byId('map').apiKey,'profile-secret');
  assert.equal(byId('items').model,'items-only');
  const {logs}=await llm.logs();
  assert.equal(logs.length,3);
  for(const log of logs){
    assert.equal(log.model,byId(log.route).model);
    assert.equal(log.label,modelTasks.find(task=>task.id===log.route).label);
  }
  assert.ok(!JSON.stringify(logs).includes('-secret'));
  await store.deleteProfile(profile.id);
  assert.equal((await llm.chat('missing',[],{route:'map'})).ok,false);
  assert.equal(requests.length,3);
});

test('手机端接口方案保存高级参数并实际下发，自动回退时不记录额外请求头',async t=>{
 const {store,fs}=await freshStore();
 const requests=[],original=globalThis.Capacitor;
 t.after(()=>{globalThis.Capacitor=original;});
 globalThis.Capacitor={Plugins:{Wendao:{chat:async r=>{
   requests.push(structuredClone(r));
   return r.payload.stream?{ok:false,incompatible:true}:{ok:true,text:'收到'};
 }}}};
 const gen={topP:null,advanced:{headers:{'X-Client':'header-value'},body:{seed:42},json:true,outputLimit:4096}};
 const profile=await store.saveProfile({name:'额外参数',baseURL:'https://relay.invalid',model:'test',apiKey:'dummy',gen});
 await store.setSettings({modelRoutes:{choices:{source:'profile:'+profile.id}}});
 const llm=createLlm({store,fs});
 const r=await llm.chat('test_advanced',[{role:'user',content:'JSON'}],{route:'choices',temperature:0});
 assert.ok(r.ok);
 assert.deepEqual(requests.map(r=>r.payload.stream),[true,true,false]);
 const last=requests.at(-1);
 assert.equal(last.payload.temperature,0);
 assert.equal(last.payload.seed,42);
 assert.equal(last.payload.max_tokens,4096);
 assert.equal(last.payload.top_p,undefined);
 assert.equal(last.headers['X-Client'],'header-value');
 assert.equal(last.payload.response_format.type,'json_object');
 assert.ok(!JSON.stringify(await llm.logs()).includes('header-value'));
});

test('载入方案后叙事与按功能指定的同一方案共用 RPM',async()=>{
 const {prepareChat}=await import('../src/shared/chat-options.js');
 const {store}=await freshStore();
 const p=await store.saveProfile({name:'限速',baseURL:'https://rpm.invalid',model:'test',apiKey:'dummy',gen:{advanced:{rpm:1}}});
 await store.applyProfile(p.id);
 await store.setSettings({modelRoutes:{map:{source:'profile:'+p.id}}});
 await prepareChat(store,[]);
 await assert.rejects(prepareChat(store,[],{route:'map'}),/每分钟/);
});
