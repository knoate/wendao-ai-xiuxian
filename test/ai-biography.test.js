import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,settleSagaFight} from '../src/renderer/js/game/state.js';
import {biographyMessages,parseBiography,drawLifeTone} from '../src/renderer/js/game/ai-biography.js';
import {biographyText} from '../src/renderer/js/game/biography.js';
import {localOpening,openingMessages} from '../src/renderer/js/game/opening.js';
import {sagaOffers,sagaChoices} from '../src/renderer/js/game/quest-sagas.js';

const start=(draft,prologue='origin')=>createGameState({name:'沈遥',gender:'女',rootId:'dual',
  backgroundId:'rogue',startSceneId:'qixuanmen_gate',creation:{},
  biographyDraft:draft??null,prologue});
const data={clan:'听潮坊',prose:'你在山脚下的听潮坊修补旧伞。常来买伞的林舟发现你只看一遍就能记住伞骨上的细纹，便托你复原一把从水里捞出的旧伞。伞上的纹路拼起来，恰好是山中那条不见了的栈道。',
  bonds:[{name:'林舟',relationship:'旧客',identity:'船工',age:37,stones:50000}],
  timeline:[{age:9,text:'开始修伞'},{age:9999,text:'未来'}]};
const parse=d=>parseBiography(JSON.stringify(d),start());
test('空白命卷无模板人物、旧事和固定年龄要求',()=>{
  const s=start();
  assert.equal(biographyText(s),'');
  assert.equal(sagaOffers(s).some(x=>x.key==='oldDebt'),false);
  assert.doesNotMatch(localOpening(s).text,/竹哨|同窗反目|残印之谜|undefined/);
  assert.equal(parseBiography('请求失败',s),null);
  assert.equal(parse({...data,prose:'<state>'+data.prose}),null);
  const facts={出生点:s.location,出身:s.opening.backgroundName,命格:['过目不忘']};
  assert.deepEqual(JSON.parse(biographyMessages(facts)[1].content),facts);
});
test('AI 身世在读档、故人、序章和后续剧情保持一致，过滤越权属性和未来事件',()=>{
  const draft=parse(data);
  assert.equal(draft.bonds[0].stones,undefined);
  assert.equal(draft.timeline.length,1);
  const s=ensureStateDefaults(JSON.parse(JSON.stringify(start(draft))));
  assert.ok(s.npcs.some(n=>n.name==='林舟'));
  assert.ok(localOpening(s).text.includes(data.prose));
  assert.doesNotMatch(localOpening(s).text,/念及故人|又盘算了一遍/);
  assert.ok(openingMessages(s)[1].content.includes(data.prose));
  assert.ok(biographyText(s).includes(data.prose));
  assert.equal(sagaOffers(s).some(x=>x.key==='oldDebt'),false);
});
test('旧事可选，联系人必须真实存在，善恶结局沿用模型原文',()=>{
  const hook={title:'听潮旧伞',contact:'林舟',lead:'沿栈道追查伞主',enemy:'拦路贼',light:'物归原主',dark:'私售旧伞'};
  assert.equal(parse({...data,hook,bonds:[]}).quest,undefined);
  const s=start(parse({...data,hook}),'oldDebt');
  const q=s.quests.find(x=>x.arc?.key==='oldDebt');
  assert.ok(localOpening(s).text.includes(hook.lead));
  assert.ok(settleSagaFight(s,{sagaId:q.id,sagaIndex:0},'player'));
  const choices=sagaChoices(s,q);
  assert.ok(choices[0][1].includes(hook.light));
  assert.ok(choices[1][1].includes(hook.dark));
});

test('身世在旧档中直接恢复，历史滚动与普通记忆淘汰后仍可在正文和角色演化中回忆',async()=>{
  const {addMemory,memoryCount,memoryText,originMemory,knownFacts}=await import('../src/renderer/js/game/memory.js');
  const {buildMessages}=await import('../src/renderer/js/game/prompt.js');
  const {buildEvolutionMessages}=await import('../src/renderer/js/game/evolution.js');
  const s=start(parse(data));
  assert.equal(memoryCount(s),1);
  assert.equal(originMemory(start()),'');
  for(let i=1;i<=60;i++){
    s.turn=i;
    s.history.push({role:'assistant',content:'第'+i+'次闭关'});
    addMemory(s,{kind:'event',text:'第'+i+'次出行'});
  }
  s.summary='近日闭关，别无他事。';
  const t=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
  const input='回忆林舟和那把旧伞';
  assert.match(originMemory(t),/听潮坊[\s\S]*9岁开始修伞/);
  assert.match(memoryText(t,{input}),/优先核对下列原文/);
  assert.ok(!memoryText(t,{pendingOnly:true}).includes(data.prose));
  assert.equal(knownFacts(t,'林舟').length,0);
  for(const narrativeOnly of [true,false]){
    const {messages}=buildMessages({state:t,userInput:input,loreEntries:[],narrativeOnly});
    assert.equal(messages.map(m=>m.content).join('').split(data.prose).length,2);
    assert.ok(messages.some(m=>m.content.includes('【长期记忆】')&&m.content.includes(data.prose)));
  }
  assert.ok(JSON.stringify(buildEvolutionMessages('character',{state:t,input,narrative:'你想起了旧伞。'})).includes(data.prose));
});

test('人生底色基础分布、命格与出身倾向、重写不重复',()=>{
  const distribution=(bg,traits=[],previous='')=>{
    const count={};
    for(let i=0;i<100;i++){
      const {name}=drawLifeTone(bg,traits,previous,()=>(i+.5)/100);
      count[name]=(count[name]||0)+1;
    }
    return count;
  };
  const base=distribution('mortal');
  assert.deepEqual(base,{福泽深厚:20,平安顺遂:25,平凡寻道:25,奇遇连连:15,坎坷成长:10,命途多舛:5});
  assert.ok(distribution('clan').福泽深厚>20);
  assert.ok(distribution('rogue').平凡寻道>25);
  for(const id of ['world_child','fortune_child']) assert.ok(distribution('mortal',[id]).福泽深厚>20);
  assert.ok(distribution('mortal',['quest_system']).平安顺遂>25);
  assert.ok(distribution('mortal',['ill_star']).坎坷成长>10);
  for(const name of Object.keys(base)) assert.equal(distribution('clan',[],name)[name],undefined);
});

test('底色随身世存档，不修改人物属性或既有旧档',()=>{
  const draft=parse(data);
  const s=start({...draft,tone:'平安顺遂'});
  const restored=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
  assert.equal(restored.biography.tone,'平安顺遂');
  assert.equal(restored.biography.prose,data.prose);
  const old=start(draft);
  assert.equal(old.biography.tone,undefined);
  assert.equal(old.player.stones,s.player.stones);
  assert.equal(old.player.luck,s.player.luck);
});

test('开局亲族区分同地与远方，保留亲缘记忆，不强派寻亲任务',()=>{
 const family=[
  {name:'沈景川',relationship:'父亲',status:'已故',note:'曾教你修伞'},
  {name:'苏氏',relationship:'母亲',status:'同地',identity:'伞匠',note:'教你挑竹子',age:12},
  {name:'沈棠',relationship:'姐姐',status:'异地',location:'青牛镇'},
  {name:'沈柏',relationship:'弟弟',status:'同地',age:60},
  {name:'沈钧',relationship:'哥哥',status:'失联'}];
 const draft=parse({...data,family});
 const s=ensureStateDefaults(JSON.parse(JSON.stringify(start(draft))));
 assert.equal(s.biography.family.length,5);
 const mother=s.npcs.find(n=>n.relationship==='母亲');
 assert.match(mother.name,/^苏..$/);
 assert.equal(mother.gender,'女');
 assert.ok(mother.age>s.player.age);
 const brother=s.npcs.find(n=>n.relationship==='弟弟');
 assert.equal(brother.gender,'男');
 assert.ok(brother.age<s.player.age);
 assert.ok(!s.npcs.some(n=>['沈景川','沈棠','沈钧'].includes(n.name)));
 assert.match(biographyText(s),/沈景川·已故/);
 assert.match(biographyText(s),/姐姐·沈棠·异地·青牛镇/);
 assert.equal(s.quests.length,0);
});
test('生父母未知时不凭空捏造亲人，抚养者可同地建档',()=>{
 const s=start(parse({...data,family:[{relationship:'生母',status:'身世不明',note:'自幼由养父抚养'},{relationship:'养父',name:'沈舟',status:'同地'}]}));
 assert.match(biographyText(s),/生母·身世不明/);
 assert.equal(s.npcs.filter(n=>n.relationship==='养父').length,1);
 assert.ok(!s.npcs.some(n=>n.relationship==='生母'));
});
