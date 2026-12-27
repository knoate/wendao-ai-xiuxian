// AI 物品先适配旧分类，再交由 stats 校验基础数值。
export const ITEM_RULE = [
  '新物品同时提交 "itemDefs" 和 addItems，沿用现有 id。只结算主角实际收付，报价、清点、他人所得不入账。买卖同时结算数量与灵石。',
  'itemDefs 每项含 id、name、desc、value、quality(common/fine/superior/exquisite)、source(来历)、kind。',
  'equipment 需 slot(weapon/armor/accessory/treasure 等)和 bonus(atk/def/hp/spirit/agi)，affix 可选锋锐、坚韧、轻灵、聚灵。',
  'pill 给 effect 中 heal、spirit 或 breakthrough 及 toxicity(1至15)。herb 给 years 和 usage。material 给 usage。',
  '残卷用 jade，给 skillName、volume(卷号)、volumes(总卷数2至6)，各卷名称、id 不同。同一上古传承的法宝与玉简给相同 legacy 名。法宝可给 divineArt 神通名、spiritName 器灵名。悟道类丹药给 insight 10至30。仅获得残卷不能直接学会。',
  'talisman 是符箓，array 是阵盘，artifact 是法宝，jade 是功法玉简并给 skillName，misc 是信物杂物。'
].join('\n');

export const TYPES = { pill:'丹药', herb:'灵草', talisman:'符箓', array:'阵盘', artifact:'法宝', jade:'玉简', misc:'奇物' };
const affixes = { 锋锐:'atk', 坚韧:'def', 轻灵:'agi', 聚灵:'spirit' };
const clean = (v,n) => typeof v === 'string' ? v.trim().slice(0,n) : '';
export function inferItemType(name) {
  if (/地图玉简|舆图玉简|藏宝图/.test(name)) return 'misc';
  if (/玉简|秘籍|残卷|[上中下]卷$/.test(name)) return 'jade';
  if (/阵盘$/.test(name)) return 'array';
  if (/符箓?$/.test(name)) return 'talisman';
  if (/丹$|丸$/.test(name)) return 'pill';
  if (/草$|参$|芝$|灵花$/.test(name)) return 'herb';
  if (/[剑刀枪弓戟]$/.test(name)) return 'weapon';
  if (/[甲袍衣]$/.test(name)) return 'armor';
  return 'misc';
}

export function storyItem(raw, create, qualityOf) {
  if (!raw || typeof raw !== 'object') return null;
  const name = clean(raw.name,16);
  if (!name) return null;
  const type = ({book:'jade',manual:'jade',scroll:'talisman',treasure:'artifact'})[raw.kind] ||
    raw.kind || (raw.slot ? 'equipment' : raw.effect ? 'consumable' : inferItemType(name));
  const quality = qualityOf({name,quality:raw.quality || ({rare:'fine',epic:'superior',legendary:'exquisite'})[raw.rarity] || raw.rarity});
  const rank = ['common','fine','superior','exquisite'].indexOf(quality)+1;
  const input = { ...raw, quality, value:raw.value ?? rank*8 };
  let subtype = Object.hasOwn(TYPES,type) ? type : '';
  if (['weapon','armor','artifact','array','equipment'].includes(type)) {
    input.kind = 'equipment';
    input.slot = raw.slot || ({artifact:'treasure',array:'treasure',weapon:'weapon',armor:'armor'})[type] ||
      (inferItemType(name) === 'weapon' ? 'weapon' : 'armor');
    input.bonus = {...raw.bonus};
    if (!Object.keys(input.bonus).length) input.bonus[input.slot === 'weapon' ? 'atk' : 'def'] = rank*2;
    if (input.slot === 'treasure' && !subtype) subtype = 'artifact';
    if (Object.hasOwn(affixes,raw.affix)) {
      const key = affixes[raw.affix];
      input.bonus[key] = (Number(input.bonus[key]) || 0) + (key === 'spirit' ? 5 : 1);
    }
  } else if (type === 'pill' || type === 'consumable' && /[丹丸]$/.test(name)) {
    subtype = 'pill';
    input.kind = 'consumable';
    if (!raw.effect && !raw.heal && !raw.spirit && !raw.breakthrough) {
      input.effect = /破境|筑基|突破/.test(name) ? {breakthrough:rank*4} :
        /灵力|回灵|聚气/.test(name+raw.desc) ? {spirit:rank*12} : {heal:rank*18};
    }
  } else if (['herb','jade','misc','talisman'].includes(type)) input.kind = 'material';
  if (type === 'material' && inferItemType(name) === 'herb') subtype = 'herb';
  const def = create(input);
  if (!def) return null;
  Object.assign(def,{quality, subtype, source:clean(raw.source,60), usage:clean(raw.usage,60)});
  if (def.kind === 'equipment' && Object.hasOwn(affixes,raw.affix)) def.affix = raw.affix;
  if (subtype === 'herb') def.years = Math.max(1,Math.min(10000,Math.floor(Number(raw.years)||1)));
  if (subtype === 'pill') def.toxicity = Math.min(15,Math.max(1,Math.round(Number(raw.toxicity)||3)));
  if (subtype === 'misc') Object.assign(def,{kind:'misc',type:'misc'});
  if (subtype === 'pill' && (raw.insight || /悟道|明悟|启灵悟/.test(name))) {
    def.insight = Math.max(10,Math.min(30,Math.round(Number(raw.insight)||20)));
    def.type = 'insight';
    delete def.effect;
  }
  if (subtype === 'jade' || ['treasure','natal'].includes(def.slot)) def.legacy = clean(raw.legacy,16);
  if (['treasure','natal'].includes(def.slot)) {
    def.divineArt = clean(raw.divineArt,16);
    def.spiritName = clean(raw.spiritName,16);
  }
  if (subtype === 'jade') {
    const skill = clean(raw.skillName || raw.skill?.name || name.replace(/玉简|秘籍|残卷|[上中下]卷|第[一二三四五六1-6]卷|[《》·（）()]/g,''),16);
    Object.assign(def,skill.length >= 2 ? {kind:'manual',type:'manual',skill:{name:skill,power:8+rank*3}} : {kind:'misc',type:'misc'});
  }
  if (def.skill && (raw.volume || raw.volumes || /残卷|[上中下]卷/.test(name))) {
    const total = Math.max(2,Math.min(6,Math.floor(Number(raw.volumes)||(/中卷/.test(name)?3:2))));
    const part = Number(raw.volume) || (/下卷/.test(name)?total:/中卷/.test(name)?2:1);
    def.volume = Math.max(1,Math.min(total,Math.floor(part)));
    def.volumes = total;
    if (!/[上中下]卷|第.+卷/.test(name)) def.name = name.slice(0,12)+'·第'+def.volume+'卷';
    if (!raw.id) def.id += '_v'+def.volume;
  }
  if (subtype === 'talisman') Object.assign(def,{kind:'consumable',type:'battle',
    scroll:{name,desc:def.desc,element:/冰|霜|寒/.test(name)?'ice':'fire',power:20+rank*6}});
  return def;
}

export function boundItem(def,state) {
  const level = Math.min(5, 1 + Math.max(0, Number(state.player.realm)||0));
  const item = {...def};
  if (def.bonus) {
    item.bonus = {};
    const limits = {atk:4,def:4,hp:40,spirit:24,agi:2};
    for (const [key,n] of Object.entries(def.bonus)) item.bonus[key] = Math.min(n,limits[key]*level);
  }
  if (def.effect) {
    item.effect = {...def.effect};
    for (const key of Object.keys(item.effect)) item.effect[key] = Math.min(item.effect[key],level*(key==='breakthrough'?6:40));
    if (item.effect.heal || item.effect.spirit) delete item.effect.breakthrough;
  }
  if (item.scroll) item.scroll = {...item.scroll,power:Math.min(item.scroll.power,30+level*4)};
  if (item.skill) item.skill = {...item.skill,power:Math.min(item.skill.power || 10,level*12)};
  item.value = Math.min(item.value || 0,level*200);
  return item;
}

export function pillFactor(player) {
  return 1 - Math.min(100,Math.max(0,Number(player.pillToxicity)||0))/200;
}
export function doseFactor(player,def) {
  const tolerance = def?.formulaId ? player.pillTolerance?.[def.formulaId] || 0 : 0;
  return (def?.toxicity ? pillFactor(player) : 1) * (1 - Math.min(25,tolerance)/100);
}
export function takePill(player,def,qty=1) {
  if (def?.formulaId && def.type!=='detox') {
    const memory = player.pillTolerance ??= {};
    memory[def.formulaId] = Math.min(25,(memory[def.formulaId]||0)+qty*5);
  }
  if (def?.insight) player.insightBonus = Math.max(player.insightBonus || 0,Math.round(def.insight*pillFactor(player)));
  if (def?.toxicity) player.pillToxicity = Math.min(100,(Number(player.pillToxicity)||0)+def.toxicity*qty);
}
