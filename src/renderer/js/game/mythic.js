// 神迹与现有命格共用点数、开局属性与存档。特殊能力仅由实际持有者触发。
const ten=(...keys)=>Object.fromEntries(keys.map(key=>[key,10]));
const all=ten('atk','mAtk','def','mDef','sense','mp','spd');
const trait=(id,name,desc,combat={},extra={})=>({id,name,desc,combat,tier:'mythic',...extra});
const item=id=>[{id,qty:1}];
export const MYTHIC_TRAITS=[
  trait('wheel_return','轮回者','前尘一梦，故物随身。开局随机获得高阶法宝或功法残篇，赶路偶遇前世宿敌。',ten('sense'),{luck:10}),
  trait('soul_lord','噬魂之主','噬魂剑随生。实战斩敌，每吞一魂永久提升物攻、法攻、法力各 1 点。',ten('atk','mAtk'),{luck:-10,items:item('soul_blade')}),
  trait('natural_dao','道法自然','丹、器、符更易成功和出精品，灵田增产，收服灵兽时仍可获得灵石。',{sense:10,atk:-10,mAtk:-10},{charm:10}),
  trait('world_child','世界之子','气运加身。途中奇遇必得善果，濒死时必有生机。寿尽仍归天地。',{},{luck:10}),
  trait('sky_vial','掌天瓶','一滴青露抵五百日。洞府灵田生长速度 ×500，采收后可继续催熟下一茬。',ten('mp'),{luck:10,items:item('heaven_vial')}),
  trait('origin_roll','鸿蒙金榜','开局得神级功法残篇。每次晋层或晋境，十项战斗属性额外成长，气运、魅力各增 1。',all,{luck:10}),
  trait('dao_union','与道合真','一呼一吸皆为悟道。每过一日自然积累 2 点基础修为，仍须自行冲关。',ten('sense','mp')),
  trait('true_word','言出法随','以言为敕。斗法中耗四成法力，宣告对手本轮止戈，或令自身伤势复原。',ten('mp','sense'),{charm:10}),
  trait('rewrite_fate','剧本篡改者','一生一次逆转死局。濒死时恢复全部气血、法力，斗法中另得护盾。',{sense:10},{luck:10}),
  trait('seer','观测者','洞见人物隐命、修为与物品详情。可在命格页观测，在众生谱识破奇命。',ten('sense')),
  trait('sealed_god','唯一神性','持有封印神器。初遇神、魔、仙、佛一脉时，彼方对你怀有敌意。',ten('atk','mAtk','def','mDef'),{items:item('sealed_seal')}),
  trait('void_walker','虚空行者','穿行空间夹层，能以挪移跨越阵法、阻隔与未探明的道路。',ten('spd')),
  trait('all_furnace','万法熔炉','以身作炉。可在命格页融合已学功法及自身血脉，另创新术，原法保留。',ten('atk','mAtk')),
  trait('creation_blood','创世血脉','以自身一成气血造化低阶物品，不可耗尽最后一点气血。',ten('mp'),{charm:10}),
  trait('end_body','终焉魔体','攻击附带终结，对生灵造成双倍伤害。',ten('atk','mAtk'),{charm:-10}),
  trait('sword_domain','无限剑制','神海藏剑。可在命格页反复复制已见过的剑类法宝。',ten('sense','mp','atk')),
  trait('quest_system','系统','在命格页领令，根据近期经历派发任务，可获专属器物、功法玉简、百艺心得或修炼物资。',{},{luck:10}),
  trait('world_trade','万界之商','随时打开万界商铺，使用自身灵石交易。商货随近期剧情与行踪更替。',{},{charm:10}),
  trait('shadow_lord','暗影君王','斩敌后自动抽取暗影，无数量上限。影军每轮助战，可在命格页号令出战或蛰伏。',ten('mp','sense')),
  trait('pangu_heir','盘古遗泽','肉身潜力无穷。每场实战得胜，永久增长 5 气血、1 物攻和 1 物防。',ten('atk','def')),
  trait('all_paths','三千大道','万法皆可参修。研习无视灵根、境界与前置门派功法限制，仍需获得传承。',ten('sense','mp')),
  trait('nano_core','纳米核心','战甲免疫物理攻击，每轮修复 5% 气血，能分析人物与物品，随时切换攻防形态。',ten('def','atk','sense')),
  trait('dao_copy','道法摹写者','目睹敌方神通，可在斗法中摹写一次，无需灵力，消耗自身两成气血。',ten('sense','mp')),
  trait('primordial_body','洪荒之体','洪荒之气护体，所受术法伤害减少九成，免疫敌方施加的眩晕与中毒。',ten('def','mDef'))
];

export const MYTHIC_ITEMS={
  soul_blade:{name:'噬魂剑',kind:'equipment',quality:'exquisite',slot:'weapon',bonus:{atk:10},value:0,desc:'一剑藏万魂。吞噬所得永久归于剑主。'},
  heaven_vial:{name:'掌天瓶',kind:'misc',value:0,desc:'青露随月而生，自动滋养洞府灵田。'},
  sealed_seal:{name:'封神印·封印',kind:'equipment',quality:'exquisite',slot:'accessory',bonus:{hp:50,spirit:30},value:0,desc:'神印尚未解封，余威仍可庇护神魂。'},
  old_sword:{name:'前尘归墟剑',kind:'equipment',quality:'exquisite',slot:'weapon',bonus:{atk:25},value:0,desc:'轮回未能磨灭剑上的旧痕。'}
};
export const hasGift=(s,id)=>s?.player?.traits?.includes(id)===true;
// 存档仍用有限整数，交易和结算后由商铺补足，避免 Infinity 经 JSON 序列化变成 null。
export const stoneText=p=>p?.stones??0;
export const insight=s=>hasGift(s,'seer')||hasGift(s,'nano_core');
export function mythicContext(s){
  const gifts=MYTHIC_TRAITS.filter(t=>hasGift(s,t.id));
  if(!gifts.length) return '';
  const m=s.player.miracles||{};
  return '所持神迹（仅持有者有此特例，按实际触发描写，不替系统发奖、扣费或再次加成）：'+
    gifts.map(t=>t.name+'·'+(t.id==='rewrite_fate'&&m.rewritten?'已经用尽。':t.desc)).join('')+
    (hasGift(s,'world_trade')?'描写万界商铺时，每件在售商品单独按「【物品名】 售价：数字枚下品灵石。说明：用途」列出，使用正整数。浏览不扣款、不发物，购买由商铺按钮结算。':'')+
    (hasGift(s,'quest_system')&&m.order?'系统当前任务「'+m.order.title+'」：'+m.order.target+(m.order.extra?'、'+m.order.extra.target:'')+'。由命格页核验和发奖。':'')+
    (m.shadows?'影军现有'+m.shadows+'名。':'');
}

export function rescue(s,battle){
  const p=s.player;
  if(hasGift(s,'world_child')) return '世界之子';
  if(hasGift(s,'rewrite_fate')&&!p.miracles?.rewritten&&!battle?.rewriteUsed){
    if(battle) battle.rewriteUsed=true;
    if(!battle?.testMode) (p.miracles??={}).rewritten=true;
    return '剧本篡改者';
  }
  if(hasGift(s,'phoenix_line')&&!p.phoenixSpent&&!battle?.phoenixUsed){
    if(battle) battle.phoenixUsed=true;
    if(!battle?.testMode) p.phoenixSpent=true;
    return '凤凰血脉';
  }
  return '';
}
export function growBody(p,bonus){
  const growth=(p.miracles??={}).growth??={};
  for(const [key,value] of Object.entries(bonus)){
    growth[key]=(growth[key]||0)+value;
    p.combat[key]+=value;
  }
}
export function mythicVictory(s,battle,choice){
  const p=s.player,notes=[];
  if(battle.testMode||['spar','ordeal'].includes(battle.mode)) return notes;
  const count=(battle.targets||[battle.enemy]).filter(t=>t.hp<=0 &&
    !(t===battle.enemy && ['enslave','bond','mercy','levy'].includes(choice))).length;
  if(count && hasGift(s,'soul_lord')){
    growBody(p,{atk:count,mAtk:count,mp:count});
    notes.push('噬魂剑吞纳 '+count+' 道魂魄，物攻、法攻与法力各 +'+count+'。');
  }
  if(count && hasGift(s,'shadow_lord')){
    const m=p.miracles??={};
    m.shadows=(m.shadows||0)+count;
    notes.push('影军新增 '+count+' 名，现有 '+m.shadows+' 名。');
  }
  if(hasGift(s,'pangu_heir')){
    growBody(p,{hp:5,atk:1,def:1});
    notes.push('盘古遗泽淬体，气血 +5、物攻与物防各 +1。');
  }
  return notes;
}

