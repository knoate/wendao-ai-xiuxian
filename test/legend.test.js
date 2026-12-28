import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,gainExp,equipItem,addSkill,upsertNpc,upsertBeast,countItem,applyStateDelta} from '../src/renderer/js/game/state.js';
import {TRAITS,SKILLS,traitTierOf,makeEnemy,maxHp} from '../src/renderer/js/game/stats.js';
import {LEGENDS,legendaryContext,legendConflict} from '../src/renderer/js/game/legend.js';
import {foresee,invokeLegend} from '../src/renderer/js/game/legend-actions.js';
import {battleAction,finishBattle,createBattle,previewStrike} from '../src/renderer/js/game/battle.js';
import {breakthroughInfo} from '../src/renderer/js/game/breakthrough.js';
import {sellItem} from '../src/renderer/js/game/economy.js';
import {nourishRelic} from '../src/renderer/js/game/heritage.js';
import {rollTravelEvent} from '../src/renderer/js/game/travel-events.js';
import {rollCheck,autoCheckFor} from '../src/renderer/js/game/check.js';
import {learnNpcSkill} from '../src/renderer/js/game/skills.js';
import {studyManual,createSkillManual} from '../src/renderer/js/game/learning.js';
import {toggleCompanion} from '../src/renderer/js/game/npc-actions.js';

const start=(...traitIds)=>createGameState({name:'方越',gender:'男',rootId:'dual',backgroundId:'rogue',
  startSceneId:'qixuanmen_gate',traitIds,immuneElement:'water',creation:{mode:'free'},worldSettings:{societySeed:'world13'}});
const load=s=>ensureStateDefaults(JSON.parse(JSON.stringify(s)));
const foe=(element='metal')=>({...makeEnemy(0,0,7),name:'一阶妖狼',skills:[],element,hp:2000,maxHp:2000,exp:0,stones:5});

test('传说新增二十四项，逐项检查价格、开局和读档，保留原有命格',()=>{
  assert.equal(LEGENDS.length,24);
  assert.equal(TRAITS.filter(t=>t.tier==='legend').length,26);
  assert.equal(new Set(TRAITS.map(t=>t.id)).size,TRAITS.length);
  for(const t of LEGENDS){
    assert.equal(traitTierOf(t).points,25);
    const s=load(start(t.id));
    assert.ok(s.player.traits.includes(t.id));
    assert.ok(legendaryContext(s).includes(t.name));
    for(const skill of t.skills||[]) assert.ok(s.player.skills.includes(skill));
  }
  const old=start('lone_star');
  assert.equal(legendaryContext(old),'');
  upsertNpc(old,{name:'老友',affinity:50});
  assert.equal(load(old).npcs.find(n=>n.name==='老友').affinity,50);
});

test('武夫和医者的限制覆盖传授、残卷和剧情，体术无需灵力，冲突组合给出提示',()=>{
  const s=start('martial_only');
  assert.equal(addSkill(s,'火球术'),false);
  assert.equal(learnNpcSkill(s,{name:'灵火术',type:'attack',power:10}).ok,false);
  applyStateDelta(s,{skills:['火球术','飞星术']});
  assert.ok(!s.player.skills.includes('火球术')&&!s.player.skills.includes('飞星术'));
  const book=createSkillManual(s,{name:'灵焰诀',type:'attack',element:'fire',power:20},'残卷');
  assert.equal(studyManual(s,book.id).ok,false);
  assert.equal(countItem(s,book.id),1);
  const b=createBattle(s,foe());
  b.playerSpirit=0;
  assert.ok(battleAction(s,b,'skill','裂岳拳').events.some(e=>e.skill==='裂岳拳'));
  assert.match(legendConflict(['martial_only','arcane_master']),/一介武夫/);
  const h=start('benevolent_healer');
  assert.equal(addSkill(h,'火球术'),false);
  const a=createBattle(h,foe());
  a.playerHp=1;
  const heal=()=>previewStrike(h,a,null,SKILLS.回春灵雨).heal;
  const doubled=heal();
  h.player.traits=[];
  assert.equal(doubled,heal()*2);
  assert.equal(addSkill(h,'九霄雷狱'),false);
});

test('长生寿元和灵契成长不会在读档时重复，先天道胎突破必成，修行倍率生效',()=>{
  const s=start('long_blood','spirit_link');
  const years=start().player.lifespan;
  assert.equal(s.player.lifespan,years*2);
  assert.equal(countItem(s,'heart_mirror'),1);
  assert.equal(sellItem(s,'heart_mirror').ok,false);
  assert.ok(equipItem(s,'heart_mirror').ok);
  nourishRelic(s,'heart_mirror');
  const p=load(load(s)).player;
  assert.equal(p.lifespan,years*2+5);
  assert.equal(p.desire,21);
  assert.equal(breakthroughInfo(start('dao_embryo')).chance,100);
  const exp=id=>{const t=start(id);gainExp(t,10);return t.player.exp;};
  assert.ok(exp('dao_embryo')>exp('lone_star'));
  assert.equal(exp('solitary_star'),exp('dao_embryo'));
  assert.ok(exp('gold_body')<exp('lone_star'));
});

test('开战护盾、群体蛊毒，万兽认主与天魔战后收仆',()=>{
  const s=start('puppet_lord','gu_master','beast_king','demon_born');
  const b=createBattle(s,foe());
  assert.ok(b.playerStatus.shield.value>0);
  assert.equal(b.enemyStatus.poison.turns,3);
  assert.equal(upsertBeast(s,{name:'灵猫',status:'wild'}).beast.status,'bonded');
  assert.equal(learnNpcSkill(s,{name:'太清仙诀',type:'attack',power:10}).ok,false);
  b.enemy.hp=0;b.over=true;b.winner='player';
  finishBattle(s,b,'enslave');
  assert.ok(load(s).beasts.some(n=>n.name==='一阶妖狼·魔仆'&&n.status==='bonded'));
});

test('本命元素吸收和火免生效，凤凰只能重生一次',()=>{
  for(const [id,element] of [['element_body','water'],['phoenix_line','fire']]){
    const s=load(start(id)),b=createBattle(s,foe(element));
    b.playerSpirit=0;
    for(let i=0;i<8;i++) battleAction(s,b,'defend');
    assert.equal(b.playerHp,b.playerMaxHp);
    if(id==='element_body') assert.ok(b.playerSpirit>0);
  }
  const s=start('phoenix_line');
  const suffer=t=>applyStateDelta(t,{hp:-99999,flags:{dead:true}});
  suffer(s);
  assert.ok(!s.flags.dead && s.player.hp===maxHp(s.player,s));
  const t=load(s);
  suffer(t);
  assert.ok(t.flags.dead);
});

test('同一敌人同一骰序下，金身减伤、画中仙脆弱和本命元素相克分别结算',()=>{
  const original=start();
  original.player.rootElements=['earth'];
  original.player.rngSeed=13;
  function damage(...ids){
    const s=structuredClone(original);
    s.player.traits=ids;
    s.player.immuneElement='water';
    const b=createBattle(s,{...foe('earth'),atk:40});
    return battleAction(s,b,'defend').events.find(e=>e.kind==='enemy').damage;
  }
  const base=damage();
  assert.ok(base>0);
  assert.equal(damage('gold_body'),Math.round(base/2));
  assert.ok(Math.abs(damage('element_body')-base*2)<=1);
  assert.ok(Math.abs(damage('paint_immortal')-base*1.5)<=1);
  assert.ok(Math.abs(damage('element_body','gold_body')-base)<=1);
});

test('窃天者的气运不会重复结算，切磋不能窃运',()=>{
  const s=start('fortune_thief');
  s.player.rngSeed=2;
  const before=s.player.luck;
  const b=createBattle(s,foe());
  b.enemy.hp=0;b.over=true;b.winner='player';
  finishBattle(s,b);
  finishBattle(s,b);
  assert.equal(s.player.luck,before+1);
  const spar=createBattle(s,foe());
  spar.mode='spar';spar.enemy.hp=0;spar.over=true;spar.winner='player';
  finishBattle(s,spar);
  assert.equal(s.player.luck,before+1);
});

test('剑骨提高近战，法道宗师以法攻出手，灾星随战局变强',()=>{
  const s=start(), b=createBattle(s,foe());
  const peak=()=>previewStrike(s,b,b.enemy).max;
  const base=peak();
  s.player.traits=['blade_bone'];
  assert.ok(peak()>base);
  s.player.traits=['arcane_master'];
  const magic=peak();
  s.player.combat.atk+=100;
  assert.equal(peak(),magic);
  s.player.combat.mAtk+=100;
  assert.ok(peak()>magic);
  s.player.traits=['ill_star'];
  const first=peak();
  b.turn=10;
  assert.ok(peak()>first);
});

test('天命善缘、灾星遇伏，交涉与识破幻术不受最差骰影响',()=>{
  const event=id=>rollTravelEvent({player:start(id).player,random:()=>.25});
  assert.equal(event('lone_star'),null);
  assert.ok(event('fortune_child'));
  assert.equal(rollTravelEvent({player:start('ill_star').player,random:()=>.15}).kind,'ambush');
  for(const [id,text] of [['charm_body','说服守门人'],['spell_eye','看破幻术']]){
    const s=start(id),check=rollCheck(s,{...autoCheckFor(text,s),rng:{int:()=>1}});
    assert.equal(check.success,true);
    assert.notEqual(check.critical,'fail');
  }
});

test('忘情和孤星限制结伴，入梦和参修可分别使用，推演不消耗资源',()=>{
  for(const id of ['no_emotion','solitary_star']){
    const s=start(id);
    upsertNpc(s,{name:'陈清',affinity:60});
    const n=s.npcs.find(n=>n.name==='陈清');
    assert.equal(n.affinity,0);
    assert.equal(toggleCompanion(s,n).ok,false);
  }
  const s=start('cause_sight','charm_body','dream_walker');
  const name='陈清';
  upsertNpc(s,{name,location:s.location,realm:'炼气一层',affinity:30});
  const before=JSON.stringify(s);
  const demonBefore=s.player.heartDemon;
  assert.ok(foresee(s,'神识探查'));
  assert.equal(JSON.stringify(s),before);
  assert.ok(invokeLegend(s,'dream_walker','read',name).ok);
  assert.equal(s.player.heartDemon,demonBefore+1);
  assert.ok(invokeLegend(s,'charm_body','share',name).ok);
  const t=load(s),n=t.npcs.find(n=>n.name===name);
  assert.ok(n.dreamSeen && n.destiny.effort>0);
  assert.ok(t.storyEvents.some(e=>e.fact.includes('共同参修')));
  assert.equal(invokeLegend(t,'dream_walker','haunt',name).ok,false);
  t.turn++;
  assert.ok(invokeLegend(t,'dream_walker','haunt',name).ok);
  assert.equal(n.dreamDelay,3);
  assert.ok(invokeLegend(t,'charm_body','drain',name).ok);
  assert.equal(n.destiny.effort,0);
});

