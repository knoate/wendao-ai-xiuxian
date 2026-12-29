import {currentTask} from '../src/renderer/js/game/npc-destiny.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {advanceTime,applyStateDelta,createGameState,ensureStateDefaults} from '../src/renderer/js/game/state.js';
import {buildEvolutionMessages,parseEvolutionDelta} from '../src/renderer/js/game/evolution.js';
import {buildMessages} from '../src/renderer/js/game/prompt.js';
import {episodeCandidate,episodePrompt,readEpisode,waitDays,writeEpisode} from '../src/renderer/js/game/npc-episode.js';
import {talkToNpc} from '../src/renderer/js/game/npc-actions.js';
function game(){
  const s=createGameState({name:'清风',gender:'男',rootId:'dual',backgroundId:'rogue'});
  s.npcs=[{name:'沈衡',realm:'结丹初期',age:105,life:{goal:'查清失窃案'},personality:'谨慎',location:s.location}];
  return s;
}
const event={name:'沈衡',text:'沈衡翻检旧账，发现两笔药钱笔迹相同。他收起账簿，暂未声张。',next:'等掌柜回来核对落款'};
test('角色路与单请求模式共享人物演化，地图物品隔离，正文不索要状态块',()=>{
  const state=game();
  const raw=JSON.stringify({npcEpisode:event});
  assert.match(buildEvolutionMessages('character',{state})[0].content,/查清失窃案/);
  for(const k of ['map','items']) assert.equal(parseEvolutionDelta(k,raw).delta.npcEpisode,undefined);
  for(const narrativeOnly of [true,false]){
    const {messages}=buildMessages({state,loreEntries:[],userInput:'静候',narrativeOnly});
    assert.equal(messages.some(m=>m.content.includes('npcEpisode')),!narrativeOnly);
  }
});
test('写入、读档、交谈、轮换、过期与后续衔接',()=>{
  let s=game();
  const before=s.player.stones;
  const raw=JSON.stringify({npcEpisode:{...event,stones:200},npcs:[{name:'沈衡',realm:'元婴中期',age:200}]});
  const {delta}=parseEvolutionDelta('character',raw);
  applyStateDelta(s,delta);
  s=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
  const n=s.npcs[0];
  assert.equal(n.realm,'结丹初期');
  assert.equal(n.age,105);
  assert.equal(s.player.stones,before);
  assert.equal(n.destiny.episode.text,event.text);
  assert.match(currentTask(n,s.time),/核对落款/);
  assert.equal(episodeCandidate(s),undefined);
  assert.match(talkToNpc(s,n).message,/药钱/);
  assert.match(buildMessages({state:s,loreEntries:[],userInput:'问沈衡'}).messages.map(m=>m.content).join(''),/核对落款/);
  advanceTime(s,9);
  assert.equal(waitDays(s,n),1);
  assert.equal(writeEpisode(s,n,{...event,text:event.text+'再查。'}),false);
  advanceTime(s,1);
  assert.match(episodePrompt(s),/核对落款/);
  assert.equal(writeEpisode(s,n,event),false);
  s.npcs.push({name:'死者',dead:true},{name:'青岚'});
  assert.equal(episodeCandidate(s).name,'青岚');
});
test('杜绝跨人物、越阶、死亡与缺失资料的推演',()=>{
  const s=game(),n=s.npcs[0];
  assert.equal(readEpisode({...event,text:'沈衡一日突破至元婴中期。'}),null);
  assert.equal(readEpisode({...event,next:'当场陨落'}),null);
  assert.equal(readEpisode({...event,next:''}),null);
  assert.equal(writeEpisode(s,n,{...event,name:'张三'}),false);
  n.dead=true;
  assert.equal(writeEpisode(s,n,event),false);
});

test('多人推演分开记录当下与打算，名单固定，存档后十日回归日常',()=>{
 const s=game();
 for(const name of ['柳含烟','萧远山','张三']) s.npcs.push({name,realm:'凡人',location:s.location});
 const prompt=episodePrompt(s);
 assert.match(prompt,/柳含烟/);
 assert.doesNotMatch(prompt,/张三/);
 assert.doesNotMatch(episodePrompt(s,s.npcs[1]),/沈衡/);
 const task='比对账簿上两处落款';
 const batch=[{...event,task},{name:'柳含烟',text:'柳含烟挑出受潮的药草，移到廊下。',task:'挑出受潮的药草',next:'明早翻晒余下的药材'},
 {name:'张三',text:'张三提着灯笼查看屋檐漏水。',task:'查看屋檐漏水处',next:'找瓦匠修屋顶'}];
 applyStateDelta(s,parseEvolutionDelta('character',JSON.stringify({npcEpisode:batch})).delta);
 const loaded=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
 const [a,b,,outsider]=loaded.npcs;
 assert.equal(currentTask(a,loaded.time),task);
 assert.equal(currentTask(b,loaded.time),batch[1].task);
 assert.equal(outsider.destiny?.episode,undefined);
 advanceTime(loaded,10);
 assert.ok(a.destiny.history.some(h=>h.kind==='task' && h.text===task));
 assert.notEqual(currentTask(a,loaded.time),task);
 assert.equal(readEpisode({...event,task:'突破至化神期'}),null);
});
