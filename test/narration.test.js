import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import { buildChoiceMessages, buildMessages } from '../src/renderer/js/game/prompt.js';
import { parseChoiceList, extractChoices } from '../src/renderer/js/game/protocol.js';
import { storyMessages, parseBattleStory } from '../src/renderer/js/game/battle-story.js';
import {
  cleanChoices, narrativePrefs, lengthRange, scenePhase, repeatedPhrases, narrativeGuide
} from '../src/renderer/js/game/narration.js';

function setup() {
  const state = createGameState({name:'云岚',rootId:'dual',backgroundId:'rogue'});
  state.history = [];
  return state;
}
const story = content => ({role:'assistant',content});
const act = content => ({role:'user',content});

test('旧设置安全回退，篇幅有界，玩家代演默认禁止',()=>{
  assert.equal(narrativePrefs({person:'任意文字'}).person,'跟随预设');
  assert.equal(narrativePrefs().agency,'禁止');
  assert.equal(lengthRange(),undefined);
  assert.deepEqual(lengthRange({length:'自定义',words:4500}),[2700,3000]);
  assert.deepEqual(lengthRange({length:'详细'}),[600,1000]);
});

test('叙事指引适用于分阶段与单请求，保留原输入、对话格式与状态约束',()=>{
  const state = setup();
  state.history = [story('【柳七（低声）】「别惊动他们。」')];
  const narration = {style:'凡人修仙',person:'第三人称',pace:'慢热',length:'详细',choices:'5'};
  for(const narrativeOnly of [false,true]) {
    const {messages} = buildMessages({state,userInput:'我再问一句？',loreEntries:[],narration,narrativeOnly});
    const rules = messages.filter(m=>m.role==='system').map(m=>m.content).join('\n');
    assert.match(rules,/凡人修仙/);
    assert.match(rules,/第三人称，以“云岚”/);
    assert.doesNotMatch(rules,/默认以第二人称|300～600/);
    assert.match(rules,/600～1000/);
    assert.match(rules,/慢热 · 交谈/);
    assert.match(rules,/上段发言者：柳七/);
    assert.match(rules,/5个具体行动/);
    assert.match(rules,/不增写其动作/);
    assert.equal(messages.filter(m=>m.role==='user').at(-1).content,'我再问一句？');
    assert.equal(rules.includes('本回合只写正文'),narrativeOnly);
  }
});

test('避重只分析近期旁白，增强模式发现同一分句，不改动历史',()=>{
  const phrase='石阶上落满松针';
  const h=[act('不能拿我的话去重。不能拿我的话去重。'),
    story('【云舟】「你今天还会再来吗？」\n风停之后，'+phrase+'。'),
    story('【云舟】「你今天还会再来吗？」\n山门重开，'+phrase+'。')];
  const copy=structuredClone(h);
  assert.deepEqual(repeatedPhrases(h,true),[phrase]);
  assert.deepEqual(repeatedPhrases([...h,...Array(12).fill(act('走'))],true),[]);
  assert.ok(!narrativeGuide({history:h},'走',{polish:'关闭'}).includes('近期反复'));
  assert.deepEqual(h,copy);
});

test('根据行动和历史判断节奏，连续问答需有进展，战后休整不强行开战',()=>{
  const h=[act('询问下落'),story('尚不清楚。'),act('追问去向'),story('他摇了摇头。')];
  assert.match(narrativeGuide({history:h},'请教修炼之法'),/明确答复/);
  const fight=[{...story('强敌败走。'),kind:'battle'}];
  assert.equal(scenePhase(fight,'继续。'),'余韵');
  assert.equal(scenePhase(fight,'坐下疗伤'),'沉淀');
  assert.equal(scenePhase(fight,'拔剑迎战'),'高潮');
  assert.equal(scenePhase([story('脚步声逼近。')],'继续'),'紧张');
  assert.equal(scenePhase([], '查看山门'),'探索');
  assert.equal(scenePhase([], '购买灵草'),'日常');
});

test('五项抉择可解析、去重、存档与重新加载',()=>{
  const values=['向掌柜打听','观察来客','检查行囊','坐下调息','退至门外'];
  const reply='风铃轻响。\n【抉择】'+values.map((s,i)=> (i+1)+'. '+s).join(' ');
  assert.deepEqual(extractChoices(reply),{body:'风铃轻响。',choices:values});
  assert.deepEqual(parseChoiceList(JSON.stringify(values)),values);
  assert.deepEqual(parseChoiceList('甲、向掌柜打听\n乙、观察来客\n丙、检查行囊\n丁、坐下调息\n戊、退至门外'),values);
  assert.deepEqual(cleanChoices(['观察来客','观察来客。','自由输入','退至门外','坐下调息'],{choices:2}),['观察来客','退至门外']);
  const state=setup();
  state.history=[{...story('风铃轻响。'),choices:values}];
  ensureStateDefaults(state);
  assert.deepEqual(state.history[0].choices,values);
});

test('关闭选项跳过独立生成，战后可只返回正文与余波',()=>{
  const state=setup();
  const narration={choices:'关闭',person:'第一人称'};
  assert.deepEqual(buildChoiceMessages({state,narration}),[]);
  assert.deepEqual(cleanChoices(['去集市'],narration),[]);
  const report={outcome:'得胜'};
  const messages=storyMessages(state,report,'',narration);
  assert.match(messages[0].content,/第一人称/);
  assert.match(messages[0].content,/空数组/);
  const json=JSON.stringify({scene:'剑锋偏转。',aftermath:'山谷复归沉静。',choices:[]});
  assert.deepEqual(parseBattleStory(json,report,narration).choices,[]);
  assert.equal(parseBattleStory(json,report),null);
});

test('重新生成选项参考随身资源和上一组选项',()=>{
  const state=setup();
  const messages=buildChoiceMessages({state,previous:['叩响木门'],narration:{choices:'5'}});
  assert.match(messages[0].content,/5个具体行动/);
  assert.match(messages[1].content,/随身物品/);
  assert.match(messages[1].content,/叩响木门/);
});

test('校验结算后的可用资源，保留求教、买药与未知剧情行动',()=>{
  const state=setup();
  state.customSkills={'紫霄剑诀':{active:{power:20,cost:10}}};
  state.player.skills=[];
  state.inventory=[];
  const options=['施展「紫霄剑诀」','服下一枚疗伤丹','求教紫霄剑诀','买下疗伤丹','使用密室钥匙'];
  assert.deepEqual(cleanChoices(options,{choices:5},state),options.slice(2));
  state.player.skills.push('紫霄剑诀');
  state.inventory.push({id:'heal_pill',qty:1});
  assert.deepEqual(cleanChoices(options,{choices:5},state),options);
});
