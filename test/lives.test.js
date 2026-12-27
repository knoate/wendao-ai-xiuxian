import test from 'node:test';
import assert from 'node:assert/strict';
import {createGameState,ensureStateDefaults,countItem} from '../src/renderer/js/game/state.js';
import {lives,inheritLife} from '../src/renderer/js/game/lives.js';

const fresh=()=>createGameState({name:'归客',gender:'男',rootId:'heaven',backgroundId:'sect'});
test('旧档独立开局，未结局和未解锁不可承印',()=>{
  const a=fresh(),b=fresh();
  assert.equal(lives(a).count,0);
  assert.equal(inheritLife(a,b,'dust'),false);
  a.ending={title:'寿终'};
  assert.equal(inheritLife(a,b,'sky'),false);
  const before=JSON.stringify(a),stones=b.player.stones;
  assert.ok(inheritLife(a,b,'dust'));
  assert.equal(inheritLife(a,b,'dust'),false);
  assert.equal(b.player.stones,stones+20);
  assert.equal(JSON.stringify(a),before);
});
test('道印随存档延续，满百世限制记录数量与灵石加成',()=>{
  let a=fresh();
  a.flags.battlesWon=3;
  for(let i=1;i<=101;i++){
    a.ending={title:'寿终'};
    const b=fresh(), pills=countItem(b,'heal_pill'),stones=b.player.stones;
    assert.ok(inheritLife(a,b,'blade'));
    assert.equal(countItem(b,'heal_pill'),pills+3);
    assert.equal(b.player.stones-stones,[3,10,30,60,100].filter(n=>n<=i).length*10);
    a=JSON.parse(JSON.stringify(b));
    ensureStateDefaults(a);
  }
  assert.equal(lives(a).history.length,100);
  assert.equal(lives(a).history.at(-1).life,2);
  assert.equal(lives(a).count,101);
});
