import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addItem,
  applyStateDelta,
  autoEquipBest,
  countItem,
  createGameState,
  ensureStateDefaults,
  equipItem,
  inventoryList,
  unequipItem
} from '../src/renderer/js/game/state.js';
import { parseStateDelta } from '../src/renderer/js/game/protocol.js';
import {
  ITEM_SLOTS,
  attackOf,
  equipmentCapacity,
  equipmentCompare,
  equipmentCost,
  equipmentLoad,
  equipmentQuality,
  equipmentScore,
  maxHp
} from '../src/renderer/js/game/stats.js';
import {
  buyItem,
  craftItem,
  forgeQualityOdds,
  isAtMarket,
  maxCraftTimes,
  sellItem
} from '../src/renderer/js/game/economy.js';

function makeState() {
  return createGameState({
    name: '测试道子',
    gender: '男',
    rootId: 'dual',
    backgroundId: 'sect',
    cardId: '',
    presetId: ''
  });
}

test('协议解析动态物品定义并允许同回合获得', () => {
  const { delta, warnings } = parseStateDelta(
    JSON.stringify({
      itemDefs: [
        {
          id: 'blue_sword',
          name: '青霜剑',
          kind: 'equipment',
          desc: '寒霜凝成的长剑。',
          value: 120,
          slot: 'weapon',
          quality: 'exquisite',
          bonus: { atk: 99 }
        },
        { id: 'heal_pill', name: '伪丹', kind: 'consumable', effect: { heal: 10 } },
        { id: 'mystic_herb', name: '玄露草', kind: 'material', value: 12 }
      ],
      addItems: [
        { id: 'blue_sword', qty: 1 },
        { id: 'mystic_herb', qty: 2 }
      ]
    })
  );

  assert.equal(delta.itemDefs.length, 2);
  assert.equal(delta.itemDefs[0].bonus.atk, 20);
  assert.equal(delta.itemDefs[0].quality, 'exquisite');
  assert.equal(delta.itemDefs[1].kind, 'material');
  assert.deepEqual(delta.addItems, [
    { id: 'blue_sword', qty: 1 },
    { id: 'mystic_herb', qty: 2 }
  ]);
  assert.ok(warnings.some((text) => text.includes('物品定义')));
});

test('动态物品写入状态并计入储物袋', () => {
  const state = makeState();
  const parsed = parseStateDelta(
    JSON.stringify({
      itemDefs: [
        { id: 'jade_bell', name: '摄魂铃', kind: 'equipment', slot: 'accessory', bonus: { spirit: 30 } }
      ],
      addItems: [{ id: 'jade_bell', qty: 1 }]
    }),
    { customItems: state.customItems }
  );
  const { changes } = applyStateDelta(state, parsed.delta);
  assert.ok(state.customItems.jade_bell);
  assert.equal(countItem(state, 'jade_bell'), 1);
  assert.ok(changes.some((text) => text.includes('摄魂铃')));
  const entry = inventoryList(state).find((item) => item.id === 'jade_bell');
  assert.equal(entry.kind, 'equipment');
  assert.equal(entry.slot, 'accessory');
});

test('装备与卸下会增减属性并保留物品', () => {
  const state = makeState();
  addItem(state, 'iron_sword', 1);
  const baseAtk = attackOf(state.player, state);
  const result = equipItem(state, 'iron_sword');
  assert.equal(result.ok, true);
  assert.equal(state.player.equipment.weapon, 'iron_sword');
  assert.equal(countItem(state, 'iron_sword'), 0);
  assert.equal(attackOf(state.player, state), baseAtk + 4);

  addItem(state, 'cloth_robe', 1);
  const baseHp = maxHp(state.player, state);
  assert.equal(equipItem(state, 'cloth_robe').ok, true);
  assert.equal(maxHp(state.player, state), baseHp + 10);

  ensureStateDefaults(state);
  assert.equal(state.player.equipment.weapon, 'iron_sword');
  assert.equal(attackOf(state.player, state), baseAtk + 4);

  assert.equal(unequipItem(state, 'weapon').ok, true);
  assert.equal(countItem(state, 'iron_sword'), 1);
  assert.equal(state.player.equipment.weapon, null);
  assert.equal(attackOf(state.player, state), baseAtk);
});

test('炼丹消耗材料与灵石并产出丹药', () => {
  const state = makeState();
  state.player.stones = 100;
  addItem(state, 'spirit_herb', 2);
  const result = craftItem(state, 'craft_heal');
  assert.equal(result.ok, true);
  assert.equal(countItem(state, 'spirit_herb'), 0);
  assert.equal(countItem(state, 'heal_pill'), 1);
  assert.equal(state.player.stones, 95);
});

test('装备品质可从名称或字段识别，评分用于比较', () => {
  const common = { name: '青铁剑', kind: 'equipment', slot: 'weapon', bonus: { atk: 4 } };
  const fine = { name: '精良·赤铜短刀', kind: 'equipment', slot: 'weapon', bonus: { atk: 7 } };
  const superior = {
    name: '玄铁重剑',
    quality: 'superior',
    kind: 'equipment',
    slot: 'weapon',
    bonus: { atk: 12 }
  };

  assert.equal(equipmentQuality(common), 'common');
  assert.equal(equipmentQuality(fine), 'fine');
  assert.equal(equipmentQuality(superior), 'superior');
  assert.ok(equipmentScore(superior) > equipmentScore(fine));
  assert.equal(equipmentCompare(superior, common).deltas.atk, 8);
  assert.ok(equipmentCompare(superior, common).score > 0);
  assert.ok(equipmentCompare(common, superior).score < 0);
});

test('一键换装会为每个栏位挑选评分最高的装备', () => {
  const state = makeState();
  addItem(state, 'iron_sword', 1);
  assert.equal(equipItem(state, 'iron_sword').ok, true);

  state.customItems.better_sword = {
    id: 'better_sword',
    name: '玄铁重剑',
    kind: 'equipment',
    quality: 'superior',
    slot: 'weapon',
    bonus: { atk: 12 },
    value: 220
  };
  addItem(state, 'better_sword', 1);

  const result = autoEquipBest(state);
  assert.equal(result.ok, true);
  assert.equal(state.player.equipment.weapon, 'better_sword');
  assert.equal(countItem(state, 'better_sword'), 0);
  assert.equal(countItem(state, 'iron_sword'), 1);
});

test('炼器产出随机装备并登记为动态物品', () => {
  const state = makeState();
  state.player.stones = 100;
  addItem(state, 'beast_core', 2);
  addItem(state, 'spirit_herb', 1);
  const result = craftItem(state, 'craft_weapon');
  assert.equal(result.ok, true);
  const def = state.customItems[result.item.id];
  assert.ok(def);
  assert.equal(def.kind, 'equipment');
  assert.equal(def.slot, 'weapon');
  assert.ok(['common', 'fine', 'superior', 'exquisite'].includes(def.quality));
  assert.ok(def.name.includes('·'));
  assert.ok(def.bonus.atk > 0);
  assert.equal(countItem(state, result.item.id), 1);
});

test('坊市可买卖物品并校验灵石', () => {
  const state = makeState();
  state.map.currentId = 'qingniu_market';
  state.location = '青牛镇坊市';
  assert.equal(isAtMarket(state), true);

  state.player.stones = 500;
  const before = countItem(state, 'heal_pill');
  assert.equal(buyItem(state, 'heal_pill').ok, true);
  assert.equal(countItem(state, 'heal_pill'), before + 1);
  assert.equal(state.player.stones, 450);

  addItem(state, 'beast_core', 1);
  assert.equal(sellItem(state, 'beast_core').ok, true);
  assert.equal(state.player.stones, 480);
  assert.equal(countItem(state, 'beast_core'), 0);

  state.player.stones = 0;
  assert.equal(buyItem(state, 'break_pill').ok, false);
});

test('旧存档会补全物品定义与装备栏', () => {
  const state = makeState();
  delete state.customItems;
  delete state.player.equipment;
  state.inventory.push({ id: 'iron_sword', qty: 1 });
  ensureStateDefaults(state);
  assert.deepEqual(state.customItems, {});
  for (const slot of ITEM_SLOTS) assert.equal(state.player.equipment[slot], null);
  assert.ok(state.inventory.some((item) => item.id === 'iron_sword'));
});

test('新栏位可装备，神识占用随境界提升', () => {
  const state = makeState();
  state.customItems.headband = {
    id: 'headband',
    name: '青纹束带',
    kind: 'equipment',
    quality: 'fine',
    slot: 'head',
    bonus: { spirit: 12 },
    value: 60
  };
  addItem(state, 'headband', 1);
  assert.equal(equipItem(state, 'headband').ok, true);
  assert.equal(state.player.equipment.head, 'headband');
  assert.equal(equipmentLoad(state.player, state), equipmentCost(state.customItems.headband));

  assert.equal(equipmentCapacity(state.player), 10);
  state.player.realm = 2;
  assert.equal(equipmentCapacity(state.player), 18);

  assert.equal(unequipItem(state, 'head').ok, true);
  assert.equal(state.player.equipment.head, null);
});

test('神识不足时拒绝装备，提升境界后可装备', () => {
  const state = makeState();
  state.customItems.heavy_sword = {
    id: 'heavy_sword',
    name: '玄铁重剑',
    kind: 'equipment',
    quality: 'exquisite',
    slot: 'weapon',
    bonus: { atk: 20 },
    value: 400
  };
  state.customItems.heavy_armor = {
    id: 'heavy_armor',
    name: '玄龟重甲',
    kind: 'equipment',
    quality: 'exquisite',
    slot: 'armor',
    bonus: { def: 20 },
    value: 400
  };
  addItem(state, 'heavy_sword', 1);
  addItem(state, 'heavy_armor', 1);

  assert.equal(equipItem(state, 'heavy_sword').ok, true);
  const blocked = equipItem(state, 'heavy_armor');
  assert.equal(blocked.ok, false);
  assert.match(blocked.message, /神识不足/);
  assert.equal(state.player.equipment.armor, null);

  state.player.realm = 3;
  assert.equal(equipItem(state, 'heavy_armor').ok, true);
  assert.ok(equipmentLoad(state.player, state) <= equipmentCapacity(state.player));
});

test('一键换装会遵守神识预算', () => {
  const state = makeState();
  const slots = ['weapon', 'armor', 'head'];
  slots.forEach((slot, index) => {
    const id = `exquisite_${slot}`;
    state.customItems[id] = {
      id,
      name: `极品${index}`,
      kind: 'equipment',
      quality: 'exquisite',
      slot,
      bonus: slot === 'weapon' ? { atk: 20 } : slot === 'armor' ? { def: 20 } : { spirit: 120 },
      value: 400
    };
    addItem(state, id, 1);
  });

  const result = autoEquipBest(state);
  assert.equal(result.ok, true);
  const equipped = ITEM_SLOTS.filter((slot) => state.player.equipment[slot]);
  assert.ok(equipped.length >= 1);
  assert.ok(equipped.length < slots.length);
  assert.ok(equipmentLoad(state.player, state) <= equipmentCapacity(state.player));
});

test('批量炼丹会按材料上限连续产出并提示次数', () => {
  const state = makeState();
  state.player.stones = 100;
  addItem(state, 'spirit_herb', 6);

  assert.equal(maxCraftTimes(state, { inputs: [{ id: 'spirit_herb', qty: 2 }], stones: 5 }), 3);
  const result = craftItem(state, 'craft_heal', 5);

  assert.equal(result.ok, true);
  assert.equal(result.times, 3);
  assert.equal(result.requested, 5);
  assert.equal(result.items.length, 3);
  assert.equal(countItem(state, 'heal_pill'), 3);
  assert.equal(countItem(state, 'spirit_herb'), 0);
  assert.equal(state.player.stones, 85);
  assert.match(result.message, /仅够炼制 3 次/);
});

test('炼器覆盖新装备栏位，品质概率随境界提升', () => {
  const state = makeState();
  state.player.stones = 100;
  addItem(state, 'beast_core', 1);
  addItem(state, 'spirit_herb', 1);

  const result = craftItem(state, 'craft_arms');
  assert.equal(result.ok, true);
  const def = state.customItems[result.item.id];
  assert.equal(def.slot, 'arms');
  assert.ok(def.bonus.atk > 0 || def.bonus.def > 0);

  const low = forgeQualityOdds(0);
  const high = forgeQualityOdds(5);
  assert.ok(Math.abs(Object.values(low).reduce((sum, value) => sum + value, 0) - 1) < 1e-9);
  assert.ok(high.exquisite > low.exquisite);
  assert.ok(high.common < low.common);
});

test('连续炼器可一次生成多件装备', () => {
  const state = makeState();
  state.player.stones = 200;
  addItem(state, 'beast_core', 4);

  const result = craftItem(state, 'craft_armor', 2);
  assert.equal(result.ok, true);
  assert.equal(result.times, 2);
  assert.equal(result.items.length, 2);
  assert.notEqual(result.items[0].id, result.items[1].id);
  assert.equal(countItem(state, 'beast_core'), 0);
  for (const entry of result.items) {
    assert.equal(state.customItems[entry.id].slot, 'armor');
  }
});

test('百艺图鉴兼容旧档，失败不记入，批量制作后可读档继续累计', async () => {
  const { ensureStateDefaults } = await import('../src/renderer/js/game/state.js');
  const state = makeState();
  delete state.player.craftBook;
  state.player.stones = 0;
  assert.equal(craftItem(state, 'craft_heal').ok, false);
  assert.equal(state.player.craftBook, undefined);
  state.player.stones = 20;
  addItem(state, 'spirit_herb', 6);
  const result = craftItem(state, 'craft_heal', 3);
  assert.equal(result.times, 3);
  const loaded = JSON.parse(JSON.stringify(state));
  ensureStateDefaults(loaded);
  assert.equal(loaded.player.craftBook.craft_heal.times, 3);
  addItem(loaded, 'spirit_herb', 2);
  assert.ok(craftItem(loaded, 'craft_heal').ok);
  assert.equal(loaded.player.craftBook.craft_heal.times, 4);
  assert.equal(loaded.player.stones, 0);
});

test('丹符按收成定品，炼器逐件定品，图鉴与行囊一致', async () => {
  const { craftOdds } = await import('../src/renderer/js/game/economy.js');
  const state = makeState();
  state.player.stones = 5000;
  state.player.rngSeed = 10;
  addItem(state, 'spirit_herb', 100);
  addItem(state, 'beast_core', 100);
  for (const [kind,id] of [['alchemy','craft_heal'],['talisman','craft_talisman'],['forge','craft_weapon']]) {
    state.player.proficiency[kind] = 600;
    assert.ok(Math.abs(Object.values(craftOdds(state,kind)).reduce((a,b)=>a+b,0)-1)<1e-8);
    const result = craftItem(state,id,10);
    assert.equal(result.times,10);
    const record = state.player.craftBook[id];
    assert.equal(Object.values(record.grades).reduce((a,b)=>a+b,0),10);
    assert.equal(record.total,result.items.reduce((n,i)=>n+i.qty,0));
    for (const item of result.items) {
      if (kind === 'forge') assert.equal(item.quality,state.customItems[item.id].quality);
      else assert.equal(item.qty,({common:1,superior:2,exquisite:3})[item.quality]);
    }
  }
});
