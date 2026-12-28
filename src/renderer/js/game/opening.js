import {factionContext} from './faction-book.js';
import {legendaryContext} from './legend.js';
import {stoneText,mythicContext} from './mythic.js';
import {ensembleContext,societyRules} from './ensemble.js';
import { worldOriginText, worldFields } from './birth-world.js';
import {biographyText} from './biography.js';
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

export const prologues={
  origin:'出身初途',oldDebt:'故里来信',mentor:'师门试心',news:'山河异闻'
};

export function prologueOffer(offers,key){
  if(key==='news') return offers.find(a=>a.eventKey && ['wave','shortage'].includes(a.key));
  if(key==='mentor'||key==='oldDebt') return offers.find(a=>a.key===key);
}

function prologueScene(s){
  const q=s.quests.find(q=>q.id===s.opening.firstQuestId)||s.quests[0];
  const a=q?.arc;
  if(!a) return {q};
  const target=a.steps[0].target;
  const goal=a.steps[a.index]||a.steps[0];
  const lead=goal.type==='resolve' && goal.target!==currentMapNode(s.map).name
    ?'前往'+goal.target+'，准备'+goal.text.split(' · ')[0]:goal.text;
  const b=s.biography;
  const letters={
    rescue:'信纸里夹着半截竹叶。纸上只写了一句：“渡口又响了三声哨，可吹哨的人，分明没在岸上。”',
    rival:'一张账页的拓印从信封里滑了出来。墨印缺了一角，与你当年在书箱里见过的那枚分毫不差。',
    seal:'信封用一枚残印封口。隔着灯火，印上的水纹恰好能与师父交给你的那张族谱接上。'
  };
  switch(a.key){
    case 'oldDebt':
      if(b.source==='ai') return {q,lead,scene:b.story,choices:['找'+a.npc+'了解详情','查探'+b.enemy+'的行踪']};
      return {q,lead,scene:'一封从'+b.home+'辗转送来的旧信，落款处只有“'+b.clan+'”几个字。'+letters[b.past]+'信末另有一行小字，提到了'+a.npc+'。',choices:['辨认信上的笔迹，查问送信人的来历','打听返回'+target+'的路上有何凶险']};
    case 'mentor': return {q,lead,scene:'旧日授课时，'+a.npc+'常说，临敌先看退路。如今传来的口信里，师父只点了一个地名——'+target+'。末尾还有一句警示：有人拦路，切莫轻敌。',choices:['回想师父传授的应敌之法','打听拦路修士的来历与修为']};
    case 'shortage': return {q,lead,scene:'求药的告示才贴出来，墨迹还没干。'+target+'的药铺已断了货，眼下急缺三株凝露草。',choices:['清点行囊里的凝露草','向采药人打听凝露草的生长之处']};
    case 'wave': return {q,lead,scene:'一声急锣打断了四下的交谈。报信的人衣袖尽是血痕，指着舆图上的'+target+'说，兽群背后还有一头兽王。',choices:['向报信人询问兽王的弱点','查清沿途险地，准备应战']};
    default: return {q};
  }
}

export function openingFacts(s){
  const {player:p,opening:o}=s;
  const node=currentMapNode(s.map);
  const {q,lead,scene}=prologueScene(s);
  return {序章:prologues[o.prologue]||prologues.origin,引子:scene,首要行动:lead||q?.objectives[0]?.text,任务名:q?.title,期限:q?.arc?.days,道号:s.name,性别:p.gender,年龄:p.age,境界:realmTitle(p),灵根:rootTitle(p),出身:o.backgroundName,
    命格:o.traitName,天赋:s.talent?.name,前半生:s.lifeSummary,家世年谱:biographyText(s),初局:worldOriginText(s),传承:o.legacyBoonName,
    所在:s.location,地貌:node.desc,当地见闻:bulletin(s).slice(0,2).map(r=>r.node.name+'·'+r.event.title),
    相识:s.npcs.slice(0,6).map(n=>[n.name,n.relationship,n.location]),功法:p.skills,
    行囊:s.inventory.map(i=>getItemDef(s,i.id)?.name+'×'+i.qty),灵石:stoneText(p),起始任务:q?.desc};
}
export function localOpening(s){
  const f=openingFacts(s);
  const [,hook,choice]=stories[s.player.backgroundId]||stories.rogue;
  const b=s.biography;
  const memories=[b?.source==='ai'?b.prose:b && '你在'+b.clan+'长大。'+b.timeline.find(e=>e.age===11).text+
    (b.elapsed?'自十六岁立志，已过去'+b.elapsed+'年。':''),f.前半生?.slice(0,125),f.命格 && '命格「'+f.命格+'」随身，往后吉凶，还得由你自己来定。',
    f.传承 && '前尘留下的「'+f.传承+'」，是这一世多出的一分倚仗。'].filter(Boolean);
  const identity=f.道号+'，年'+f.年龄+'，'+f.出身+'，身具'+f.灵根+'。'+(s.player.mortal?'如今尚未引气入体。':'一身修为已至'+f.境界+'。');
  const branch=prologueScene(s);
  const text=['【'+f.所在+'】',branch.scene,identity+(branch.scene||b?.source==='ai'?'':s.player.realm>0?'重返人间，旧日的山川已经换了模样。':hook),f.地貌,memories.join(''),
    s.birthWorld?'故乡传来消息，'+s.birthWorld.sides.join('与')+'正为「'+worldFields.omen[1][s.birthWorld.omen]+'」相争。'+b.clan+'素来仰仗'+s.birthWorld.sides[s.birthWorld.side]+'，这一局的胜负，怕也要牵动家中生计。':'',
    s.ensemble?.chronicle[0]?.text,
    f.相识.length?'念及故人'+f.相识.slice(0,2).map(n=>n[0]).join('、')+'，你将眼下的处境又盘算了一遍。':'',!branch.scene && f.当地见闻.length?'耳边传来一则消息：'+f.当地见闻[0]+'。':'',
    '眼下的线索指向一件事：'+f.首要行动+'。'].filter(Boolean).join('\n\n');
  if(branch.scene) return {text,choices:[branch.lead,...branch.choices]};
  return {text,choices:[choice,'观察'+s.startScene.name+'周围的人与路','清点随身物品，筹划下一步']};
}
import {pastLifeContext} from './memory.js';
export function openingMessages(s){
  return [{role:'system',content:societyRules+'为仙侠文字游戏写一个第二人称中文开场，约250至450字。依据给定人物、出生地、前半生和已知羁绊，以具体动作引出起始任务。若有众生近况，可借街谈或见闻让一位修士带着自己的目的经过，不必与玩家结缘。境界和身份必须准确，不预设玩家行动、战果、物品增减或未有的亲缘。未在场的故人只能回忆。停在选择前。若有引子，沿用其具体线索、人物与地点，以首要行动作为第一个选项，沿用任务名。否则给既定任务起一个独特的短标题和一句缘由，禁止更改实际目标和奖励。仅输出 JSON {"title":"任务名","hook":"任务缘由","text":"正文","choices":["具体行动","具体行动","具体行动"]}。不要输出状态块。'},
    {role:'user',content:JSON.stringify({...openingFacts(s),势力志:factionContext(s),传说:legendaryContext(s),神迹:mythicContext(s),众生:ensembleContext(s),前尘:pastLifeContext(s)||undefined})}];
}
export function parseOpening(raw){
  try{
    const value=JSON.parse(String(raw).trim().replace(/^\x60{3}(?:json)?\s*/i,'').replace(/\x60{3}$/,''));
    if(typeof value.text!=='string'||value.text.trim().length<60||value.text.length>2000||/<\/?state\b/i.test(value.text)) return null;
    const choices=[...new Set((Array.isArray(value.choices)?value.choices:[]).filter(c=>typeof c==='string'&&c.trim()&&c.length<=80&&!/[<>\r\n]/.test(c)).map(c=>c.trim()))].slice(0,4);
    if(choices.length<2) return null;
    const clean=(value,max)=>typeof value==='string' && !/[<>\n]/.test(value)?value.trim().slice(0,max):'';
    return {text:value.text.trim(),choices,title:clean(value.title,24),hook:clean(value.hook,70)};
  }catch{return null;}
}

