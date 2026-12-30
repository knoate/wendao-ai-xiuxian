import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,upsertNpc,ensureStateDefaults,addItem,countItem,applyStateDelta} from '../src/renderer/js/game/state.js';
import {giftToNpc,tradeNpc} from '../src/renderer/js/game/npc-actions.js';
import {assetActions,settleAsset,purse,put} from '../src/renderer/js/game/npc-assets.js';
import {npcCombat,npcEnemy} from '../src/renderer/js/game/npcs.js';
import {evolveRoster} from '../src/renderer/js/game/npc-turn.js';
import {createSkillManual} from '../src/renderer/js/game/learning.js';

function setup(){
  const s=createGameState({name:'方越',gender:'男',rootId:'dual',backgroundId:'rogue',startSceneId:'qixuanmen_gate'});
  upsertNpc(s,{name:'沈衡',identity:'丹师',location:s.location,realm:'炼气三层',relationship:'友善'});
  const n=s.npcs.find(x=>x.name==='沈衡');
  return {s,n};
}
const qty=(n,id)=>n.assets.bag.find(x=>x.id===id)?.qty||0;
const reload=s=>ensureStateDefaults(JSON.parse(JSON.stringify(s)));
test('赠礼、购回和出售按实际余额与库存双向结算，异地与余额不足不扣款',()=>{
  const {s,n}=setup();
  addItem(s,'iron_sword',1);
  assert.ok(giftToNpc(s,n,'iron_sword').ok);
  assert.equal(qty(n,'iron_sword'),1);
  s.player.stones=0;
  assert.ok(!tradeNpc(s,n,'iron_sword',true).ok);
  s.player.stones=200;
  const total=purse(n)+200;
  assert.ok(tradeNpc(s,n,'iron_sword',true).ok);
  assert.ok(!tradeNpc(s,n,'iron_sword',true).ok);
  assert.ok(tradeNpc(s,n,'iron_sword',false).ok);
  assert.equal(purse(n)+s.player.stones,total);
  const loaded=reload(s).npcs.find(x=>x.name===n.name);
  assert.equal(qty(loaded,'iron_sword'),1);
  assert.equal(loaded.assets.log.length,3);
  n.location='远山';
  assert.ok(!tradeNpc(s,n,'iron_sword',true).ok);
});
test('剧情转交只落一笔，库存不足不能凭空赠送，意向不转移',()=>{
  const {s,n}=setup();
  const before=countItem(s,'heal_pill');
  const gain={addItems:[{id:'heal_pill',qty:1}]};
  for(let i=0;i<2;i++)applyStateDelta(s,gain,{narrative:'沈衡将一颗疗伤丹递给你。'});
  assert.equal(countItem(s,'heal_pill'),before+1);
  assert.equal(qty(n,'heal_pill'),0);
  applyStateDelta(s,{removeItems:[{id:'heal_pill',qty:1}]},{narrative:'你将疗伤丹送给沈衡。'});
  assert.equal(qty(n,'heal_pill'),1);
  assert.equal(countItem(s,'heal_pill'),before);
});
test('换装进入战斗，旧物归还背包，NPC 学完手札后读档仍会使用',()=>{
  const {s,n}=setup();
  const old=npcCombat(n).atk;
  put(n,'iron_sword');
  const choice=assetActions(s,n).find(o=>o.type==='wear');
  assert.ok(settleAsset(s,n,choice));
  assert.equal(qty(n,'iron_sword'),0);
  assert.ok(npcCombat(n).atk>old);
  s.time.day++;
  s.customItems.frost={name:'霜刃',kind:'equipment',slot:'weapon',bonus:{atk:7}};
  put(n,'frost');
  assert.ok(settleAsset(s,n,assetActions(s,n).find(o=>o.type==='wear')));
  assert.equal(qty(n,'iron_sword'),1);
  s.turn++;s.time.day++;
  const manual=createSkillManual(s,{name:'飞雪剑意',type:'attack',power:45});
  assert.ok(giftToNpc(s,n,manual.id).ok);
  assert.ok(settleAsset(s,n,assetActions(s,n).find(o=>o.type==='read')));
  const t=reload(s).npcs.find(x=>x.name===n.name);
  assert.equal(qty(t,manual.id),0);
  assert.ok(npcEnemy(t).skills.some(x=>x.name==='飞雪剑意'));
  assert.equal(t.assets.worn.weapon,'frost');
  assert.equal(npcCombat(t).atk,npcCombat(n).atk);
});
test('同地人物自主买卖时双方守恒，过期指令不重复扣除',()=>{
  const {s,n}=setup();
  upsertNpc(s,{name:'柳青',identity:'药师',realm:'炼气三层',location:s.location});
  const b=s.npcs.find(x=>x.name==='柳青');
  b.course={herbs:0};
  put(n,'spirit_herb');
  const total=purse(n)+purse(b);
  const sell=assetActions(s,n).find(o=>o.type==='sell');
  assert.ok(settleAsset(s,n,sell));
  assert.ok(!settleAsset(s,n,sell));
  assert.equal(purse(n)+purse(b),total);
  assert.equal(qty(n,'spirit_herb'),0);
  assert.equal(qty(b,'spirit_herb'),1);
});
test('逐人推演由候选编号执行，不能借回复修改玩家财产或自定义数值',async()=>{
  const {s,n}=setup();
  put(n,'iron_sword');
  const balance=s.player.stones;
  const tracker={start(){},finish(){},fail(k,msg){assert.fail(msg)}};
  await evolveRoster(s,{since:{...s.time,hour:0},tracker,request:async msgs=>{
    const ctx=JSON.parse(msgs[1].content);
    const asset=ctx.可执行.find(x=>x[1].includes('青铁剑'))[0];
    return {ok:true,text:JSON.stringify({name:n.name,asset,stones:99999,text:'沈衡仔细端详手中的青铁剑，试了试剑锋。',task:'在院里试剑',next:'擦净剑身'})};
  }});
  assert.equal(n.assets.worn.weapon,'iron_sword');
  assert.equal(s.player.stones,balance);
});

test('旧档不凭空补物资，同名长称与回忆不误记赠礼',()=>{
  const {s,n}=setup();
  delete n.assets;
  const t=reload(s);
  const a=t.npcs.find(x=>x.name===n.name);
  assert.equal(a.assets.bag.length,0);
  assert.equal(purse(a),purse(n));
  addItem(t,'heal_pill',2);
  applyStateDelta(t,{removeItems:[{id:'heal_pill',qty:1}]},{narrative:'你准备把疗伤丹送给沈衡，结果自己服下了。'});
  assert.equal(qty(a,'heal_pill'),0);
  upsertNpc(t,{name:'沈衡之',identity:'医师',location:t.location,realm:'炼气三层'});
  applyStateDelta(t,{removeItems:[{id:'heal_pill',qty:1}]},{narrative:'你把疗伤丹送给沈衡之。'});
  assert.equal(qty(a,'heal_pill'),0);
  assert.equal(qty(t.npcs.find(x=>x.name==='沈衡之'),'heal_pill'),1);
});
