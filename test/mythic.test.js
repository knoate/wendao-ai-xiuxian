import {dispatchOrder} from '../src/renderer/js/game/system-orders.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,advanceTime,advanceHours,ensureStateDefaults,applyStateDelta,addItem,countItem,removeItem,upsertNpc,travelTo} from '../src/renderer/js/game/state.js';
import {makeEnemy,traitTierOf,TRAITS,traitSummary,advanceCombat,maxHp} from '../src/renderer/js/game/stats.js';
import {createRng} from '../src/renderer/js/util/rng.js';
import {MYTHIC_TRAITS,mythicContext} from '../src/renderer/js/game/mythic.js';
import {invokeGift,systemQuest} from '../src/renderer/js/game/mythic-actions.js';
import {createBattle,battleTools,battleAction,finishBattle,previewStrike} from '../src/renderer/js/game/battle.js';
import {caveFieldStatus,caveFieldYield} from '../src/renderer/js/game/cave.js';
import {plantCaveField,harvestCaveField} from '../src/renderer/js/game/cave-actions.js';
import {artSuccessRate} from '../src/renderer/js/game/proficiency.js';
import {rollTravelEvent} from '../src/renderer/js/game/travel-events.js';
import {studyManual} from '../src/renderer/js/game/learning.js';
import {studyBlock} from '../src/renderer/js/game/story-study.js';
import {isAtMarket,marketStock,buyItem,sellItem} from '../src/renderer/js/game/economy.js';
import {hiddenTruth,publicPath} from '../src/renderer/js/game/ensemble.js';
const start=(...traitIds)=>createGameState({name:'方越',gender:'男',rootId:'dual',backgroundId:'rogue',
  startSceneId:'qixuanmen_gate',traitIds,creation:{mode:'free'},rngSeed:20261228});
const world=(seed,...traitIds)=>createGameState({name:'方越',gender:'男',rootId:'dual',backgroundId:'rogue',
  startSceneId:'qixuanmen_gate',traitIds,creation:{mode:'free'},rngSeed:seed});
const load=s=>ensureStateDefaults(JSON.parse(JSON.stringify(s)));
const foe=(skills=[])=>({...makeEnemy(0,0,7),skills,hp:2000,maxHp:2000,exp:0,stones:5});

test('新命格每项 50 点，原有神迹保留，负魅力和属性正确显示',()=>{
  assert.equal(MYTHIC_TRAITS.length,24);
  assert.equal(TRAITS.filter(t=>t.tier==='mythic').length,26);
  assert.equal(new Set(TRAITS.map(t=>t.id)).size,TRAITS.length);
  for(const t of MYTHIC_TRAITS){
    assert.equal(traitTierOf(t).points,50);
    const s=load(start(t.id));
    assert.ok(s.player.traits.includes(t.id));
    assert.ok(mythicContext(s).includes(t.name));
  }
  assert.match(traitSummary(TRAITS.find(t=>t.id==='end_body')),/魅力 -10/);
  assert.equal(mythicContext(start()),'');
});

test('轮回者与金榜赠物只发一次，残篇可学，金榜额外成长',()=>{
  const s=load(start('wheel_return','origin_roll'));
  const manuals=Object.values(s.customItems).filter(d=>d.kind==='manual');
  assert.equal(manuals.length+countItem(s,'old_sword'),2);
  const id=manuals.find(d=>d.name==='鸿蒙开天经残篇').id;
  assert.ok(studyManual(s,id).ok);
  const t=load(s);
  assert.ok(t.player.skills.includes('鸿蒙开天经'));
  assert.equal(countItem(t,id),0);
  const p=t.player, other=structuredClone(p);
  other.traits=[];
  advanceCombat(p,createRng(1));advanceCombat(other,createRng(1));
  for(const k of Object.keys(p.combat)) assert.ok(p.combat[k]>other.combat[k],k);
});

test('世界之子只遇善缘并可反复保命，剧本篡改者跨存档仅一次',()=>{
  const s=start('rewrite_fate');
  const suffer=t=>applyStateDelta(t,{hp:-99999,flags:{dead:true}});
  suffer(s);
  assert.ok(!s.flags.dead && s.player.hp===maxHp(s.player,s));
  const b=load(s);
  suffer(b);
  assert.ok(b.flags.dead);
  const hero=start('world_child');
  suffer(hero);suffer(hero);
  assert.ok(!hero.flags.dead);
  assert.equal(rollTravelEvent({player:hero.player,random:()=>0}).kind,'find');
  assert.equal(rollTravelEvent({player:start('wheel_return').player,random:()=>0}).encounter.name,'轮回宿敌');
  hero.player.age=hero.player.lifespan-1;
  advanceTime(hero,360);
  assert.ok(hero.flags.dead);
});

test('道法自然、掌天瓶按灵田实际时间生效，采收后可复种',()=>{
  const s=start('natural_dao','sky_vial'), plain=start();
  for(const key of ['alchemy','talisman','forge']) assert.ok(artSuccessRate(s,key)>artSuccessRate(plain,key));
  assert.ok(caveFieldYield(s)>caveFieldYield(plain));
  s.cave.owned=true; addItem(s,'spirit_herb',1);
  assert.match(plantCaveField(s).message,/1 小时/);
  assert.equal(caveFieldStatus(s).state,'growing');
  const t=load(s); advanceHours(t,1);
  assert.ok(harvestCaveField(t).ok);
  assert.ok(plantCaveField(t).ok);
  assert.equal(caveFieldStatus(t).state,'growing');
});

test('与道合真按日增长，虚空行者跨越阻隔，三千大道仍需残卷',()=>{
  const s=start('dao_union','void_walker','all_paths');
  advanceTime(s,3);
  assert.ok(s.player.exp>0);
  const n=s.map.nodes.find(n=>n.id!==s.map.currentId);
  n.discovered=false;
  assert.ok(travelTo(s,n.id,'blink').ok);
  assert.equal(s.map.currentId,n.id);
  assert.notEqual(n.discovered,false);
  assert.equal(studyBlock(s,{realm:7,root:'ice',prerequisite:'先天功'}),'');
  assert.match(studyBlock(s,{requiresManual:true}),/残卷/);
});

test('唯一神性招致敌视，观测者能够辨认奇命',()=>{
  let s=null;
  for(let seed=20261228;seed<20261500&&!s;seed+=1){
    const t=world(seed,'sealed_god','seer');
    if(t.ensemble.strangers.some(n=>n.way.fate==='modern')) s=t;
  }
  assert.ok(s,'未找到带现世穿越者的世界种子');
  assert.equal(countItem(s,'sealed_seal'),1);
  upsertNpc(s,{name:'渡真',identity:'佛门僧人'});
  assert.ok(s.npcs.find(n=>n.name==='渡真').affinity<0);
  const n=s.ensemble.strangers.find(n=>n.way.fate==='modern');
  assert.equal(hiddenTruth(n),true);
  assert.match(publicPath(n,s),/现世穿越者/);
});

test('创世、剑制、熔炉校验来源和消耗，所得可读档',()=>{
  const s=start('creation_blood','sword_domain','all_furnace','pangu_heir');
  assert.equal(invokeGift(s,'sword_domain','iron_sword').ok,false);
  const hp=s.player.hp;
  assert.ok(invokeGift(s,'creation_blood','iron_sword').ok);
  assert.ok(s.player.hp<hp);
  removeItem(s,'iron_sword',1);
  assert.ok(invokeGift(s,'sword_domain','iron_sword').ok);
  assert.ok(invokeGift(s,'sword_domain','iron_sword').ok);
  assert.equal(countItem(s,'iron_sword'),2);
  assert.ok(invokeGift(s,'all_furnace',s.player.skills[0],'血脉·盘古遗泽').ok);
  const t=load(s);
  assert.ok(t.customSkills[t.player.skills.at(-1)].active);
  t.player.hp=1;
  assert.equal(invokeGift(t,'creation_blood','heal_pill').ok,false);
  assert.equal(invokeGift(t,'world_trade').ok,false);
});

test('系统任务交付一次，万界商铺可随地交易并使用随身余额',async()=>{
  const s=start('quest_system','world_trade');
  assert.equal(await dispatchOrder(s,null),'');
  const q=systemQuest(s);
  if(!q.ready) addItem(s,q.id,q.qty-countItem(s,q.id));
  assert.ok(invokeGift(s,'quest_system').ok);
  assert.equal(countItem(s,q.id),0);
  assert.equal(invokeGift(s,'quest_system').ok,false);
  assert.equal(load(s).player.miracles.missions,1);
  assert.ok(isAtMarket(s));
  s.player.stones=140;
  assert.ok(marketStock(s).some(row=>row.id==='iron_sword'));
  assert.ok(buyItem(s,'iron_sword').ok);
  assert.equal(s.player.stones,0);assert.equal(buyItem(s,"iron_sword").ok,false);
  assert.ok(sellItem(s,'iron_sword').ok);
  assert.equal(load(s).player.stones,70);
});

test('噬魂、影军和盘古遗泽不重复结算，切磋不计击杀',()=>{
  const s=start('soul_lord','shadow_lord','pangu_heir');
  const b=createBattle(s,foe());
  b.enemy.hp=0; b.over=true;b.winner='player';
  finishBattle(s,b);finishBattle(s,b);
  const t=load(s);
  assert.equal(t.player.miracles.shadows,1);
  assert.deepEqual(t.player.miracles.growth,{atk:2,mAtk:1,mp:1,hp:5,def:1});
  const spar=createBattle(t,foe());
  spar.mode='spar';spar.enemy.hp=0;spar.over=true;spar.winner='player';
  finishBattle(t,spar);
  assert.deepEqual(t.player.miracles,s.player.miracles);
  const next=createBattle(t,foe());
  battleAction(t,next,'defend');
  assert.ok(next.enemy.hp<next.enemy.maxHp);
});

test('言出法随消耗法力止戈，洪荒之体抗毒，摹写神通只消耗一次气血',()=>{
  const s=start('true_word','primordial_body','dao_copy');
  const b=createBattle(s,foe([{name:'腐骨',type:'poison',value:10,turns:3,chance:100}]));
  const before=b.playerSpirit;
  battleAction(s,b,'tool',null,'decree_stop');
  assert.ok(b.playerSpirit<before && !b.imprint);
  battleAction(s,b,'defend');
  assert.equal(b.imprint.name,'腐骨');
  assert.ok(!b.playerStatus.poison);
  b.enemy.skills=[];
  const hp=b.playerHp;
  battleAction(s,b,'tool',null,'imprint');
  assert.ok(b.playerHp<hp && b.enemyStatus.poison);
  assert.ok(!battleTools(s,b,b.enemy).some(t=>t.key==='imprint'));
});

test('终焉魔体预览伤害翻倍，纳米战甲物免且可自愈',()=>{
  const s=start('nano_core','end_body');
  const b=createBattle(s,foe());
  const hit=previewStrike(s,b,b.enemy);
  b.annihilation=false;
  assert.equal(hit.max,2*previewStrike(s,b,b.enemy).max);
  b.playerHp=1;b.enemy.atk=999999;
  for(let i=0;i<8;i++) battleAction(s,b,'defend');
  assert.ok(b.playerHp>1&&!b.over);
  assert.ok(b.log.some(e=>e.text.includes('纳米战甲化解')));
});

test('万界商铺迁移旧余额，剧情收支可持久化',()=>{
  const s=start('world_trade');
  delete s.player.finiteWallet;
  s.player.stones=1_000_000_000;
  assert.equal(load(s).player.stones,start().player.stones);
  s.player.stones=38;
  const next=load(s);
  applyStateDelta(next,{stones:10});
  assert.equal(next.player.stones,48);
  applyStateDelta(next,{stones:-20});
  assert.equal(load(next).player.stones,28);
});

test('万界商铺随正文上架与撤下剧情货物',()=>{
  const s=start('world_trade');
  s.customItems.moon={id:'moon',name:'月华砂',kind:'material',value:12};
  s.history=[{role:'assistant',content:'秘境中发现月华砂'}];
  s.player.stones=92;
  assert.ok(marketStock(s).some(r=>r.id==='treasure_chart'));
  assert.ok(buyItem(s,'moon').ok);
  assert.equal(s.player.stones,68);
  for(let i=0;i<3;i++) s.history.push({role:'assistant',content:'打坐'});
  assert.equal(buyItem(s,'moon').ok,false);
  assert.equal(s.player.stones,68);
});

test('系统派发按近期正文选择目标，存档锁定奖励且只计接令后的胜场',async()=>{
  const s=start('quest_system');
  s.history.push({role:'assistant',content:'山门大比在即'});
  s.flags.battlesWon=7;
  let calls=0;
  const request=async messages=>{
    calls++;
    const info=JSON.parse(messages[1].content);
    assert.ok(info.最新正文.at(-1).includes('大比'));
    const goal=info.候选.find(g=>g.目标.includes('斗法')).goal;
    return JSON.stringify({goal,reward:0,title:'试剑',reason:'大比将至，先行磨砺。',stones:999999});
  };
  const a=dispatchOrder(s,request);
  assert.ok(await dispatchOrder(s,request));
  assert.equal(await a,'');
  assert.equal(calls,1);
  const t=load(s),q=systemQuest(t);
  assert.equal(q.ready,false);
  assert.equal(invokeGift(t,'quest_system').ok,false);
  assert.ok(q.stones<100);
  t.flags.battlesWon++;
  const before=t.player.stones;
  assert.ok(invokeGift(t,'quest_system').ok);
  assert.equal(t.player.stones,before+q.stones);
  assert.equal(invokeGift(t,'quest_system').ok,false);
  assert.ok(await dispatchOrder(t,request));
  assert.equal(calls,1);
  t.turn++;
  assert.equal(await dispatchOrder(t,request),'');
});

test('无系统、无效结果和过期回复均不能派令',async()=>{
  const s=start('quest_system');
  const reply=async()=>JSON.stringify({goal:0,reward:0,title:'求药',reason:'药铺缺货'});
  assert.ok(await dispatchOrder(start(),reply));
  for(const bad of ['错误','{}','{"goal":999,"reward":0,"title":"test","reason":"test"}']){
    assert.ok(await dispatchOrder(s,async()=>bad));
  }
  assert.ok(await dispatchOrder(s,reply,()=>false));
  assert.equal(systemQuest(s),null);
  assert.equal(await dispatchOrder(s,reply),'');
  assert.ok(invokeGift(s,'quest_system','abandon').ok);
  assert.equal(systemQuest(s),null);
  assert.ok(await dispatchOrder(s,reply));
});

test('万界商铺识别中文报价和多件新品，读档后购买、服用与过期',async()=>{
 const {useItem}=await import('../src/renderer/js/game/state.js');
 const s=start('world_trade');
 const content='【紫电培元丹】（一枚）\n售价：下品灵石七十块。\n说明：雷灵根修士服下，增进修为。\n'+'看向第四样东西。'.repeat(350)+'\n【磁暴铁母碎块】\n售价：下品灵石一百二十块。\n说明：可融入飞剑的矿石。';
 s.history=[{role:'user',content:'打开万界商铺，寻找雷系商品'},{role:'assistant',content}];
 s.player.stones=69;
 const [pill,ore]=marketStock(s);
 assert.equal(pill.def.name,'紫电培元丹');
 assert.equal(pill.price,70);
 assert.equal(ore.def.name,'磁暴铁母碎块');
 assert.equal(ore.price,120);
 assert.equal(ore.def.kind,'material');
 assert.match(ore.def.desc,/飞剑/);
 assert.equal(buyItem(s,pill.id).ok,false);
 assert.equal(s.customItems[pill.id],undefined);
 s.player.stones=190;
 assert.ok(buyItem(s,pill.id).ok);
 const t=load(s);
 assert.ok(buyItem(t,ore.id).ok);
 assert.equal(t.player.stones,0);
 assert.equal(countItem(t,ore.id),1);
 assert.equal(countItem(t,pill.id),1);
 const before=t.player.exp;
 assert.ok(useItem(t,pill.id).ok);
 assert.ok(t.player.exp>before);
 assert.equal(countItem(t,pill.id),0);
 for(let i=0;i<3;i++) t.history.push({role:'assistant',content:'回到洞府'});
 assert.ok(!marketStock(t).some(r=>r.id===ore.id));
 assert.equal(countItem(t,ore.id),1);
});
test('商铺只采信正文，最新标价优先，忽略其他商家、抉择和无效价格',()=>{
 const s=start('world_trade');
 s.history=[{role:'assistant',content:'万界商铺【寒玉】售价：九十枚灵石。'},
 {role:'user',content:'【私货】售价：1灵石。'},
 {role:'assistant',content:'万界商铺 **【寒玉】** 标价：80枚下品灵石。\n【无价石】售价：零灵石。【抉择】【玄银】售价：五块灵石。'},
 {role:'assistant',content:'拍卖行【独角石】售价：一百灵石。说明：难得一见。'}];
 const rows=marketStock(s).filter(r=>r.reason.includes('剧情上架'));
 assert.deepEqual(rows.map(r=>[r.def.name,r.price]),[['寒玉',80]]);
});
test('万界报价适配功法、装备和符箓，存档中的报价卡片独立可读',()=>{
 const s=start('world_trade');
 s.history=[{role:'assistant',content:'【《听雷诀》】售价：一千零五枚下品灵石。说明：功法秘籍。\n【青霜剑】售价：九十块灵石。说明：寒铁铸造。\n【冰针符】售价：十五枚灵石。说明：冰系符箓。'}];
 const [book,sword,rune]=marketStock(s);
 assert.equal(book.price,1005);
 assert.equal(book.def.skill.name,'听雷诀');
 assert.equal(sword.def.slot,'weapon');
 assert.equal(rune.def.scroll.element,'ice');
 s.player.stones=1005;
 assert.ok(buyItem(s,book.id).ok);
 assert.equal(marketStock(load(s))[0].id,book.id);
});

test('系统组合派令按接令时的熟练度和背包净增量核验，专属奖励跨存档只发一次',async()=>{
  const s=start('quest_system');
  s.player.proficiency.talisman=18;
  const request=async messages=>{
    const info=JSON.parse(messages[1].content);
    const pick=text=>info.候选.find(g=>g.目标.includes(text)).goal;
    return JSON.stringify({title:'纸上春雷',reason:'采草制墨，试练新符。',goal:pick('符箓熟练'),extra:pick('净增凝露草'),
      gift:{kind:'talisman',name:'霜叶引寒符',desc:'以新采草汁勾出的冰符',power:99999}});
  };
  assert.equal(await dispatchOrder(s,request),'');
  s.player.proficiency.talisman++;
  assert.equal(invokeGift(s,'quest_system').ok,false);
  addItem(s,'spirit_herb',1);
  const t=load(s);
  assert.ok(systemQuest(t).ready);
  assert.ok(invokeGift(t,'quest_system').ok);
  const item=Object.values(t.customItems).find(i=>i.name==='霜叶引寒符');
  assert.ok(item.scroll.power<100);
  assert.equal(countItem(t,item.id),1);
  assert.equal(invokeGift(t,'quest_system').ok,false);
});

test('养伤任务仅在伤势相符时出现，百艺心得实际提升对应熟练度',async()=>{
  const s=start('quest_system');
  s.player.hp=1;
  s.player.proficiency.alchemy=2;
  assert.equal(await dispatchOrder(s,async messages=>{
    const info=JSON.parse(messages[1].content);
    assert.ok(!info.候选.some(g=>g.目标.includes('斗法')));
    const g=info.候选.find(g=>g.目标.includes('恢复至'));
    const reward=info.奖励表[g.奖励表编号].findIndex(x=>x.includes('炼丹心得'));
    return JSON.stringify({goal:g.goal,reward,title:'药香养脉',reason:'先养好伤势。'});
  }),'');
  assert.equal(systemQuest(s).ready,false);
  s.player.hp=maxHp(s.player,s);
  assert.ok(invokeGift(s,'quest_system').ok);
  assert.equal(s.player.proficiency.alchemy,3);
});
