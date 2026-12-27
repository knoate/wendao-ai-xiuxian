// 传说命格的基础加减由角色创建系统统一结算，下面只处理持续效果。
const trait=(id,name,desc,combat={},extra={})=>({id,name,desc,combat,tier:'legend',...extra});
export const LEGENDS=[
  trait('fortune_child','天命之子','天眷其身，赶路时更容易撞见灵泉、遗物和行脚高人。',{},{luck:10}),
  trait('martial_only','一介武夫','不修术法，专炼筋骨。独得体术「裂岳拳」，以物攻破敌，不耗灵力。',{atk:10,def:10,mAtk:-10,mp:-10},{skills:['裂岳拳']}),
  trait('arcane_master','法道宗师','不能以肉身伤敌，寻常出手亦化为法攻。独得高阶术法「九霄雷狱」。',{mAtk:10,mp:10,atk:-10,def:-10},{skills:['九霄雷狱']}),
  trait('long_blood','长生血脉','长生种遗脉，初始寿元与情欲翻倍。',{},{luck:10,charm:10}),
  trait('dao_embryo','先天道胎','与大道相亲，获得修为 +50%。修至圆满，冲关必成。',{sense:10,mp:10},{luck:10}),
  trait('beast_king','万兽之王','遇到未驯或亲近的灵兽时可令其直接认主。御兽之道有得有失，自身攻势减弱三成。',{sense:10,atk:-10,mAtk:-10},{charm:10}),
  trait('puppet_lord','傀儡师','舍血肉而寄心于机巧。自带玄铁傀儡，每逢斗法先为主人撑起护盾。',{sense:10,mp:10,def:-10}),
  trait('gu_master','蛊术师','以心血饲蛊。自带碧鳞蛊，开战时放蛊，令群敌中毒三回合。',{sense:10,mAtk:10,def:-10}),
  trait('benevolent_healer','医者仁心','救人一命，胜造浮屠。治疗术效力翻倍，不能学习攻击性法术。自带「回春灵雨」。',{mp:10,atk:-10,mAtk:-10},{charm:10,skills:['回春灵雨']}),
  trait('ill_star','灾星降世','每轮攻势增强一成，最高翻倍。初遇易遭人厌弃，途中奇遇化为劫难。',{atk:10,mAtk:10},{luck:-10}),
  trait('spell_eye','破法之瞳','看破幻术，敌方施法有三成几率被看破而失效。',{sense:10,penMagic:10}),
  trait('gold_body','不灭金身','金身护体，受到的斗法伤害减半，获得修为减少两成。',{def:10,mDef:10}),
  trait('phoenix_line','凤凰血脉','免疫火系攻击，濒死时可浴火重生一次。',{mAtk:10},{luck:10}),
  trait('charm_body','魅魔之体','社交检定必成。可汲取同地修士的积累，或与相熟之人共同参修，双方受益。每人每回合一次。',{mp:10},{charm:10}),
  trait('element_body','元素圣体','开局选定本命元素。吸收同系伤害化为法力，受到克制元素伤害翻倍。',{mAtk:10}),
  trait('no_emotion','太上忘情','心如止水，不受眩晕与心魔侵扰，也无法建立正面羁绊。',{sense:10},{charm:-10}),
  trait('cause_sight','因果之线','拨动因果，可在命格页预见行动眼前的消耗、收获和风险。',{sense:10},{luck:10}),
  trait('fortune_thief','窃天者','实战击败敌人后有三成几率窃取一点气运。',{mAtk:10,sense:10},{luck:-10}),
  trait('demon_born','天魔转世','实战取胜可将敌人化为随行魔仆，无法修习仙道功法。',{mAtk:10},{charm:10,luck:-10}),
  trait('spirit_link','器灵共生','开局与「同心灵镜」结契，不可转让，灵契每升一层便添五年寿元与一分情欲。',{atk:10,mAtk:10},{items:[{id:'heart_mirror',qty:1}]}),
  trait('paint_immortal','画中仙','寄神丹青，以虚化实。独得护身神通「江山入画」，肉身所受物理伤害增加五成。',{sense:10,mAtk:10,def:-10},{skills:['江山入画']}),
  trait('blade_bone','剑骨','一身筋骨皆为利剑。近身攻击与体术威力提升五成。',{atk:10,penPhys:10,def:-10}),
  trait('dream_walker','入梦者','可入梦探知他人的隐秘，或种下心魔令其三日无法修行。每次入梦自身心魔 +1，每人每回合一次。',{sense:10,mDef:-10},{charm:10}),
  trait('solitary_star','天煞孤星','孤身问道，无法与人结下羁绊或同行。独修获得修为 +50%。',{atk:10,mAtk:10},{charm:-10,luck:-10})
];
export const ELEMENT_CHOICES={metal:'金',wood:'木',water:'水',fire:'火',earth:'土',wind:'风',ice:'冰',thunder:'雷'};
export const LEGEND_SKILLS={
  裂岳拳:{name:'裂岳拳',physical:true,element:'earth',active:{cost:0,power:42},cooldown:1,desc:'纯以筋骨发劲，震裂山石。',effect:{preset:'slash',projectile:'none',color:'#e4ae69'}},
  九霄雷狱:{name:'九霄雷狱',element:'thunder',active:{cost:18,power:48},cooldown:2,target:'all',desc:'引动九霄雷光，遍击群敌。',effect:{preset:'storm',projectile:'bolt',color:'#b8adff'}},
  回春灵雨:{name:'回春灵雨',element:'wood',active:{cost:10,power:24},mechanic:'heal',support:true,desc:'灵雨洗伤，为自身恢复气血。',effect:{preset:'bloom',projectile:'none',color:'#78d598'}},
  江山入画:{name:'江山入画',element:'water',active:{cost:12,power:46},support:true,desc:'山川入卷，化作护身屏障。',effect:{preset:'shield',projectile:'none',color:'#80cdd9'}}
};
export const mirror={name:'同心灵镜',kind:'equipment',slot:'treasure',quality:'superior',value:0,
  spiritName:'镜心',bonus:{spirit:20},desc:'与你同寿的器灵，装备后可于斗法中催动并温养。'};
export const holds=(p,id)=>!!p?.traits?.includes(id);
export const noBond=p=>holds(p,'no_emotion')||holds(p,'solitary_star');
export function limitBond(p,n){
  if(!noBond(p)) return;
  n.companion=false;
  if(holds(p,'solitary_star')||n.affinity>0){
    n.affinity=0;
    n.relationship='疏离';
  }
}
export function studyBan(p,name,d){
  if(!p) return '';
  const exclusive=Object.hasOwn(LEGEND_SKILLS,name);
  const def=exclusive?LEGEND_SKILLS[name]:d;
  if(exclusive && !LEGENDS.some(t=>t.skills?.includes(name)&&holds(p,t.id))) return '此为命格专属神通。';
  if(holds(p,'demon_born') && /仙道|仙法|正道|仙诀|仙经|仙宗|仙家/.test(name+(def?.desc||''))) return '天魔转世，无法修习仙道传承。';
  if(def?.physical || def?.passive && !def.active) return '';
  if(holds(p,'martial_only')) return '一介武夫，无法修习法术。';
  const support=def?.support||['heal','shield','cleanse'].includes(def?.mechanic)||def?.effect?.preset==='shield'||def?.type==='heal';
  if(holds(p,'benevolent_healer')&&!support) return '医者仁心，无法修习攻击性法术。';
  return '';
}
export function legendConflict(ids){
  const p={traits:ids};
  for(const t of LEGENDS){
    if(!holds(p,t.id)) continue;
    for(const name of t.skills||[]){
      const reason=studyBan(p,name);
      if(reason) return reason+'请调整与「'+t.name+'」冲突的命格。';
    }
  }
  return '';
}
export function studyRate(p){
  return (holds(p,'dao_embryo')?1.5:1)*(holds(p,'gold_body') ? 0.8 : 1)*(holds(p,'solitary_star')?1.5:1);
}
export function legendaryContext(s){
  const p=s.player,rows=LEGENDS.filter(t=>holds(p,t.id));
  if(!rows.length) return '';
  const extra=[];
  if(p.immuneElement) extra.push('本命元素为'+ELEMENT_CHOICES[p.immuneElement]);
  if(p.phoenixSpent) extra.push('涅槃机会已用尽');
  if(p.desire!=null) extra.push('情欲 '+p.desire);
  return '传说命格（仅对持有者生效，不重复发放或替代本地结算）'+rows.map(t=>t.name+'·'+t.desc).join('')+extra.join('，');
}

