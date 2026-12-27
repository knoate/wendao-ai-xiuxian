import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,addItem,countItem,removeItem} from '../src/renderer/js/game/state.js';
import {roots,seals,registerRune,runeRecipes,traceScore,glyph,prepareArray,arrayPlan} from '../src/renderer/js/game/runes.js';
import {craftItem} from '../src/renderer/js/game/economy.js';
import {createBattle,battleAction,battleTools} from '../src/renderer/js/game/battle.js';

function start(){
  const s=createGameState({name:'符师',gender:'女',rootId:'dual',backgroundId:'sect'});
  s.player.stones=1000;
  addItem(s,'spirit_herb',80);
  addItem(s,'beast_core',40);
  return s;
}
function fight(s,cast=true){
  const enemy=name=>({name,hp:999,maxHp:999,realm:0,stage:0,atk:2,def:0,agi:0,tier:0,
    skills:cast?[{name:'真火',type:'attack',element:'fire',chance:100,power:10}]:[]});
  return createBattle(s,enemy('甲'),[enemy('乙')]);
}
test('十二种符式可收录、批画、读档、斗法，禁止同名或重复组合',()=>{
  const s=start();
  assert.equal(registerRune(s,'fire','chain','疗伤丹').ok,false);
  for(const root of Object.keys(roots)) for(const seal of Object.keys(seals)){
    const r=registerRune(s,root,seal);
    assert.ok(r.ok);
    assert.equal(registerRune(s,root,seal,'同一符式').ok,false);
    assert.equal(craftItem(s,'craft_'+r.id,2).times,2);
  }
  const copy=JSON.parse(JSON.stringify(s));
  ensureStateDefaults(copy);
  assert.equal(runeRecipes(copy).length,12);
  for(const r of runeRecipes(copy)){
    const b=fight(copy),id=r.fixed.id;
    const before=countItem(copy,id);
    const tool=battleTools(copy,b,b.enemy).find(t=>t.id===id);
    assert.equal(tool.blocked,'');
    const {events}=battleAction(copy,b,'tool',null,id);
    assert.equal(countItem(copy,id),before-1);
    if (tool.ward) assert.ok(events.some(e=>e.status==='shield'));
    else if(tool.pattern==='chain') assert.ok(events.some(e=>e.reaction==='连锁'));
    else if(tool.pattern==='bind') assert.ok(events.some(e=>e.reaction==='拘束'));
    else assert.ok(b.enemy.hp<999);
  }
});
test('手绘按轨迹评品，逆画不扣费，落印只扣一次',()=>{
  const s=start(),id=registerRune(s,'thunder','chain').id;
  const path=glyph(s,id);
  assert.equal(traceScore(path,path),100);
  assert.equal(traceScore(path,[[1,1],[1,1]]),0);
  assert.equal(craftItem(s,'craft_'+id,10,{stroke:path.slice().reverse()}).ok,false);
  assert.equal(s.player.stones,1000);
  const result=craftItem(s,'craft_'+id,10,{stroke:path});
  assert.equal(result.times,1);
  assert.equal(result.item.quality,'exquisite');
  assert.equal(countItem(s,id),3);
  assert.equal(s.player.stones,982);
});
test('三才雷阵合计库存，缺符、演武与无施法时不扣，实战一次命中全体',()=>{
  const s=start(),id=registerRune(s,'thunder','burst').id;
  const slots=[id,id,id];
  addItem(s,id,2);
  assert.equal(prepareArray(s,slots).ok,false);
  addItem(s,id,1);
  assert.ok(prepareArray(s,slots).ok);
  removeItem(s,id,1);
  battleAction(s,fight(s),'defend');
  assert.equal(countItem(s,id),2);
  addItem(s,id);
  battleAction(s,fight(s,false),'defend');
  const demo=fight(s);
  demo.testMode=true;
  battleAction(s,demo,'defend');
  assert.equal(countItem(s,id),3);
  assert.ok(arrayPlan(s).ready);
  const b=fight(s);
  const {events}=battleAction(s,b,'defend');
  assert.ok(events.some(e=>e.reaction==='三才雷阵'));
  assert.ok(b.targets.every(t=>t.hp<999));
  assert.equal(countItem(s,id),0);
  assert.equal(arrayPlan(s),null);
});
test('守阵、禁阵、攻阵分流和撤阵',()=>{
  for(const [id,name] of [['ward_scroll','玄武阵'],['seal_scroll','锁灵阵'],['flame_scroll','破军阵']]){
    const s=start(),b=fight(s);
    addItem(s,id,3);
    assert.ok(prepareArray(s,[id,id,id]).ok);
    assert.ok(prepareArray(s,null).ok);
    assert.equal(countItem(s,id),3);
    prepareArray(s,[id,id,id]);
    const {events}=battleAction(s,b,'defend');
    assert.ok(events.some(e=>e.reaction===name));
    if(id==='seal_scroll') assert.ok(events.some(e=>e.text.includes('施法被封')));
    if(id==='ward_scroll') assert.ok(b.playerStatus.shield.value>0);
    assert.equal(countItem(s,id),0);
  }
});
