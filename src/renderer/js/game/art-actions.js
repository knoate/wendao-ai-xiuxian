import {
  addItem,
  advanceHours,
  countItem,
  removeItem,
  spendStamina,
  touch
} from './state.js';
import { getItemDef, staminaOf } from './stats.js';
import {
  ART_IDS,
  ART_NAMES,
  addProficiency,
  artSuccessRate,
  recordArtAttempt
} from './proficiency.js';
import { currentMapNode } from './map.js';

export const ART_ACTIONS = [
  {
    id: 'insight',
    name: '悟理',
    hours: 2,
    spirit: 6,
    stamina: 0,
    min: 1,
    max: 2,
    desc: '静心参悟要义，稳步积累熟练度。'
  },
  {
    id: 'drill',
    name: '练诀',
    hours: 4,
    spirit: 0,
    stamina: 12,
    min: 2,
    max: 4,
    desc: '反复演练手法，进步较快，但很耗精力。'
  },
  {
    id: 'craft',
    name: '行艺',
    hours: 6,
    spirit: 8,
    stamina: 10,
    min: 4,
    max: 7,
    desc: '亲手完成一件作品，按成功率判定成败。'
  },
  {
    id: 'seek',
    name: '求师',
    hours: 4,
    spirit: 10,
    stamina: 6,
    min: 3,
    max: 6,
    desc: '向宗门师长或同道请教，需在宗门之中。'
  }
];

export const ART_CRAFT = {
  alchemy: { materials: [{ id: 'spirit_herb', qty: 2 }], product: { id: 'heal_pill', qty: 1 } },
  forge: { materials: [{ id: 'beast_core', qty: 1 }], product: { id: 'iron_sword', qty: 1 } },
  talisman: { materials: [{ id: 'spirit_herb', qty: 1 }], product: { id: 'talisman', qty: 1 } },
  formation: { materials: [{ id: 'beast_core', qty: 1 }], product: null },
  cooking: { materials: [{ id: 'spirit_herb', qty: 1 }], product: { id: 'heal_pill', qty: 1 } },
  planting: { materials: [], product: { id: 'spirit_herb', qty: 2 } },
  beast: { materials: [], product: null },
  puppet: { materials: [{ id: 'beast_core', qty: 1 }], product: null },
  medicine: { materials: [{ id: 'spirit_herb', qty: 1 }], product: { id: 'heal_pill', qty: 1 } }
};

export function artActionById(id) {
  return ART_ACTIONS.find((action) => action.id === id) || null;
}

export function artCraftPlan(artId) {
  return ART_CRAFT[artId] || { materials: [], product: null };
}

function itemName(state, id) {
  return getItemDef(state, id)?.name || id;
}

function pushRecord(state, { artId, actionName, text, success }) {
  if (!Array.isArray(state.artLog)) state.artLog = [];
  state.artLog.push({
    artId,
    artName: ART_NAMES[artId] || artId,
    action: actionName,
    text,
    success,
    turn: Math.max(0, Math.round(Number(state.turn) || 0)),
    time: { ...state.time }
  });
  if (state.artLog.length > 40) state.artLog.splice(0, state.artLog.length - 40);
}

/**
 * 百艺修习：消耗时间、灵力与精力（行艺另耗材料），按成功率结算，
 * 并记录次数、成败与修习履历。
 */
export function practiceArt(state, artId, actionId) {
  if (!state?.player || !ART_IDS.includes(artId)) {
    return { ok: false, message: '没有这门百艺。' };
  }
  const action = artActionById(actionId);
  if (!action) return { ok: false, message: '未知的修习方式。' };
  const player = state.player;

  if (action.id === 'seek' && currentMapNode(state.map)?.type !== 'sect') {
    return { ok: false, message: '求师需在宗门之中，或随师门长辈同行。' };
  }
  if ((Number(player.spirit) || 0) < action.spirit) {
    return { ok: false, message: `灵力不足，${action.name}需要 ${action.spirit} 点灵力。` };
  }
  if (action.stamina && staminaOf(player) < action.stamina) {
    return { ok: false, message: `精力不足，${action.name}需要 ${action.stamina} 点精力。` };
  }
  const plan = artCraftPlan(artId);
  if (action.id === 'craft') {
    for (const need of plan.materials) {
      if (countItem(state, need.id) < need.qty) {
        return {
          ok: false,
          message: `材料不足：${itemName(state, need.id)} ×${need.qty}。`
        };
      }
    }
  }

  if (action.spirit) player.spirit = Math.max(0, player.spirit - action.spirit);
  if (action.stamina) spendStamina(state, action.stamina);
  advanceHours(state, action.hours);

  if (action.id === 'craft') {
    for (const need of plan.materials) removeItem(state, need.id, need.qty);
  }

  const chance = artSuccessRate(state, artId);
  const success = action.id === 'craft' ? Math.random() * 100 < chance : true;
  const gainBase =
    action.min + Math.floor(Math.random() * Math.max(1, action.max - action.min + 1));
  const gained = success ? gainBase : Math.max(1, Math.floor(gainBase / 2));
  const result = addProficiency(state, artId, gained);
  recordArtAttempt(state, artId, { success });

  let productText = '';
  if (action.id === 'craft' && success && plan.product) {
    addItem(state, plan.product.id, plan.product.qty);
    productText = `，炼成${itemName(state, plan.product.id)}×${plan.product.qty}`;
  }
  const levelText = result?.levelChanged ? `，晋入${result.levelName}` : '';
  const text = `修习「${ART_NAMES[artId]}」${action.name}${
    action.id === 'craft' ? (success ? '成功' : '失败') : ''
  }${productText}，熟练度 +${gained}${levelText}。`;
  pushRecord(state, { artId, actionName: action.name, text, success });
  touch(state);
  return {
    ok: true,
    message: text,
    success,
    gained,
    chance,
    levelChanged: Boolean(result?.levelChanged),
    levelName: result?.levelName || ''
  };
}
