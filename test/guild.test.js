import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,addItem,countItem,advanceTime,equipItem,unequipItem} from '../src/renderer/js/game/state.js';
import {craftItem} from '../src/renderer/js/game/economy.js';
import {alchemyBonusChance} from '../src/renderer/js/game/proficiency.js';
import {buildSnapshot} from '../src/renderer/js/game/prompt.js';
import {guild,offer,commission,inherit,works,compete,contest,recall,listWork,deliverables} from '../src/renderer/js/game/guild.js';

function start(){
  const s=createGameState({name:'丹师',gender:'女',rootId:'dual',backgroundId:'sect'});
  s.player.stones=1600;
  addItem(s,'spirit_herb',80);
  addItem(s,'beast_core',60);
  return s;
}
function reload(s){
  const copy=JSON.parse(JSON.stringify(s));
  ensureStateDefaults(copy);
  return copy;
}
test('旧档接单，亲制后才可交付，NPC好感、传承与剧情同步',()=>{
  const s=reload(start());
  s.npcs=[{name:'徐隐',affinity:20}];
  s.player.proficiency.alchemy=10;
  addItem(s,'heal_pill',2);
  assert.ok(commission(s,'alchemy','accept').ok);
  assert.match(buildSnapshot(s),/徐隐委托疗伤丹/);
  assert.ok(!commission(s,'alchemy','deliver','heal_pill').ok);
  const item=craftItem(s,'craft_heal').item;
  assert.ok(commission(s,'alchemy','deliver',item.id).ok);
  assert.equal(s.npcs[0].affinity,23);
  assert.ok(!commission(s,'alchemy','deliver',item.id).ok);
  const before=alchemyBonusChance(s);
  assert.ok(inherit(s,'alchemy').ok);
  assert.ok(alchemyBonusChance(s)>before);
  assert.ok(!inherit(s,'alchemy').ok);
  assert.match(buildSnapshot(reload(s)),/回元丹经第1卷/);
});
test('装备换下可交付，旧器不能冒充新制作品，跨旬委托到期',()=>{
  const s=start();
  const old=craftItem(s,'craft_weapon').item;
  commission(s,'forge','accept');
  const fresh=craftItem(s,'craft_weapon').item;
  assert.ok(!commission(s,'forge','deliver',old.id).ok);
  assert.ok(equipItem(s,fresh.id).ok);
  assert.equal(deliverables(s,offer(s,'forge')).length,0);
  const copy=reload(s);
  assert.ok(unequipItem(copy,'weapon').ok);
  assert.ok(commission(copy,'forge','deliver',fresh.id).ok);
  commission(copy,'talisman','accept');
  advanceTime(copy,10);
  assert.equal(guild(copy).orders.talisman,undefined);
  assert.equal(offer(copy,'talisman').recipe,'craft_ward_scroll');
});
test('寄售占用实物，可撤回，读档跨日收款仅一次',()=>{
  const s=start();
  const id=craftItem(s,'craft_heal').item.id;
  const before=countItem(s,id);
  assert.ok(listWork(s,id,1).ok);
  assert.equal(countItem(s,id),before-1);
  assert.ok(!listWork(s,id,1).ok);
  assert.ok(recall(s,0).ok);
  assert.equal(countItem(s,id),before);
  assert.ok(listWork(s,id,1).ok);
  assert.equal(works(s).length,0);
  const price=guild(s).shelf[0].price;
  const copy=reload(s);
  advanceTime(copy,2);
  assert.equal(guild(copy).income,0);
  const stones=copy.player.stones;
  advanceTime(copy,1);
  assert.equal(copy.player.stones,stones+price);
  assert.ok(!recall(copy,0).ok);
  advanceTime(copy,10);
  assert.equal(guild(copy).income,price);
});
test('大会每月仅一次，三门互斥，跨月需重新留样',()=>{
  const s=start();
  craftItem(s,'craft_heal');
  craftItem(s,'craft_flame_scroll');
  const c=contest(s,'alchemy');
  const before=s.player.stones;
  assert.ok(compete(s,'alchemy').ok);
  assert.equal(s.player.stones,before+c.prize);
  assert.ok(!compete(reload(s),'talisman').ok);
  advanceTime(s,30);
  assert.ok(!compete(s,'talisman').ok);
  craftItem(s,'craft_flame_scroll');
  assert.ok(compete(s,'talisman').ok);
});
