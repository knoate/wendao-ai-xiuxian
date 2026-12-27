import { ITEMS, SCROLLS, getItemDef } from './stats.js';
import { countItem, addLog, touch } from './state.js';

export const roots={thunder:'雷',fire:'火',ice:'冰',ward:'盾'};
export const seals={burst:'爆裂',chain:'连锁',bind:'拘束'};
export const sealNames={ward:{burst:'坚壁',chain:'回灵',bind:'反震'}};
export function runeDesign(root,seal,title='') {
  if (!Object.hasOwn(roots,root)||!Object.hasOwn(seals,seal)) return null;
  const guard=root==='ward';
  const name=String(title).trim() || (sealNames[root]||seals)[seal]+roots[root]+'符';
  const power={burst:68,chain:40,bind:25}[seal];
  const desc=guard ? {burst:'凝成气血上限 36% 的护盾',chain:'护盾 22%，回复 12 灵力',bind:'护盾 20%，震击目标，造成气血上限 10% 的伤害'}[seal] :
    roots[root]+'系威力 '+power+{burst:'，重击单体',chain:'，波及其余敌人，造成 45% 伤害',bind:'，伤及气血时打断目标本轮施法'}[seal];
  return {name,desc,pattern:seal,...(guard?{ward:{burst:.36,chain:.22,bind:.20}[seal]}:{element:root,power})};
}

export function registerRune(state,root,seal,title='') {
  const scroll=runeDesign(root,seal,title);
  const fail=message=>({ok:false,message});
  if (!scroll || !/^[\p{L}\p{N}·]{2,12}$/u.test(scroll.name)) return fail('符名需 2 至 12 个字。');
  if ([...Object.values(ITEMS),...Object.values(state.customItems)].some(d=>d.name===scroll.name))
    return fail('已有同名物品，请另取符名。');
  const id='sigil_'+root+'_'+seal;
  if (state.customItems[id]) return fail('此组合已收录，请到符谱中绘制。');
  if (Object.keys(state.customItems).length>=400) return fail('物品记录已满。');
  state.customItems[id]={id,name:scroll.name,desc:scroll.desc,kind:'consumable',type:'battle',
    value:15,scroll,runeRoot:root};
  const message='收录符式「'+scroll.name+'」。';
  addLog(state,'item',message);
  touch(state);
  return {ok:true,message,id};
}
export function runeRecipes(state) {
  return Object.values(state.customItems||{}).filter(d=>d.runeRoot && d.scroll && d.id.startsWith('sigil_')).reverse().map(d=>({
    id:'craft_'+d.id,kind:'talisman',art:'talisman',name:d.name,desc:d.desc,stones:18,
    inputs:[{id:'spirit_herb',qty:2},{id:'beast_core',qty:1}],fixed:{id:d.id,qty:1}
  }));
}

export function glyph(state,id) {
  const root=getItemDef(state,id)?.runeRoot || SCROLLS[id]?.element || (id==='seal_scroll'?'ice':'ward');
  const spine={
    thunder:[[58,29],[31,54],[64,49],[40,75],[70,69],[43,105]],
    fire:[[53,29],[67,48],[52,64],[35,46],[27,77],[50,104],[74,78],[60,67]],
    ice:[[50,28],[50,101],[25,76],[75,49],[25,49],[75,76]],
    ward:[[50,28],[23,42],[29,80],[50,103],[71,80],[77,42],[50,28],[50,85]]
  }[root] || [[25,35],[73,77],[25,77],[73,35],[50,98]];
  const seal=getItemDef(state,id)?.scroll?.pattern;
  const tail=seal==='chain'?[[25,109],[76,109],[50,128]]:seal==='bind'?[[76,111],[25,111],[50,126]]:[[62,115],[35,128]];
  return [[20,19],[50,9],[80,19],...spine,...tail];
}

// 等弧长采样，分数不受触屏上报频率和绘制速度影响。
function sample(points) {
  const lengths=[0];
  for(let i=1;i<points.length;i++) {
    const [x,y]=points[i], [a,b]=points[i-1];
    lengths.push(lengths[i-1]+Math.hypot(x-a,y-b));
  }
  if (!(lengths.at(-1)>0)) return [];
  let j=1;
  return Array.from({length:96},(_,i)=>{
    const s=i/95*lengths.at(-1);
    while(j<lengths.length-1 && lengths[j]<s) j++;
    const t=(s-lengths[j-1])/(lengths[j]-lengths[j-1]||1);
    return points[j-1].map((v,k)=>v+(points[j][k]-v)*t);
  });
}
export function traceScore(path,stroke) {
  if (!Array.isArray(stroke)||stroke.length<2||stroke.length>4096||
    !stroke.every(p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite))) return 0;
  const goal=sample(path),ink=sample(stroke);
  if (!ink.length) return 0;
  const error=goal.reduce((sum,[x,y],i)=>sum+Math.min(30,Math.hypot(x-ink[i][0],y-ink[i][1])),0)/goal.length;
  return Math.max(0,Math.round(100-error*2.5));
}
export function arrayPlan(state,ids=state.player.runeArray) {
  if (!Array.isArray(ids)||ids.length!==3) return null;
  const needs=new Map();
  let wards=0,seals=0,lightning=0;
  for(const id of ids) {
    const def=Object.hasOwn(SCROLLS,id)?SCROLLS[id]:state.customItems?.[id]?.scroll;
    if (!def) return null;
    needs.set(id,(needs.get(id)||0)+1);
    if (def.ward) wards++;
    else if (def.seal===true || def.pattern==='bind') seals++;
    if (def.element==='thunder') lightning++;
  }
  const kind=lightning===3?'雷':wards>=2?'守':seals>=2?'禁':'攻';
  const [name,desc]={
    雷:['三才雷阵','敌方施法时，雷击全体敌人，威力 95'],
    守:['玄武阵','首轮获得气血上限 55% 的护盾'],
    禁:['锁灵阵','敌方施法时，打断本轮所有敌方施法'],
    攻:['破军阵','首轮攻击敌方全体，威力 65']
  }[kind];
  return {name,desc,kind,needs,ready:[...needs].every(([id,n])=>countItem(state,id)>=n)};
}
export function prepareArray(state,ids) {
  if (ids===null) delete state.player.runeArray;
  else {
    const plan=arrayPlan(state,ids);
    if (!plan?.ready) return {ok:false,message:'战符不足，无法布阵。'};
    state.player.runeArray=[...ids];
  }
  touch(state);
  return {ok:true,message:ids?'布阵完毕，实战触发后自动解除。':'已撤阵。'};
}
