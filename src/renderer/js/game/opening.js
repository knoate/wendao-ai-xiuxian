import {rootTitle,realmTitle,getItemDef,traitTierOf} from './stats.js';
import {currentMapNode} from './map.js';
import {roadRoute} from './journey.js';
import {bulletin} from './regional-events.js';

export const modes={
  free:{name:'逍遥',budget:0,stones:100,exp:100},
  standard:{name:'标准',budget:30,stones:100,exp:100},
  hard:{name:'逆天',budget:15,stones:50,exp:75},
  custom:{name:'自定义',budget:40,stones:100,exp:100}
};
export function creationRules(config={}){
  const mode=Object.hasOwn(modes,config.mode)?config.mode:'free';
  const result={mode,...modes[mode]};
  if(mode==='custom'){
    for(const [key,min,max] of [['budget',0,200],['stones',0,300],['exp',25,300]]){
      if(Number.isFinite(config[key])) result[key]=Math.max(min,Math.min(max,Math.round(config[key])));
    }
  }
  return result;
}
export const traitCost=traits=>traits.reduce((n,t)=>n+traitTierOf(t).points,0);
const stories={
  mortal:['初叩仙门','从前只在乡人口中听过仙门的传闻。今天，你终于走到了传闻里的地方。','打听凡人拜师的门路'],
  rogue:['散修立足','无门无派，行囊里的东西便是全部家当。找一处能安身修炼的地方，是眼下第一件事。','打听附近的散修落脚处'],
  clan:['旧族新途','临行前，族中长辈反复嘱咐你，在外行走，莫轻易报出家门。','暗中打听族中旧识的下落'],
  sect:['山门初试','师门教你的第一课是辨认山势。若连退路也记不住，遇上变故又如何护住同门？','向同门请教入门规矩'],
  herbalist:['寻草辨脉','你蹲下捻开一撮湿土。泥土里透着清苦药香，附近或许有灵草生长。','沿着药香查找灵草'],
  hunter:['循踪入道','一行足印没入草间。你看了看折断的草茎，凭往日狩猎的经验，这东西刚离开不久。','伏低身子辨认足迹'],
  merchant:['商路初探','离家时听得最多的一句话，是先认路，再谈买卖。一条平安的商路，有时比灵石还贵。','向来往商旅打听行情'],
  outcast:['孤身避祸','你将旧日来历藏在心底。人群中有人提及魔修二字，你下意识放缓了脚步。','隐去来历，留意四周的议论']
};

export function setupOpening(s,rules,traits){
  const p=s.player,here=currentMapNode(s.map);
  const cost=traitCost(traits);
  if(rules.budget && cost>rules.budget) throw Error('命格超出预算，请减少命格或调整难度');
  s.opening.rules=rules;
  p.stones=Math.round(p.stones*rules.stones/100);
  const q=s.quests[0];
  const [title]=stories[p.backgroundId]||stories.rogue;
  const reachable=n=>n.discovered!==false && n.status!=='ruined' && roadRoute(s.map,n,{travel:1});
  const places=s.map.nodes.filter(reachable);
  const wild=places.find(n=>['wilds','secret'].includes(n.type));
  const next=places.find(n=>n!==here && ['town','market'].includes(n.type))||places.find(n=>n!==here);
  const library=here.places?.find(n=>n.type==='library' && n.discovered!==false);
  let target=here.name,type='explore',text='在舆图施展神识，探查'+target;
  if(p.backgroundId==='sect' && library){
    target=here.name+' · '+library.name; type='visit';text='进入'+target;
  } else if(['hunter','herbalist'].includes(p.backgroundId)&&wild){
    target=wild.name;
    text='探查'+target+(p.backgroundId==='hunter'?'的兽踪':'的药草分布');
  } else if(['merchant','clan'].includes(p.backgroundId)&&next){
    target=next.name;type='visit';text='前往'+target+(p.backgroundId==='merchant'?'查访商路':'寻找旧识');
  } else if(p.backgroundId==='outcast'&&next){
    target=next.name;text='隐匿行迹，探查'+target;
  }
  q.title=title;
  q.desc=text+'。'+(type==='visit'?'抵达后自动结算。':'在目标地点打开山川志，使用神识探查。');
  q.objectives=[{type,target,text,count:1,done:false,progress:0}];
  q.rewards={stones:8+2*p.realm,...(p.mortal?{}:{exp:10*(1+p.realm)})};
  s.trackedQuestId=q.id;
}

export function openingFacts(s){
  const {player:p,opening:o}=s;
  const node=currentMapNode(s.map);
  return {道号:s.name,性别:p.gender,年龄:p.age,境界:realmTitle(p),灵根:rootTitle(p),出身:o.backgroundName,
    命格:o.traitName,天赋:s.talent?.name,前半生:s.lifeSummary,传承:o.legacyBoonName,
    所在:s.location,地貌:node.desc,当地见闻:bulletin(s).slice(0,2).map(r=>r.node.name+'·'+r.event.title),
    相识:s.npcs.slice(0,6).map(n=>[n.name,n.relationship,n.location]),功法:p.skills,
    行囊:s.inventory.map(i=>getItemDef(s,i.id)?.name+'×'+i.qty),灵石:p.stones,起始任务:s.quests[0]?.desc};
}
export function localOpening(s){
  const f=openingFacts(s);
  const [,hook,choice]=stories[s.player.backgroundId]||stories.rogue;
  const memories=[f.前半生?.slice(0,125),f.命格 && '命格「'+f.命格+'」随身，往后吉凶，还得由你自己来定。',
    f.传承 && '前尘留下的「'+f.传承+'」，是这一世多出的一分倚仗。'].filter(Boolean);
  const identity=f.道号+'，年'+f.年龄+'，'+f.出身+'，身具'+f.灵根+'。'+(s.player.mortal?'如今尚未引气入体。':'一身修为已至'+f.境界+'。');
  const text=['【'+f.所在+'】',identity+hook,f.地貌,memories.join(''),
    f.相识.length?'念及故人'+f.相识.slice(0,2).map(n=>n[0]).join('、')+'，你将眼下的处境又盘算了一遍。':'',f.当地见闻.length?'耳边传来一则消息：'+f.当地见闻[0]+'。':'',
    '你定下眼前的打算：'+s.quests[0].objectives[0].text+'。'].filter(Boolean).join('\n\n');
  return {text,choices:[choice,'观察'+s.startScene.name+'周围的人与路','清点随身物品，筹划下一步']};
}
import {pastLifeContext} from './memory.js';
export function openingMessages(s){
  return [{role:'system',content:'为仙侠文字游戏写一个第二人称中文开场，约250至450字。依据给定人物、出生地、前半生和已知羁绊，以具体动作引出起始任务。境界和身份必须准确，不预设玩家行动、战果、物品增减或未有的亲缘。未在场的故人只能回忆。停在选择前。给既定任务起一个独特的短标题和一句缘由，禁止更改实际目标和奖励。仅输出 JSON {"title":"任务名","hook":"任务缘由","text":"正文","choices":["具体行动","具体行动","具体行动"]}。不要输出状态块。'},
    {role:'user',content:JSON.stringify({...openingFacts(s),前尘:pastLifeContext(s)||undefined})}];
}
export function parseOpening(raw){
  try{
    const value=JSON.parse(String(raw).trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\x60{3}$/,''));
    if(typeof value.text!=='string'||value.text.trim().length<60||value.text.length>2000||/<\/?state\b/i.test(value.text)) return null;
    const choices=[...new Set((Array.isArray(value.choices)?value.choices:[]).filter(c=>typeof c==='string'&&c.trim()&&c.length<=80).map(c=>c.trim()))].slice(0,4);
    if(choices.length<2) return null;
    const clean=(value,max)=>typeof value==='string' && !/[<>\n]/.test(value)?value.trim().slice(0,max):'';
    return {text:value.text.trim(),choices,title:clean(value.title,24),hook:clean(value.hook,70)};
  }catch{return null;}
}

