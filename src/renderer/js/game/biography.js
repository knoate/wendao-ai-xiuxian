import {living} from './npc-destiny.js';
import { REALMS, realmTitle, maxStageOf } from './stats.js';
import { currentMapNode } from './map.js';
import { roadRoute, mapZone } from './journey.js';

export const lifeSettings={
  family:['家门来历',{auto:'依出身推演',herbs:'杏林药户',clan:'旁支小族',refuge:'流亡寄养'}],
  past:['少年旧事',{auto:'依五轮经历推演',rescue:'渡口救人',rival:'同窗反目',seal:'残印之谜'}],
  vow:['十六岁立志',{auto:'依性情立志',guard:'守信护人',study:'求道问真',vengeance:'有怨必偿'}],
  years:['修行年限',{normal:'随境界推演',swift:'少年早成',long:'积年苦修'}]
};

const vows={
  guard:['重诺','以守护故人为先，心魔最多降低 2，声望 +2',-2,2],
  study:['慎思','凡事先辨真伪，神识 +2',0,0],
  vengeance:['决绝','不肯忍下旧怨，物攻 +3，心魔 +3',3,0]
};
const memories={
  rescue:['渡口救人','你下水救起同乡，两人将一对竹哨分持，约好以哨声求援。','竹哨回音','找回当年的竹哨，查清是谁向渡口发出了求救声。','截船水匪'],
  rival:['同窗反目','同窗将失窃的账册藏进你的书箱。你含冤离开，始终记得那枚墨印。','墨印沉冤','寻访账册的最后一位经手人，夺回当年的原页。','销账客'],
  seal:['残印之谜','师父交给你一张缺角的族谱，嘱咐你在认亲前先验明印记。','无名谱页','按族谱上的水纹寻找旧宅，向守谱人询问缺页的去向。','守谱傀儡']
};
const years=[0,18,64,175,420,930,2100,5400,17000];
const milestones=['引气入体','辟谷筑基','凝结金丹','碎丹成婴','神游天地','炼虚入道','法身合一','修至大乘','踏入渡劫'];

export function buildBiography(state,path,settings={}){
  const p=state.player,bg=p.backgroundId;
  const tags=(path?.choices||[]).flatMap(c=>c.tags||[]);
  const has=(...k)=>k.some(t=>tags.includes(t));
  const select=(key,fallback)=>Object.hasOwn(lifeSettings[key][1],settings[key]) && settings[key]!=='auto'?settings[key]:fallback;
  const family=select('family',bg==='clan'||bg==='sect'?'clan':bg==='outcast'||bg==='hunter'?'refuge':'herbs');
  const past=select('past',has('ruthless','demon')?'rival':has('kind','herb')?'rescue':bg==='outcast'||has('clan','lucky')?'seal':'rescue');
  const vow=select('vow',has('ruthless','demon')?'vengeance':has('scholar','root')?'study':past==='rescue'?'guard':'study');
  const pace=select('years','normal');
  const scale={normal:1,swift:.55,long:1.65}[pace];
  const span=(years[p.realm]||0)+Math.round((years[p.realm+1]||32000)*.25*p.stage/Math.max(1,maxStageOf(p.realm)));
  const elapsed=p.mortal?0:Math.round(span*scale);
  p.age=16+elapsed;
  const here=currentMapNode(state.map);
  const near=state.map.nodes.filter(n=>n.id!==here.id && n.status!=='ruined' && roadRoute(state.map,n,{travel:1}));
  const home=near.find(n=>n.type==='town')||near[0]||here;
  const school=near.find(n=>n.type==='sect')||here;
  const surname=Array.from(state.name)[0]||'沈';
  const adopted=family==='refuge'||bg==='outcast';
  const clan=family==='clan'?surname+'氏旁支':family==='refuge'?'清溪义庄':'百草庐';
  const craft=family==='clan'?'守谱':family==='refuge'?'护送流民':'采药';
  const [temper,effect,demon,rep]=vows[vow];
  const [title,event,quest,story,enemy]=memories[past];
  const timeline=[{age:7,text:'在'+clan+'长大，随家人'+craft+'。'},{age:11,text:event},{age:16,text:'立下「'+lifeSettings.vow[1][vow]+'」之志。'}];
  for(const choice of path?.choices||[]) timeline.push({age:choice.age,text:choice.title});
  if(elapsed>=2){
    const journey={
      guard:'初次远行，护送一队乡邻穿过匪患未平的山口。',
      study:'游学途中借宿道观，校勘师父传下的残篇。',
      vengeance:'循着旧日的线索追出三百里，却在驿站断了消息。'
    };
    timeline.push({age:18,text:journey[vow]});
  }
  if(p.realm>0){
    for(let i=1;i<=p.realm;i++){
      const age=16+Math.round(scale*years[i]);
      timeline.push({age,text:milestones[i]+'，'+['出关后重访旧宅。','独行各地，搜寻故人消息。','在山中闭关，重修旧日功法。'][(i+['guard','study','vengeance'].indexOf(vow))%3]});
    }
  }
  if(elapsed) timeline.push({age:p.age,text:'以'+realmTitle(p)+'修为来到'+here.name+'。'});
  timeline.sort((a,b)=>a.age-b.age);
  p.heartDemon=Math.max(0,Math.min(100,p.heartDemon+demon));
  p.reputation+=rep;
  if(vow==='study') p.combat.sense+=2;
  if(vow==='vengeance') p.combat.atk+=3;
  const bonds=[],departed=[];
  const remember=(raw,index=-1)=>{
    const n={...raw};
    const age=Number(n.age||16)+elapsed;
    const realm=typeof n.realm==='number'?n.realm:0;
    const mortal=realm===0 && n.stage==null;
    if(age>=(mortal?80:REALMS[realm].lifespan)){
      departed.push(n.name+'（'+n.relationship+'）');
      return;
    }
    n.age=age;
    n.realm=typeof n.realm==='string'?n.realm:mortal?'凡人':realmTitle({realm,stage:n.stage||0});
    if(index>=0) n.faction=index<3?clan:'';
    if(n.name===state.name) n.name+='前辈';
    if(!bonds.some(x=>x.name===n.name)) bonds.push(n);
  };
  const add=(i,name,relationship,gender,age,identity,location,affinity,rank=-1)=>{
    const realm=rank<0?0:rank;
    remember({name,gender,age,identity,location,relationship,affinity,realm,stage:rank<0?undefined:0,
      note:i<3?'与你在'+clan+'共同生活过。':event,
      life:{origin:clan,past:i<3?'曾在'+home.name+craft: title,goal:i<3?'守住一家人的生计':story}},i);
  };
  add(0,surname+'远山',adopted?'养父':'父亲','男',43,clan+'管事',home.name,65,family==='clan'?1:-1);
  add(1,'陆芸娘',adopted?'养母':'母亲','女',40,clan+'账房',home.name,70);
  add(2,surname+'阿宁',adopted?'义妹':'妹妹','女',13,'家中幼女',home.name,52);
  add(3,'许知夏',past==='rival'?'仇敌':'竹马之交','女',16,'同窗',home.name,past==='rival'?-65:46,Math.max(0,p.realm-1));
  add(4,'顾长衡','师父','男',53,'授业师父',school.name,48,Math.min(REALMS.length-1,p.realm+1));
  for(const n of path?.bonds||[]) remember(n);
  if(departed.length && !bonds.some(n=>n.faction===clan)){
    bonds.push({name:state.name===surname+'怀安'?surname+'怀仁':surname+'怀安',age:29,gender:'男',realm:'炼气期三层',identity:'旧宅守卷人',relationship:'故人之后',affinity:22,
      faction:clan,location:home.name,note:'从长辈留下的旧卷中得知你的名字。'});
  }
  const keyPerson=bonds.find(n=>n.name.startsWith(past==='seal'?'顾长衡':'许知夏'))||bonds.find(n=>n.relationship==='故人之后')||bonds[0];
  return {zone:mapZone(state.map),family,clan,past,vow,temper,effect,pace,elapsed,timeline,bonds,departed,quest,story,enemy,
    contact:keyPerson?.name,home:home.name,site:here.name};
}

export function biographyText(s){
  const b=s.biography;
  if(!b) return '';
  const names=b.bonds.map(person=>{
    const n=s.npcs.find(n=>n.name===person.name)||person;
    return n.name+'（'+n.relationship+(living(n)?'':'，已故')+'）';
  }).join('、');
  const result=s.chronicles?.oldDebt;
  return (result?'旧事已决：'+result.ending+'。':'未了旧事：'+b.quest+'。')+'家门：'+b.clan+'。性情：'+b.temper+'，'+lifeSettings.vow[1][b.vow]+'。旧日关系：'+names+'。'+
    (b.departed.length?'已故，不得作为在世人物出场：'+b.departed.join('、')+'。':'')+
    '年谱：'+b.timeline.map(e=>e.age+'岁'+e.text).join('；')+'。';
}

