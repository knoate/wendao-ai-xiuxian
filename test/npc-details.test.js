import test from 'node:test';
import assert from 'node:assert/strict';
import {applyStateDelta,createGameState,ensureStateDefaults,upsertNpc} from '../src/renderer/js/game/state.js';
import {parseBiography} from '../src/renderer/js/game/ai-biography.js';
import {npcCombat} from '../src/renderer/js/game/npcs.js';
const start=()=>createGameState({name:'萧逸',rootId:'dual',backgroundId:'clan',startSceneId:'qixuanmen_gate'});
const mother={name:'萧母',identity:'萧逸母亲',faction:'天南越国萧家',note:'性格温和慈爱，常年在家中整理草药',life:{goal:'盼孩子平安顺遂'}};
test('剧情称呼转姓名，识别父母，补全空白资料，记忆与旧称仍指向本人',()=>{
 const s=start();
 const narrative='萧母身着青布衣衫，递来药囊。萧父站在门边。';
 s.history.push({role:'assistant',content:narrative});
 applyStateDelta(s,{npcs:[mother,{name:'萧父',identity:'萧家家主',note:'沉稳务实的汉子'}],memoryAdd:[{kind:'event',text:'启程前母亲递来药囊',witnesses:['萧母']}]},{narrative});
 const [m,f]=s.npcs;
 assert.equal(m.alias,'萧母');assert.equal(m.name.length,3);
 assert.equal(f.gender,'男');assert.equal(m.gender,'女');
 assert.ok(f.name.startsWith('萧')&&f.name!==m.name);
 assert.equal(m.personality,'温和慈爱');assert.match(m.appearance,/青布/);
 assert.equal(m.tradeSkill,'辨识药材');
 assert.equal(m.life.goal,mother.life.goal);
 assert.equal(npcCombat(m).hp,0);
 assert.deepEqual(s.memory.events.at(-1).witnesses,[m.name]);
 for(const n of [m,f]){
  assert.ok(n.age>s.player.age && n.realm && n.location && n.life.origin&&n.life.past&&n.life.goal);
 }
 const loaded=ensureStateDefaults(structuredClone(s));
 applyStateDelta(loaded,{npcs:[{name:'萧母',mood:'欣慰',age:42,appearance:'眉间有痣'}]});
 assert.equal(loaded.npcs.length,2);
 assert.equal(loaded.npcs[0].name,m.name);assert.equal(loaded.npcs[0].age,42);
 assert.equal(loaded.npcs[0].appearance,'眉间有痣');
});
test('旧档补全保留编号、技能与见证，重复读档不变',()=>{
 const s=start();
 s.npcs=[{...mother,id:'mother',realm:'不详',age:null}];
 s.memory.events=[{kind:'event',text:'收到盘缠',witnesses:['萧母']}];
 ensureStateDefaults(s);
 const n=structuredClone(s.npcs[0]);
 assert.equal(n.id,'mother');assert.notEqual(n.name,'萧母');
 assert.deepEqual(s.memory.events[0].witnesses,[n.name]);
 assert.equal(n.realm,'凡人');assert.deepEqual(n.skills,[]);
 ensureStateDefaults(s);assert.deepEqual(s.npcs[0],n);
});
test('正文点明姓名优先，身世人物不丢失外貌与生平',()=>{
 const s=start();
 upsertNpc(s,mother,'萧母本名柳含烟，家中排行第二。');
 assert.equal(s.npcs[0].name,'柳含烟');
 const prose='萧逸从小在山下长大，父亲萧长风是个铁匠，平日喜欢在院子里敲打铁器。山雨欲来，父亲终于放下手中的铁锤，让萧逸试试亲手烧制一炉炭。';
 const b=parseBiography(JSON.stringify({clan:'萧家',prose,bonds:[{name:'萧长风',relationship:'父亲',realm:'凡人',appearance:'两臂粗壮',personality:'憨厚',life:{goal:'锻出好剑'}}]}),s);
 assert.equal(b.bonds[0].appearance,'两臂粗壮');assert.equal(b.bonds[0].life.goal,'锻出好剑');
});
test('亲属关系不会默认为陌生，也不继承被观察者的修为',()=>{
 const s=start();
 upsertNpc(s,mother,'萧母看着炼气三层的你。');
 assert.equal(s.npcs[0].relationship,'母亲');
 assert.equal(s.npcs[0].realm,'凡人');
});
test('旧版苏氏保留本姓和称呼，读档及再次出现不重复建人',()=>{
 const s=start();
 s.biography={prose:'母亲苏氏递来一只包袱。',bonds:[{name:'苏氏'}]};
 s.npcs=[{id:'su',name:'苏氏',relationship:'友善',realm:'凡人',identity:'乡民',gender:'男',inferred:{identity:true,gender:true},detailsVersion:1}];
 ensureStateDefaults(s);
 const n=s.npcs[0];
 assert.match(n.name,/^苏..$/);
 assert.equal(n.alias,'苏氏');
 assert.equal(n.gender,'女');
 assert.equal(n.identity,'母亲');
 assert.equal(s.biography.bonds[0].name,n.name);
 const saved=n.name;
 ensureStateDefaults(s);
 upsertNpc(s,{name:'苏氏',mood:'欣慰'});
 assert.equal(s.npcs.length,1);
 assert.equal(s.npcs[0].name,saved);
});
test('新身世套名同步到正文年表，保留原有姓名与复姓',()=>{
 const s=start();
 const prose='萧远山是家中掌事的伯父，萧怀安平日守着玉矿的账房。母亲苏氏在院里晾晒药草，叮嘱你出门在外要懂得照顾自己。你从小就在这座老宅中长大。';
 const bio=parseBiography(JSON.stringify({clan:'萧家',prose,bonds:['萧远山','萧怀安','苏氏'].map(name=>({name,relationship:'友善'})),timeline:[{age:5,text:'萧怀安教你写字'}]}),s);
 assert.doesNotMatch(bio.prose,/萧远山|萧怀安/);
 for(const n of bio.bonds.slice(0,2)) assert.ok(n.name.startsWith('萧')&&bio.prose.includes(n.name));
 assert.equal(bio.timeline[0].text,bio.bonds[1].name+'教你写字');
 assert.equal(bio.bonds[2].relationship,'母亲');
 upsertNpc(s,{name:'萧远山'});
 upsertNpc(s,{name:'欧阳氏'});
 assert.equal(s.npcs[0].name,'萧远山');
 assert.match(s.npcs[1].name,/^欧阳..$/);
});
test('姓氏称呼优先采用剧情中的本名或闺名',()=>{
 for(const text of ['母亲苏氏，本名苏晚棠。','母亲苏氏，闺名晚棠。']){
  const s=start();
  upsertNpc(s,{name:'苏氏'},text);
  assert.equal(s.npcs[0].name,'苏晚棠');
  assert.equal(s.npcs[0].alias,'苏氏');
 }
});
