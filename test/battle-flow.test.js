import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState } from '../src/renderer/js/game/state.js';
import { createBattle, battleAction, battleTools, previewStrike, finishBattle, enemyIntent } from '../src/renderer/js/game/battle.js';
import { paths, choosePath } from '../src/renderer/js/game/battle-paths.js';
import { finisher } from '../src/renderer/js/game/battle-flow.js';

function setup(group=false) {
  const s=createGameState({name:'知微',rootId:'dual',backgroundId:'rogue'});
  const foe=name=>({name,realm:0,stage:0,hp:5000,maxHp:5000,atk:1,def:1,agi:1,skills:[]});
  const b=createBattle(s,foe('甲'),group?[foe('乙')]:[]);
  b.testMode=true;
  b.dice={pool:Array(100).fill(17),index:0,draws:0};
  b.playerSpirit=b.playerMaxSpirit=100;
  b.sandboxSkillDefs={
    凝水诀:{name:'凝水诀',element:'water',active:{cost:4,power:12}},
    惊雷落:{name:'惊雷落',element:'thunder',active:{cost:4,power:12}}
  };
  function act(id,key,target) {
    return battleAction(s,b,id,id==='skill'?key:undefined,key,target).events;
  }
  return {s,b,act};
}

test('换招蓄势，重复同招、空放和失效目标不刷斗势',()=>{
  const {s,b,act}=setup();
  const before=structuredClone(b);
  assert.deepEqual(act('finisher'),[]);
  assert.deepEqual(b,before);
  act('attack');act('attack');
  assert.equal(b.flow,1);
  act('defend');act('charge');
  assert.equal(b.flow,3);
  assert.deepEqual(act('finisher',null,'丙'),[]);
  assert.equal(b.turn,4);
  const expected=previewStrike(s,b,b.enemy,finisher(b).skill);
  const hit=act('finisher').find(e=>e.kind==='player');
  assert.ok(hit.damage>=expected.min && hit.damage<=expected.max);
  assert.equal(b.charge,null);
  assert.equal(b.flow,0);
  assert.equal(b.turn,5);
});

test('术法接法宝省灵，法宝接术法增伤，预览不修改进度',()=>{
  const {s,b,act}=setup();
  const mirror=()=>battleTools(s,b,b.enemy).find(t=>t.key==='treasure');
  const price=mirror().cost;
  act('skill','凝水诀');
  assert.equal(b.flow,1);
  assert.equal(mirror().cost,price-2);
  const spirit=b.playerSpirit;
  act('tool','treasure');
  assert.equal(b.playerSpirit,spirit-price+2);
  assert.equal(b.flow,3);
  const skill=b.sandboxSkillDefs.惊雷落;
  const before=structuredClone(b);
  const strong=previewStrike(s,b,b.enemy,skill);
  assert.deepEqual(b,before);
  assert.ok(strong.max>previewStrike(s,{...b,flowLast:null},b.enemy,skill).max);
  assert.ok(act('skill','惊雷落').some(e=>e.reaction==='法器合鸣'));
  assert.equal(mirror().cost,price-2);
  act('defend');
  assert.equal(mirror().cost,price);
});

test('战符独立于法宝，眩晕不放绝式，演武不扣物品',()=>{
  const {s,b,act}=setup();
  const bag=structuredClone(s.inventory);
  act('skill','凝水诀');act('tool','ward_scroll');
  assert.equal(b.flow,2);
  assert.deepEqual(s.inventory,bag);
  act('defend');
  b.playerStatus.stun={turns:1};
  assert.deepEqual(act('finisher'),[]);
  act('wait');
  assert.equal(b.flow,3);
  assert.equal(finishBattle(s,b),null);
});

test('十派绝式各自生效，攻击预览匹配实伤，整轮只扣一次斗势',()=>{
  const all=paths(setup().s,true);
  assert.equal(all.length,10);
  for (const path of all) {
    const {s,b,act}=setup(true);
    assert.ok(choosePath(s,b,path.id));
    b.flow=3;
    b.swordIntent=2;
    b.companionReady=20;
    b.playerSpirit=30;
    b.playerHp=Math.ceil(b.playerMaxHp/2);
    if (path.id==='pill') b.playerStatus.poison={turns:3,value:4};
    if (path.id==='mage'||path.id==='array') b.enemyStatus.wet={turns:2};
    const form=finisher(b);
    const expected=form.skill && previewStrike(s,b,b.enemy,form.skill);
    const events=act('finisher');
    assert.equal(b.flow,0,path.id);
    assert.equal(b.turn,1);
    assert.ok(events.some(e=>e.reaction===form.name));
    const attacks=events.filter(e=>e.kind==='player');
    assert.equal(attacks.length,form.all?2:form.skill?1:0,path.id);
    if (expected) assert.ok(attacks[0].damage>=expected.min && attacks[0].damage<=expected.max,path.id);
    if (path.id==='sword') assert.equal(b.swordIntent,0);
    if (form.ward) assert.ok(events.some(e=>e.status==='shield'));
    if (form.spirit) assert.equal(b.playerSpirit,30+form.spirit);
    if (path.id==='beast') assert.ok(events.some(e=>e.reaction==='合击'));
    if (path.id==='pill') assert.ok(!b.playerStatus.poison);
    if (path.id==='mage') assert.ok(events.some(e=>e.reaction==='雷暴'));
    if (path.id==='array') assert.ok(events.some(e=>e.reaction==='冻结'));
    if (path.id==='blood') assert.ok(events.some(e=>e.heal>0));
  }
});

test('绝式遵循选中目标和护盾，吸血不计算溢出伤害',()=>{
  const {s,b,act}=setup(true);
  choosePath(s,b,'blood');
  b.flow=3;
  b.playerHp=30;
  b.targets[1].status={shield:{turns:3,value:10000}};
  const events=act('finisher',null,'乙');
  assert.equal(b.enemy.hp,5000);
  assert.ok(events.some(e=>e.absorbed>0 && e.target==='enemy'));
  assert.ok(!events.some(e=>e.heal>0));
  b.flow=3;
  b.targets[1].hp=2;
  b.targets[1].status={};
  assert.ok(act('finisher',null,'乙').some(e=>e.heal===1));
});

test('离魂断念封住本轮敌方术法',()=>{
  const {s,b,act}=setup();
  choosePath(s,b,'soul');
  b.testMode=false;
  b.enemy.skills=[{name:'毒烟',chance:100,type:'poison',value:6,turns:3}];
  b.flow=3;
  assert.ok(enemyIntent(b,b.enemy).skill);
  const events=act('finisher');
  assert.ok(events.some(e=>e.reaction==='断念'));
  assert.ok(!b.playerStatus.poison);
});
