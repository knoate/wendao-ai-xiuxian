import {recentStories,listedGoods} from './story-market.js';
import { recordWorks } from './guild.js';
import { runeRecipes, glyph, traceScore } from './runes.js';
import { designPlan, inscribe } from './forge.js';
import { detoxRecipe, formulas, furnace, rollGrade, pillDef } from './alchemy.js';
import { syncQuests } from './state.js';
import { createRng } from '../util/rng.js';
import { addItem, addLog, countItem, removeItem, touch } from './state.js';
import { currentMapNode } from './map.js';
import { ITEMS, getItemDef, EQUIP_QUALITIES, SCROLLS } from './stats.js';
import {
  ART_NAMES,
  addProficiency,
  forgeQualityBonus,
  recipeArtId,
  talismanBonusChance
} from './proficiency.js';

export const CRAFT_RECIPES = [
  {
    id: 'craft_heal',
    kind: 'alchemy',
    name: '疗伤丹',
    desc: '以凝露草温养药性，成丹可复气血。',
    stones: 5,
    inputs: [{ id: 'spirit_herb', qty: 2 }],
    fixed: { id: 'heal_pill', qty: 1 }
  },
  {
    id: 'craft_qi',
    kind: 'alchemy',
    name: '聚气丹',
    desc: '草气与妖丹相合，化为一缕精纯灵力。',
    stones: 8,
    inputs: [
      { id: 'spirit_herb', qty: 2 },
      { id: 'beast_core', qty: 1 }
    ],
    fixed: { id: 'qi_pill', qty: 1 }
  },
  {
    id: 'craft_break',
    kind: 'alchemy',
    name: '破境丹',
    desc: '数味灵材反复凝炼，可助修士冲击瓶颈。',
    stones: 60,
    inputs: [
      { id: 'spirit_herb', qty: 3 },
      { id: 'beast_core', qty: 2 }
    ],
    fixed: { id: 'break_pill', qty: 1 }
  },
  detoxRecipe,
  {
    id: 'craft_talisman',
    kind: 'talisman',
    art: 'talisman',
    name: '护身符',
    desc: '以妖丹灵息绘入符纹，危急时可挡一次致命之伤。',
    stones: 18,
    inputs: [
      { id: 'spirit_herb', qty: 2 },
      { id: 'beast_core', qty: 1 }
    ],
    fixed: { id: 'talisman', qty: 1 }
  },
  ...Object.entries(SCROLLS).map(([id, def]) => ({
    id: 'craft_' + id, kind: 'talisman', art: 'talisman', name: def.name, desc: def.desc,
    stones: 12, inputs: [{ id: 'spirit_herb', qty: 1 }, { id: 'beast_core', qty: 1 }],
    fixed: { id, qty: 1 }
  })),
  {
    id: 'craft_natal', kind: 'forge', name: '炼本命法宝',
    desc: '装备后可在斗法中催动，催动后获胜可温养，最多十层。',
    stones: 100, inputs: [{ id: 'beast_core', qty: 3 }, { id: 'spirit_herb', qty: 3 }],
    slot: 'natal'
  },
  {
    id: 'craft_weapon',
    kind: 'forge',
    name: '炼制兵器',
    desc: '以妖丹为引、灵草淬火，铸成一件兵刃。',
    stones: 40,
    inputs: [
      { id: 'beast_core', qty: 2 },
      { id: 'spirit_herb', qty: 1 }
    ],
    slot: 'weapon'
  },
  {
    id: 'craft_armor',
    kind: 'forge',
    name: '炼制护甲',
    desc: '妖丹炼化入甲，护住周身要害。',
    stones: 35,
    inputs: [{ id: 'beast_core', qty: 2 }],
    slot: 'armor'
  },
  {
    id: 'craft_head',
    kind: 'forge',
    name: '炼制头饰',
    desc: '灵草与妖丹凝入冠带，养神定念。',
    stones: 30,
    inputs: [
      { id: 'beast_core', qty: 1 },
      { id: 'spirit_herb', qty: 2 }
    ],
    slot: 'head'
  },
  {
    id: 'craft_arms',
    kind: 'forge',
    name: '炼制护腕',
    desc: '坚韧材料缠护小臂，攻守皆有裨益。',
    stones: 25,
    inputs: [
      { id: 'beast_core', qty: 1 },
      { id: 'spirit_herb', qty: 1 }
    ],
    slot: 'arms'
  },
  {
    id: 'craft_legs',
    kind: 'forge',
    name: '炼制护腿',
    desc: '轻灵材料织成胫甲，行走山野更稳。',
    stones: 28,
    inputs: [
      { id: 'beast_core', qty: 1 },
      { id: 'spirit_herb', qty: 2 }
    ],
    slot: 'legs'
  },
  {
    id: 'craft_waist',
    kind: 'forge',
    name: '炼制腰带',
    desc: '灵草精华束于腰间，气血与灵力缓缓流转。',
    stones: 22,
    inputs: [{ id: 'spirit_herb', qty: 3 }],
    slot: 'waist'
  },
  {
    id: 'craft_cloak',
    kind: 'forge',
    name: '炼制披风',
    desc: '以妖丹灵息浸染布料，可护体亦可隐踪。',
    stones: 34,
    inputs: [
      { id: 'beast_core', qty: 1 },
      { id: 'spirit_herb', qty: 2 }
    ],
    slot: 'cloak'
  },
  {
    id: 'craft_accessory',
    kind: 'forge',
    name: '炼制饰品',
    desc: '灵草精华凝成一件随身饰品。',
    stones: 30,
    inputs: [{ id: 'spirit_herb', qty: 3 }],
    slot: 'accessory'
  },
  {
    id: 'craft_bracelet',
    kind: 'forge',
    name: '炼手镯',
    desc: '妖丹核心嵌入环中，可温养神识。',
    stones: 26,
    inputs: [{ id: 'beast_core', qty: 1 }],
    slot: 'bracelet'
  },
  {
    id: 'craft_ring',
    kind: 'forge',
    name: '炼戒指',
    desc: '细小妖丹炼入戒面，灵光内敛。',
    stones: 30,
    inputs: [
      { id: 'beast_core', qty: 1 },
      { id: 'spirit_herb', qty: 1 }
    ],
    slot: 'ring'
  },
  {
    id: 'craft_treasure',
    kind: 'forge',
    name: '炼法宝',
    desc: '数枚妖丹与灵草反复淬炼，方成一件法宝。',
    stones: 60,
    inputs: [
      { id: 'beast_core', qty: 2 },
      { id: 'spirit_herb', qty: 2 }
    ],
    slot: 'treasure'
  }
];

export const MARKET_STOCK = [
  { id: 'heal_pill', price: 50 },
  { id: 'qi_pill', price: 45 },
  { id: 'break_pill', price: 180 },
  { id: 'talisman', price: 80 },
  ...Object.keys(SCROLLS).map(id => ({ id, price: 65 })),
  { id: 'spirit_herb', price: 10 },
  { id: 'beast_core', price: 35 },
  { id: 'iron_sword', price: 140 },
  { id: 'cloth_robe', price: 110 },
  { id: 'jade_charm', price: 190 }
];

const FORGE_NAMES = {
  weapon: ['青纹飞剑', '赤铜短刀', '寒铁灵剑', '流云剑'],
  armor: ['灵蚕软甲', '玄龟护甲', '青木道袍'],
  head: ['青玉道冠', '玄纹束带', '灵雀羽冠'],
  arms: ['玄铁护腕', '灵蚕臂缚', '青纹臂甲'],
  legs: ['疾风护腿', '玄铁胫甲', '云纹战裤'],
  waist: ['聚灵腰带', '玄兽皮带', '青玉束腰'],
  cloak: ['流云披风', '青羽大氅', '隐雾斗篷'],
  accessory: ['聚灵玉佩', '定神珠', '辟邪符牌'],
  bracelet: ['温灵玉镯', '缠丝灵镯', '赤铜臂环'],
  ring: ['聚灵戒', '藏锋戒', '青玉指环'],
  natal: ['本命霜华剑', '本命雷印', '本命玄天塔'],
  treasure: ['青木葫芦', '照影古镜', '玄铁法印', '聚灵宝珠']
};

const QUALITY_MULTIPLIER = { common: 1, fine: 1.2, superior: 1.45, exquisite: 1.8 };

/** 炼器品质概率，随境界与炼器熟练度提高。 */
export function forgeQualityOdds(realm, state = null) {
  const bonus = Math.min(0.3, (Number(realm) || 0) * 0.035 + forgeQualityBonus(state));
  const atLeast = (threshold) => Math.max(0, Math.min(1, 1 - (threshold - bonus)));
  const exquisite = atLeast(0.96);
  const superior = atLeast(0.84) - exquisite;
  const fine = atLeast(0.58) - exquisite - superior;
  return {
    common: Math.max(0, 1 - exquisite - superior - fine),
    fine,
    superior,
    exquisite
  };
}

function rollQuality(rng, realm, state = null) {
  const roll = rng.next() + Math.min(0.3, (Number(realm) || 0) * 0.035 + forgeQualityBonus(state));
  if (roll >= 0.96) return 'exquisite';
  if (roll >= 0.84) return 'superior';
  if (roll >= 0.58) return 'fine';
  return 'common';
}

export function isAtMarket(state) {
  return state?.player?.traits?.includes('world_trade') || currentMapNode(state?.map)?.type === 'market';
}

const tradeThemes=[
  [/中毒|丹毒|毒雾|瘴气|毒伤/,'解毒所需',['clean_pill','ward_scroll']],
  [/突破|冲境|筑基|渡劫|瓶颈/,'破境准备',['break_pill','jade_charm']],
  [/秘境|洞府|寻宝|遗迹|藏宝/,'探秘补给',['treasure_chart','map_jade']],
  [/妖兽|灵兽|兽潮|驯兽|御兽/,'御兽物资',['beast_core','frost_scroll']],
  [/炼丹|丹炉|药材|丹方/,'丹房备料',['beast_core','clean_pill']],
  [/斗法|大比|切磋|交手|伏击|受伤/,'交战备货',['talisman','ward_scroll','cloth_robe']],
  [/画符|符箓|符纸|制符/,'符道新货',['flame_scroll','seal_scroll']],
  [/赶路|远行|游历|行商/,'远行所需',['map_jade','cloth_robe']]
];

function worldStock(state){
  const stock=new Map();
  const prices=new Map(MARKET_STOCK.map(row=>[row.id,row.price]));
  const offer=(id,reason)=>{
    const def=getItemDef(state,id);
    if(!stock.has(id) && Number.isFinite(def?.value) && def.value>0)
      stock.set(id,{id,def,reason,price:prices.get(id)??Math.ceil(def.value*2)});
  };
  const recent=recentStories(state.history||[]);
  for(const entry of listedGoods(state,recent)) stock.set(entry.id,entry);
  const goods=Object.entries({...ITEMS,...state.customItems}).filter(([,d])=>
    d?.name && !d.bound && !d.unique && !d.quest && !d.manual &&
    ['material','consumable','equipment','misc'].includes(d.kind));
  for(const {story} of recent){
    for(const [id,d] of goods) if(story.includes(d.name)) offer(id,'近日见闻 · '+d.name);
    for(const [pattern,title,ids] of tradeThemes) if(pattern.test(story))
      for(const id of ids) offer(id,title);
  }
  const place=currentMapNode(state.map);
  const local={wilds:'beast_core',ruin:'treasure_chart',secret:'talisman',sect:'seal_scroll',market:'jade_charm'}[place?.type];
  if(local) offer(local,'当地商路 · '+place.name);
  const basic=['heal_pill','qi_pill','spirit_herb','iron_sword'];
  const pool=goods.map(([id])=>id).filter(id=>ITEMS[id]?.value>0 && !basic.includes(id));
  const offset=Math.floor((state.turn||0)/3)*3;
  let count=0;
  for(let i=0;i<pool.length && count<3;i++){
    const id=pool[(offset+i)%pool.length];
    if(!stock.has(id)){offer(id,'行商轮换');count++;}
  }
  for(const id of basic) offer(id,'常备');
  return [...stock.values()];
}

export function marketStock(state) {
  if(state?.player?.traits?.includes('world_trade')) return worldStock(state);
  return MARKET_STOCK.map(entry=>({...entry,def:getItemDef(state,entry.id)})).filter(entry=>entry.def);
}

function missingInputs(state, recipe) {
  return (recipe?.inputs || [])
    .map((input) => ({
      ...input,
      name: getItemDef(state, input.id)?.name || input.id,
      have: countItem(state, input.id)
    }))
    .filter((input) => input.have < input.qty);
}

function forgeEquipment(state, slot, design) {
  const player = state.player;
  player.rngSeed = ((player.rngSeed || 1) + 1) >>> 0;
  const rng = createRng(player.rngSeed);
  const quality = rollQuality(rng, player.realm, state);
  const qualityDef = EQUIP_QUALITIES[quality];
  const multiplier = QUALITY_MULTIPLIER[quality] || 1;
  const pool = FORGE_NAMES[slot] || FORGE_NAMES.weapon;
  const base = pool[rng.int(0, pool.length - 1)];
  const name = `${qualityDef.name}·${base}`.slice(0, 16);
  const scale = Math.max(
    2,
    Math.round((2 + Math.round((player.realm || 0) * 1.6) + rng.int(0, 2)) * multiplier)
  );
  const bonus = {};
  const atkValue = Math.min(20, scale + 2);
  const defValue = Math.min(20, scale);
  const hpValue = Math.min(200, 10 + scale * 4);
  const spiritValue = Math.min(120, 10 + scale * 5);
  const agiValue = Math.min(8, 1 + Math.floor(scale / 3));
  switch (slot) {
    case 'weapon':
      bonus.atk = atkValue;
      break;
    case 'armor':
      bonus.def = defValue;
      bonus.hp = hpValue;
      break;
    case 'head':
      bonus.spirit = spiritValue;
      bonus.def = Math.max(1, Math.floor(scale / 3));
      break;
    case 'arms':
      bonus.atk = Math.max(1, Math.floor(scale / 2));
      bonus.def = Math.max(1, Math.floor(scale / 3));
      break;
    case 'legs':
      bonus.agi = agiValue;
      bonus.hp = Math.min(200, 8 + scale * 3);
      break;
    case 'waist':
      bonus.hp = hpValue;
      bonus.spirit = Math.max(1, Math.floor(spiritValue * 0.6));
      break;
    case 'cloak':
      bonus.agi = agiValue;
      bonus.def = Math.max(1, Math.floor(scale / 2));
      break;
    case 'bracelet':
      bonus.spirit = spiritValue;
      break;
    case 'ring':
      if (rng.next() < 0.5) bonus.atk = Math.max(1, Math.floor(scale / 2));
      else bonus.spirit = spiritValue;
      break;
    case 'natal':
    case 'treasure':
      bonus.spirit = spiritValue;
      bonus.atk = Math.max(1, Math.floor(scale / 2));
      break;
    default:
      if (rng.next() < 0.5) bonus.spirit = Math.min(120, 10 + scale * 6);
      else bonus.agi = Math.min(8, 1 + Math.floor(scale / 3));
  }

  let id = `forged_${state.turn}_${Object.keys(state.customItems || {}).length}`;
  while (state.customItems?.[id]) id += '_x';
  const def = {
    id,
    name,
    kind: 'equipment',
    quality,
    desc: `炼制而成的${qualityDef.name}器物，品质${qualityDef.name}。`,
    value: Math.round(
      (40 + Object.values(bonus).reduce((sum, value) => sum + value, 0) * 6) *
        (qualityDef.score || 1)
    ),
    slot,
    bonus
  };
  if (design) inscribe(def,design);
  state.customItems[id] = def;
  addItem(state, id, 1);
  return def;
}

/** 当前材料与灵石最多可连续炼制的次数。 */
export function maxCraftTimes(state, recipe) {
  if (!recipe) return 0;
  let max = Infinity;
  for (const input of recipe.inputs || []) {
    const have = countItem(state, input.id);
    max = Math.min(max, Math.floor(have / Math.max(1, input.qty || 1)));
  }
  if (recipe.stones > 0) {
    max = Math.min(max, Math.floor((state.player?.stones || 0) / recipe.stones));
  }
  return Number.isFinite(max) ? Math.max(0, max) : 0;
}

// 自动开炉与手动控火共用同一套概率。
export function craftOdds(state, kind) {
  if (kind === 'forge') return forgeQualityOdds(state.player.realm, state);
  if (kind === 'alchemy') return furnace(state, CRAFT_RECIPES[0]).odds;
  const chance = talismanBonusChance(state);
  return { common: 1 - chance, superior: chance * 0.8, exquisite: chance * 0.2 };
}

export function craftItem(state, recipeId, times = 1, manual = null) {
  const base = [...CRAFT_RECIPES,...formulas(state),...runeRecipes(state)].find(item => item.id === recipeId);
  const plan = base?.kind === 'alchemy' ? furnace(state,base,manual) : null;
  const custom = base?.slot==='natal' && manual;
  const recipe = custom ? designPlan(base,manual) : plan?.recipe || base;
  if (custom && !recipe) return {ok:false,message:'器名或灵名不合规，请使用汉字、字母或数字。'};
  const trace=base?.kind==='talisman' && manual?.stroke;
  const score=trace ? traceScore(glyph(state,recipe.fixed.id),trace) : 0;
  if (trace && score<60) return {ok:false,message:'笔势未合，需达到 60 分。未消耗材料。'};
  if (custom || trace) times=1;
  if (!recipe) return { ok: false, message: '并无此炼制法门。' };
  const requested = Math.max(1, Math.min(10, Math.round(Number(times) || 1)));
  const missing = missingInputs(state, recipe);
  if (missing.length) {
    return {
      ok: false,
      message: `材料不足：${missing.map((input) => `${input.name} ${input.have}/${input.qty}`).join('、')}`
    };
  }
  if ((state.player.stones || 0) < recipe.stones) {
    return { ok: false, message: `灵石不足，需 ${recipe.stones} 枚。` };
  }
  const count = Math.min(requested, maxCraftTimes(state, recipe));
  if (count < 1) return { ok: false, message: '材料不足，无法开炉。' };

  const items = [];
  const artId = recipeArtId(recipe);
  let bonusCount = 0;
  for (let i = 0; i < count; i += 1) {
    for (const input of recipe.inputs) removeItem(state, input.id, input.qty,'炼制',recipe.name);
    state.player.stones -= recipe.stones;
    if (plan) {
      state.player.rngSeed = ((state.player.rngSeed || 1) + 1) >>> 0;
      const quality = rollGrade(plan.odds,createRng(state.player.rngSeed).next());
      const def = pillDef(recipe,quality);
      // 旧存档可能已由剧情创建同 ID 物品，不覆盖其定义。
      while (state.customItems[def.id] && state.customItems[def.id].formulaId !== def.formulaId) def.id += '_dan';
      if (!ITEMS[def.id]) state.customItems[def.id] ??= def;
      const bonus = quality==='superior' ? 1 : ['exquisite','veins','cloud'].includes(quality) ? 2 : 0;
      bonusCount += bonus;
      addItem(state,def.id,1+bonus);
      items.push({id:def.id,name:def.name,qty:1+bonus,quality,bonus});
    } else if (recipe.fixed) {
      let bonus = 0;
      const odds = craftOdds(state, recipe.kind);
      if (trace) bonus=score>=95?2:score>=82?1:0;
      else if (odds.common < 1) {
        state.player.rngSeed = ((state.player.rngSeed || 1) + 1) >>> 0;
        const roll = createRng(state.player.rngSeed).next();
        bonus = roll < odds.exquisite ? 2 : roll < odds.exquisite + odds.superior ? 1 : 0;
      }
      if (bonus > 0) {
        bonusCount += bonus;
        addItem(state, recipe.fixed.id, bonus);
      }
      addItem(state, recipe.fixed.id, recipe.fixed.qty);
      items.push({
        id: recipe.fixed.id,
        name: getItemDef(state, recipe.fixed.id)?.name || recipe.fixed.id,
        quality: ['common', 'superior', 'exquisite'][bonus],
        qty: recipe.fixed.qty + bonus,
        bonus
      });
    } else {
      const def = forgeEquipment(state, recipe.slot, recipe.design);
      items.push({ id: def.id, name: def.name, quality: def.quality, qty: 1 });
    }
  }

  recordWorks(state,recipe,items);
  const book = state.player.craftBook ??= {};
  const record = book[recipe.id] ??= { times: 0, total: 0, grades: {} };
  record.times += count;
  for (const item of items) {
    record.total += item.qty;
    record.grades[item.quality] = (record.grades[item.quality] || 0) + 1;
  }
  for(const item of items) syncQuests(state,{type:'craft',names:[...new Set([item.id,item.name,...(plan?[base.fixed.id,base.name]:[])])],qty:item.qty});
  let message;
  if (recipe.kind === 'alchemy') {
    const total = items.reduce((sum, entry) => sum + (entry.qty || 1), 0);
    message =
      count === 1
        ? `丹炉火候恰好，炼成${items[0].name}${items[0].qty > 1 ? `×${items[0].qty}` : ''}。`
        : `丹炉连开 ${count} 炉，共得${recipe.name}×${total}。`;
  } else if (recipe.kind === 'talisman') {
    const total = items.reduce((sum, entry) => sum + (entry.qty || 1), 0);
    message =
      count === 1
        ? `符纸无风自动，你画成${items[0].name}${items[0].qty > 1 ? `×${items[0].qty}` : ''}。`
        : `连画 ${count} 道符箓，共得${recipe.name}×${total}。`;
  } else {
    message =
      count === 1
        ? `炉火渐熄，你炼成「${items[0].name}」。`
        : `炉火连燃 ${count} 次，共炼成 ${count} 件器物：${items
            .map((entry) => entry.name)
            .join('、')}。`;
  }
  if (bonusCount > 0) {
    message += `额外收获 ${bonusCount}${recipe.kind === 'talisman' ? ' 张符' : ' 枚丹'}。`;
  }
  if (count < requested) message += `（材料仅够炼制 ${count} 次）`;
  if (artId) {
    const gained = addProficiency(state, artId, Math.min(6, count));
    if (gained) {
      message += `（${ART_NAMES[artId]}熟练度 +${gained.gained}${
        gained.levelChanged ? `，${gained.levelName}` : ''
      }）`;
    }
  }
  addLog(state, 'item', message);
  touch(state);
  return {
    ok: true,
    message,
    item: items[0],
    items,
    times: count,
    requested,
    recipe
  };
}

export function buyItem(state, id) {
  const entry = marketStock(state).find((item) => item.id === id);
  const def = entry?.def;
  if (!entry || !def) return { ok: false, message: '坊市并无此物。' };
  if ((state.player.stones || 0) < entry.price) {
    return { ok: false, message: `灵石不足，${def.name}售价 ${entry.price} 枚。` };
  }
  if(!getItemDef(state,id)){
    if(Object.keys(state.customItems||{}).length>=400) return {ok:false,message:'自定义物品已达上限，未扣除灵石。'};
    (state.customItems??={})[id]=def;
  }
  state.player.stones -= entry.price;
  addItem(state, id, 1,'买入');
  const message = `你花 ${entry.price} 枚灵石，买下${def.name}。`;
  addLog(state, 'item', message);
  touch(state);
  return { ok: true, message, price: entry.price };
}

export function sellItem(state, id) {
  if(id==='heart_mirror' && state.player.traits?.includes('spirit_link')) return {ok:false,message:'同心灵镜与你性命相连，无法出售。'};
  const def = getItemDef(state, id);
  if (!def) return { ok: false, message: '此物无法出售。' };
  if (!removeItem(state, id, 1,'出售')) return { ok: false, message: `你身上没有${def.name}。` };
  const price = Math.max(1, Math.round(Number(def.value) || 0));
  state.player.stones += price;
  const message = `你将${def.name}卖给坊市，得 ${price} 枚灵石。`;
  addLog(state, 'item', message);
  touch(state);
  return { ok: true, message, price };
}
