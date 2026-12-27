// 斗势只存在于本场战斗。绝式由当前流派决定，调用方不能传入自定义倍率。
export const FLOW_MAX = 3;
const forms = {
  free:  ['归元一击','物攻直击，回灵 10。',{physical:true,power:65,spirit:10}],
  sword: ['万剑归宗','金系物攻，消耗全部剑意，每层加 45% 物攻。',{physical:true,power:90,element:'metal'}],
  body:  ['金刚伏魔','物攻反震，获得气血上限 25% 的护盾。',{physical:true,power:50,ward:0.25}],
  mage:  ['九霄雷引','雷法群攻。先用水术挂湿，可触发雷暴。',{element:'thunder',power:80,all:true}],
  rune:  ['焚天敕令','火法引燃，回复 6 灵力，不耗战符。',{element:'fire',power:95,spirit:6}],
  pill:  ['回天玉露','恢复 30% 气血、8 灵力并解毒，不耗丹药。',{heal:0.3,spirit:8}],
  array: ['玄冰锁阵','冰法群攻并结盾 12%。浸湿目标会冻结。',{element:'ice',power:45,all:true,ward:0.12}],
  beast: ['百兽齐鸣','物攻直击，本回合立即唤协战单位出手。',{physical:true,power:75}],
  soul:  ['离魂断念','暗系法攻，封住目标本轮已预告的施法。',{element:'dark',power:70}],
  blood: ['血海还生','暗系法攻，按实际削减气血的 35% 吸血。',{element:'dark',power:100}]
};

export function finisher(battle) {
  const [name,desc,form] = forms[battle.path] || forms.free;
  const power = (form.power || 0) + (battle.path==='sword' ? 45*battle.swordIntent : 0);
  const skill = form.heal ? null : {
    source:'finisher', element:form.element, physical:form.physical,
    target:form.all?'all':'single',active:{power}
  };
  let blocked = '';
  if (battle.over) blocked='斗法已结束';
  else if (battle.playerStatus?.stun?.turns>0) blocked='眩晕中';
  else if ((battle.flow || 0)<FLOW_MAX) blocked='斗势未满';
  else if (form.heal && battle.playerHp>=battle.playerMaxHp && battle.playerSpirit>=battle.playerMaxSpirit &&
    !battle.playerStatus?.poison) blocked='气血灵力已满且未中毒';
  return {name,desc,...form,skill,blocked};
}

export function follows(battle,kind) {
  return battle.flowLast?.turn===battle.turn-1 && battle.flowLast.kind===kind;
}

// 仅在玩家主招完结后调用一次。群攻、队友、反应扩散都不能额外攒势。
export function buildFlow(battle,action,tool,events) {
  if (action==='finisher' || action==='flee' || action==='wait') return;
  const hit = events.some(e=>e.kind==='player' && (e.damage>0 || e.absorbed>0));
  const spell = events.find(e=>e.skill && (e.kind==='player' || e.kind==='good'));
  let kind=action;
  if (tool) kind=tool.scroll?'scroll':'relic';
  else if (action==='skill' && !spell && hit) kind='attack';
  if (kind==='attack' && !hit) return;
  if (kind==='skill' && !spell) return;
  if (kind==='item' && !events.some(e=>e.kind==='good')) return;
  if (!['attack','defend','charge','interrupt','item','skill','scroll','relic'].includes(kind)) return;
  const key=kind==='skill' ? 'skill:'+spell.skill : kind;
  const link=(kind==='relic' && follows(battle,'skill')) || (kind==='skill' && follows(battle,'relic'));
  const previous=battle.flowLast;
  const gain=link ? 2 : Number(previous?.key!==key);
  battle.flowLast={kind,key,turn:battle.turn};
  const before=battle.flow || 0;
  battle.flow=Math.min(FLOW_MAX,before+gain);
  if (link || (before<FLOW_MAX && battle.flow===FLOW_MAX)) {
    const title=link?'法器合鸣':'斗势已满';
    events.push({kind:'good',reaction:title,text:title+' · 斗势 '+battle.flow+'/'+FLOW_MAX+
      (battle.flow===FLOW_MAX?'，可施展「'+finisher(battle).name+'」。':'。')});
  }
}
