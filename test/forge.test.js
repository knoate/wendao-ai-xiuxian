import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, equipItem, ensureStateDefaults, addItem, countItem } from '../src/renderer/js/game/state.js';
import { craftItem } from '../src/renderer/js/game/economy.js';
import { cultivateRelic, spiritTalk } from '../src/renderer/js/game/learning.js';
import { relicBond, heritageText } from '../src/renderer/js/game/heritage.js';
import { createBattle, battleTools, battleAction, finishBattle, previewStrike } from '../src/renderer/js/game/battle.js';
import { relics } from '../src/renderer/js/game/battle-paths.js';

function start() {
  const s=createGameState({name:'器师',gender:'女',rootId:'dual',backgroundId:'sect'});
  s.player.stones=2000;
  addItem(s,'beast_core',100);
  addItem(s,'spirit_herb',100);
  return s;
}
function forge(s,opts={}) {
  const result=craftItem(s,'craft_natal',10,{name:'明镜',spirit:'阿霄',...opts});
  assert.equal(result.times,1);
  const id=result.item.id;
  assert.ok(equipItem(s,id).ok);
  return id;
}
function duel(s,hp=999) {
  return createBattle(s,{name:'山魈',realm:0,stage:0,hp,maxHp:hp,atk:1,def:0,agi:0,exp:10,stones:1,tier:0});
}
test('非法铭文不扣费，同名法宝器型和灵契独立，重载保留',()=>{
  const s=start();
  const n=countItem(s,'beast_core');
  assert.equal(craftItem(s,'craft_natal',1,{rune:'伪造'}).ok,false);
  assert.equal(s.player.stones,2000);
  const id=forge(s);
  assert.equal(countItem(s,'beast_core'),n-5);
  assert.equal(s.player.stones,1880);
  assert.ok(cultivateRelic(s,id,'bind').ok);
  assert.equal(relics(s,duel(s))[0].element,'thunder');
  const other=forge(s,{shape:'鼎'});
  assert.ok(relics(s,duel(s))[0].ward);
  const copy=JSON.parse(JSON.stringify(s));
  ensureStateDefaults(copy);
  assert.ok(relicBond(copy,id).bound);
  assert.ok(!relicBond(copy,other).bound);
  assert.ok(equipItem(copy,id).ok);
  assert.equal(relics(copy,duel(copy))[0].element,'thunder');
});
test('觉醒、进阶、器灵记忆、传念限次及真实催动取胜',()=>{
  const s=start(), id=forge(s);
  assert.ok(!spiritTalk(s,id,'问','答').ok);
  assert.ok(cultivateRelic(s,id,'bind').ok);
  assert.ok(!cultivateRelic(s,id,'advance').ok);
  for(let i=0;i<3;i++)assert.ok(cultivateRelic(s,id,'feed').ok);
  const b=duel(s,1);
  const power=relics(s,b)[0].power;
  assert.ok(cultivateRelic(s,id,'advance').ok);
  assert.equal(relics(s,b)[0].power,power+9);
  assert.ok(spiritTalk(s,id,'可好','安好').ok);
  assert.ok(spiritTalk(s,id,'再问','无碍').ok);
  assert.equal(relicBond(s,id).trust,33);
  assert.match(heritageText(s),/无碍/);
  assert.ok(battleTools(s,b,b.enemy).find(t=>t.id===id).awake);
  battleAction(s,b,'tool',undefined,'natal');
  assert.equal(b.winner,'player');
  finishBattle(s,b);
  assert.match(heritageText(s),/山魈/);
  assert.equal(s.player.natalMastery[id],1);
  assert.equal(relicBond(s,id).trust,48);
});
test('铭文影响预估伤害与回合回复',()=>{
  const s=start(),id=forge(s),b=duel(s);
  const tool=relics(s,b)[0],skill={element:tool.element,active:{power:tool.power},source:'relic'};
  const boosted=previewStrike(s,b,b.enemy,skill).max;
  s.customItems[id].smith.rune='聚灵';
  assert.ok(boosted>previewStrike(s,b,b.enemy,skill).max);
  b.playerSpirit=0;
  battleAction(s,b,'attack');
  assert.ok(b.playerSpirit>=3);
});
