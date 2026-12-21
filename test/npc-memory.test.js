import test from 'node:test';
import assert from 'node:assert/strict';
import { createGameState, ensureStateDefaults } from '../src/renderer/js/game/state.js';
import { buildSnapshot } from '../src/renderer/js/game/prompt.js';

function makeState() {
  return createGameState({
    name: '记忆试炼者',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'rogue',
    startSceneId: 'caixia_wilds'
  });
}

test('旧存档会从既有对话中补录多次出现的角色档案', () => {
  const state = makeState();
  state.flags.autoSpeakersMigrated = false;
  state.history = [
    {
      role: 'assistant',
      content:
        '周崇文（笑）：「这位师弟面生得很。」\n\n韩执事（平淡）：「什么灵根？」\n\n周崇文（平静）：「往后多走动。」'
    }
  ];

  ensureStateDefaults(state);
  const zhou = state.npcs.find((npc) => npc.name === '周崇文');
  assert.ok(zhou);
  assert.match(zhou.note, /已相识/);
  assert.equal(state.npcs.some((npc) => npc.name === '韩执事'), false);

  const snapshot = buildSnapshot(state);
  assert.match(snapshot, /周崇文/);
  assert.match(snapshot, /已相识/);

  state.npcs = state.npcs.filter((npc) => npc.name !== '周崇文');
  ensureStateDefaults(state);
  assert.equal(state.npcs.some((npc) => npc.name === '周崇文'), false);
});
