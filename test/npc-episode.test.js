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

import {evolveRoster,turnMessages} from '../src/renderer/js/game/npc-turn.js';

test('逐人推演覆盖超过三人、异地和同日连续回合，跨年按世界小时计算',async()=>{
 const s=game();
 s.npcs.push(...['柳眉','苏叶','林秋','陈白'].map(name=>({name,realm:'凡人',location:'远村'})),{name:'故人',dead:true});
 s.turn=6;
 const since={year:1,month:12,day:30,hour:23};
 s.time={year:2,month:1,day:1,hour:1};
 const calls=[],labels=[];
 const tracker={start:(k,v)=>labels.push(v),finish(){},fail(k,v){assert.fail(v)}};
 const request=async messages=>{
   const ctx=JSON.parse(messages[1].content);
   calls.push(ctx);
   const name=ctx.人物.姓名;
   return {ok:true,text:JSON.stringify({name,text:name+'在灯下将旧账翻到第'+ctx.回合+'页。',task:'逐行核对旧账',next:'核对另一页账簿'})};
 };
 const opts={since,story:'沈衡翻到一处旧账。主角独自想起前世的秘密。',request,tracker};
 await evolveRoster(s,opts);
 assert.equal(calls.length,5);
 assert.equal(calls[0].经过小时,2);
 assert.match(calls[0].相关片段,/沈衡翻到/);
 assert.equal(calls[1].相关片段,undefined);
 assert.match(labels[4],/陈白 5\/5/);
 await evolveRoster(s,opts);
 assert.equal(calls.length,5);
 const loaded=ensureStateDefaults(JSON.parse(JSON.stringify(s)));
 loaded.turn++;
 await evolveRoster(loaded,{...opts,since:{...s.time}});
 assert.equal(calls.length,10);
 assert.equal(calls[5].经过小时,0);
 assert.match(calls[5].人物.上次[1],/第6页/);
 assert.equal(loaded.npcs[0].turnLife.turn,7);
 assert.equal(JSON.parse(turnMessages(loaded,loaded.npcs[0],{year:1,month:1,day:1,hour:1})[1].content).经过小时,8640);
});
test('单人返回失败不中断后续，保持原状不刷纪事，取消丢弃迟到结果',async()=>{
 const s=game();
 s.npcs.push({name:'苏叶'},{name:'阿青'},{name:'白露'});
 const failed=[];
 let live=true,i=0;
 await evolveRoster(s,{since:s.time,tracker:{start(){},finish(){},fail(k){failed.push(k)}},active:()=>live,
  request:async()=>{
   i++;
   if(i===1) return {ok:true,text:'坏格式'};
   if(i===2) return {ok:true,text:'{"name":"苏叶","unchanged":true}'};
   live=false;
   return {ok:true,text:'{"name":"阿青","unchanged":true}'};
  }});
 assert.equal(i,3);
 assert.equal(failed.length,2);
 assert.equal(s.npcs[0].turnLife.status,'失败');
 assert.equal(s.npcs[1].turnLife.status,'延续');
 assert.equal(s.npcs[1].destiny,undefined);
 assert.equal(s.npcs[2].turnLife,undefined);
});
test('独立推演模式不再要求正文或角色结算捎带人物近况',()=>{
 const state=game();
 assert.doesNotMatch(buildEvolutionMessages('character',{state,individualNpcs:true})[0].content,/npcEpisode/);
 const {messages}=buildMessages({state,loreEntries:[],userInput:'听雨',individualNpcs:true});
 assert.ok(!messages.some(m=>m.content.includes('npcEpisode')));
});

test('只重试第四人，连续失败可再试，过时和已成功的请求不重复结算',async()=>{
 const s=game();
 s.npcs.push(...['林素琴','萧景瑶','萧千山','萧景琛'].map(name=>({name,realm:'凡人'})));
 let target,button;
 const names=[];
 const tracker={start(){},finish(){},fail(key,msg,fn){assert.equal(key,'npc-turn-3');button=fn;}};
 const options={since:{...s.time},story:'院里炉火未熄。',tracker,onRetry:t=>{target=t;},request:async m=>{
   const name=JSON.parse(m[1].content).人物.姓名;
   names.push(name);
   if(name==='萧千山'&&names.length<7) return {ok:true,text:JSON.stringify({name,text:'过短',task:'查看炉火',next:'歇息'})};
   return {ok:true,text:JSON.stringify({name,text:name+'将院中晾晒的药草仔细收好。',task:'收拾药草',next:'检查炉火'})};
 }};
 await evolveRoster(s,options);
 assert.equal(names.length,5);
 button();
 const first=target;
 s.turn++;
 await evolveRoster(s,{...options,retry:first});
 s.turn--;
 assert.equal(names.length,5);
 await evolveRoster(s,{...options,retry:first});
 button();
 assert.notEqual(first,target);
 await evolveRoster(s,{...options,retry:target});
 await evolveRoster(s,{...options,retry:target});
 assert.deepEqual(names.slice(5),['萧千山','萧千山']);
 assert.ok(s.npcs.every(n=>n.turnLife.status==='已演化'&&n.destiny.history.length===1));
});

test('两小时内不写入三天后才发生的事，保留旧记录',async()=>{
  const s=game(),n=s.npcs[0],old=n.destiny?.episode;
  s.time.hour=10;
  const failed=[];
  await evolveRoster(s,{since:{...s.time,hour:8},tracker:{start(){},finish(){},fail(k,v){failed.push(v)}},
    request:async()=>({ok:true,text:JSON.stringify({name:n.name,text:n.name+'三天后，终于核清了整间铺子的旧账。',task:'整理旧账簿',next:'明早去交账'})})});
  assert.ok(failed.includes('近况超出本回合时间'));
  assert.equal(n.destiny?.episode,old);
});
