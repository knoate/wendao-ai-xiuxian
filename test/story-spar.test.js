import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, countItem, addItem } from '../src/renderer/js/game/state.js';
import { createBattle, battleAction, finishBattle, previewStrike, enemyIntent } from '../src/renderer/js/game/battle.js';
import { trialEnemy, victoryOptions } from '../src/renderer/js/game/battle-trials.js';
import {matchSpar} from '../src/renderer/js/game/battle-trigger.js';
import {battleReport,followUps} from '../src/renderer/js/game/battle-story.js';
import {reconcileStory} from '../src/renderer/js/game/story-sync.js';

const s={name:'韩照野',npcs:[{name:'沈衡'}]};
test('区分登台、接受邀约、围观和生死战',()=>{
  assert.equal(matchSpar(s,'参加宗门大比','韩照野登上擂台，沈衡抱拳。').contest,true);
  assert.equal(matchSpar(s,'与沈衡切磋','沈衡颔首。').name,'沈衡');
  assert.equal(matchSpar({...s,history:[{role:'assistant',content:'沈衡问你可愿切磋？'}]},'接受','对方摆开架势。').name,'沈衡');
  for(const text of ['你在台下观看宗门大比，比赛正式开始。','沈衡邀你明日切磋。','你报名参加宗门大比。','切磋结束，你收剑入鞘。','生死擂上，比试开始。']){
    assert.equal(matchSpar(s,'继续',text),null);
  }
  const delta={hp:-999,flags:{dead:true}};
  reconcileStory(delta,{state:s,encounter:{spar:true},narrative:''},'map');
  assert.ok(!delta.hp && !delta.flags.dead);
});
for(const path of ['win','lose','yield','limit']){
  test('剧情切磋安全结算 '+path,()=>{
    const state=createGameState({name:'韩照野',rootId:'dual',backgroundId:'rogue'});
    const foe=Object.assign(trialEnemy(state.player,'spar',42),{storySpar:true,name:'沈衡',skills:[],hp:100,maxHp:100,atk:1,def:1});
    const b=createBattle(state,foe);
    b.dice={pool:Array(120).fill(15),index:0,draws:0};
    const before=[state.player.hp,state.player.exp,state.player.stones];
    if(path==='win') foe.hp=1;
    if(path==='lose'){b.playerHp=1;foe.atk=10000;}
    if(path==='limit') b.turn=7;
    if(path==='yield') b.playerStatus.stun={turns:2};
    battleAction(state,b,path==='yield'?'flee':path==='win'?'attack':'charge');
    assert.ok(b.over);
    assert.ok(foe.hp>0 && b.playerHp>0 && !state.flags.dead);
    assert.ok(!b.log.some(e=>e.lethal));
    assert.deepEqual(victoryOptions(state,b),[]);
    const result=finishBattle(state,b);
    assert.equal(result.winner,path==='win'?'player':'enemy');
    assert.deepEqual(before,[state.player.hp,state.player.exp,state.player.stones]);
    assert.equal(result.rewards,null);
    const report=battleReport(state,b,result);
    assert.match(report.facts,/点到为止/);
    assert.match(followUps(report).join(''),/复盘/);
  });
}
