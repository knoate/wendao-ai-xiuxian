export const shapes = {
  剑:'破虚一剑', 刀:'斩岳', 印:'镇山', 幡:'摄魂', 鼎:'丹霞护体', 钟:'金钟护体', 镜:'返照', 葫芦:'灵泉回生'
};
export const elements = {thunder:'雷',ice:'冰',fire:'火',metal:'金'};
export const runes = {
  引雷:'雷系伤害提高 20%',饮血:'每回合首次造成伤害，回复实际伤害的 12%',
  破法:'对持盾目标伤害提高 30%',护主:'实战每场抵挡一次致命伤，保留 1 点气血',
  聚灵:'每回合结束恢复 3 点灵力',镇魂:'受到敌方术法攻击时减伤 15%',藏锋:'蓄势攻击伤害提高 25%'
};
export const ranks = ['凡器','法器','灵器','法宝','灵宝','灵光至宝','通天灵宝','仙器'];
export const traits = ['清冷','豪迈','温和','狡黠'];
export const defaults = {shape:'剑',main:'beast_core',element:'thunder',rune:'引雷',name:'',spirit:''};

export function designPlan(base,raw) {
  const d = {...defaults,...raw};
  if (!Object.hasOwn(shapes,d.shape) || !Object.hasOwn(elements,d.element) ||
      !Object.hasOwn(runes,d.rune) || !['beast_core','spirit_herb'].includes(d.main)) return null;
  const name = String(d.name||'').trim() || elements[d.element]+'魄'+d.shape;
  const spirit = String(d.spirit||'').trim() || name.slice(0,6)+'灵';
  if (!/^[\p{L}\p{N}·]{1,12}$/u.test(name) || !/^[\p{L}\p{N}·]{1,8}$/u.test(spirit)) return null;
  const core = d.main==='beast_core';
  const hot = ['fire','thunder'].includes(d.element);
  return {...base, stones:120,inputs:[
    {id:'beast_core',qty:(core?4:2)+(hot?1:0)},
    {id:'spirit_herb',qty:(core?2:5)+(hot?0:1)}
  ],design:{shape:d.shape,main:d.main,element:d.element,rune:d.rune,name,spirit}};
}
export function inscribe(def,d) {
  const guard = ['鼎','钟','镜'].includes(d.shape);
  const mode = guard?'ward':d.shape==='葫芦'?'heal':'attack';
  const trait = traits[Object.keys(shapes).indexOf(d.shape)%traits.length];
  if (d.main==='beast_core') def.bonus.atk+=3;
  else def.bonus.hp=22;
  Object.assign(def,{name:d.name,spiritName:d.spirit,divineArt:shapes[d.shape],
    smith:{...d,mode,trait},
    desc:d.shape+' · '+elements[d.element]+'属 · '+d.rune+' · '+runes[d.rune]});
}
export function inscription(state) {
  const id=state.player.equipment?.natal;
  return state.customItems?.[id]?.smith?.rune;
}
export function rankPlan(state,id) {
  const bond=state.player.relicBonds?.[id];
  const rank=Math.min(7,Math.max(0,Math.floor(bond?.rank||0)));
  return {rank,next:ranks[rank+1],level:[1,2,3,3,4,5,5][rank],
    mastery:[0,0,1,2,4,6,10][rank],cores:1+Math.floor(rank/2),stones:20*(rank+1)};
}
