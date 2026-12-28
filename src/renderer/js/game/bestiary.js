// Species supply a stable combat kit. Raw AI numbers never enter combat.
const kinds=[
  [/赤焰狼|炎狼|火狼/,'fire','烈焰血脉','烈焰撕咬','群狼战吼','enrage','swift'],
  [/寒潭蛟|冰蛟|寒蛟/,'ice','寒潭龙息','寒潮吐息','冰封','stun','arcane'],
  [/玄甲龟|灵龟|玄龟/,'earth','玄甲护体','震地','玄甲护盾','shield','shell'],
  [/噬魂蛛|蛛/,'wood','神魂毒素','缚魂蛛丝','噬魂毒','poison','arcane'],
  [/青鸾/,'wind','风火双翎','离火翎','罡风啸','stun','swift'],
  [/雷纹虎|雷虎/,'thunder','雷霆血脉','雷霆扑杀','震雷啸','stun','swift'],
  [/毒蛟|青纹蛇|毒蛇/,'wood','毒牙','绞杀','蚀骨毒','poison','swift'],
  [/槐妖|树妖/,'wood','古木再生','穿心藤','藤甲','shield','shell'],
  [/血蝠|蝠妖/,'wind','回声','血翼斩','摄魂音','stun','swift'],
  [/山魈/,'earth','岩骨','碎岩拳','狂暴','enrage','shell'],
  [/灰背妖狼|黑风狼王/,'wind','群猎','裂风爪','狼嚎','enrage','pack']
];
const affinity={metal:'金',wood:'木',water:'水',fire:'火',earth:'土',wind:'风',thunder:'雷',ice:'冰'};
const hints=[/金|刃|锋/,/木|藤|毒|草/,/水|海|潮|泽/,/火|炎|焰|灼/,/地|石|岩|甲/,/风|翼|翅/,/雷|电/,/冰|寒|雪|霜/];

export function lineage(raw) {
  if (!raw || raw.kind==='puppet') return null;
  const species=raw.species||raw.name;
  const key=species+' '+raw.name;
  const known=kinds.find(row=>row[0].test(species)) || kinds.find(row=>row[0].test(raw.name));
  if (!known && !raw.species && raw.kind!=='spirit' && !/狼|虎|蛟|蛇|兽|蝠|猿|山魈|蛛|狐|鹰|龟|鸾|蟒|妖禽|灵鹿|妖熊/.test(key)) return null;
  const names=Array.isArray(raw.abilities)?raw.abilities:[];
  const hint=key+names.join('');
  const attuned=Object.keys(affinity).find((k,i)=>k===raw.elementHint||affinity[k]===raw.elementHint) ||
    Object.keys(affinity)[hints.findIndex(r=>r.test(hint))] || 'earth';
  const type=/毒/.test(hint)?'poison':/甲|盾|守/.test(hint)?'shield':/雷|冰|震|寒/.test(hint)?'stun':'enrage';
  const style=type==='shield'?'shell':/飞|翼|风|豹|狼/.test(hint)?'swift':'arcane';
  const move=k=>({poison:'蚀骨毒',shield:'凝甲',stun:'震魄',enrage:'狂啸'})[k];
  const [,element,talent,attack,special,effect,build]=known ||
    [null,attuned,affinity[attuned]+'灵血脉',names[0]||affinity[attuned]+'灵冲击',names[1]||move(type),type,style];
  return {species,element,talent,attack,special,effect,build};
}

export function applyLineage(enemy,raw) {
  const l=lineage(raw);
  if (!l) return enemy;
  enemy.lineage=l;
  enemy.element=l.element;
  const [hp,def,magic,speed]={pack:[1,1,1,1],shell:[1.24,1.28,.85,.72],swift:[.93,.93,1.04,1.24],arcane:[1,.95,1.18,1]}[l.build];
  for (const [k,v] of Object.entries({hp,def,mAtk:magic,agi:speed})) enemy[k]=Math.max(1,Math.round(enemy[k]*v));
  enemy.maxHp=enemy.hp;
  const value={shield:Math.ceil(enemy.hp*.2),stun:1,enrage:22,poison:Math.ceil(enemy.hp*.026)}[l.effect];
  enemy.skills=[
    {name:l.attack,type:'attack',element:l.talent==='风火双翎'?'fire':l.element,power:18+enemy.tier*4,chance:28},
    {name:l.special,type:l.effect,element:l.element,value,turns:l.effect==='stun'?1:3,chance:20}
  ];
  return enemy;
}
export function lineageText(raw) {
  const l=raw.lineage||lineage(raw);
  return l ? [affinity[l.element]+'属',l.talent,l.attack,l.special].join(' · ') : '';
}

export const speciesRule='出现新妖兽时可附 "beasts":[{"name":"个体名","kind":"spirit","species":"种族","rank":"明确境界","location":"地点","status":"wild","elementHint":"fire","abilities":["攻击招式","辅助招式"]}]。可创造物种，按特征填元素 metal/wood/water/fire/earth/wind/ice/thunder，勿照抄示例。遭遇与记录同名，认主才写 bonded，不把妖兽写入 npcs。';

export const fieldGuide=[
  ['赤焰狼','烈焰撕咬命中后灼烧两轮，群狼在场时威力更高。'],
  ['寒潭蛟','以冰息攻敌，冰封可使对手眩晕。'],
  ['玄甲龟','擅长结盾。龟甲挡下攻击时反震来敌。'],
  ['噬魂蛛','蛛丝攻敌，毒素持续侵蚀气血。'],
  ['青鸾','风属灵禽，离火翎以火攻敌，罡风可震慑对手。'],
  ['雷纹虎','行动迅捷，雷啸可使对手眩晕。']
];
