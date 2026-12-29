import {present,sceneLocation} from './npc-scene.js';
import {living} from './npc-destiny.js';
import { REALMS, realmTitle, maxStageOf } from './stats.js';
import { currentMapNode } from './map.js';
import { roadRoute, mapZone } from './journey.js';
import { createRng } from '../util/rng.js';

const hashText=text=>{
  let hash=2166136261;
  for(const char of String(text||'')){
    hash^=char.codePointAt(0);
    hash=Math.imul(hash,16777619);
  }
  return hash>>>0;
};

/** 开局人物的姓名池：按存档种子抽取，同一局稳定，换一局换人。 */
const CAST={
  surnames:['苏','顾','陆','柳','江','温','商','裴','宋','白','秦','叶','谢','崔','阮','孟','许','韩','邵','程'],
  male:['承宗','守拙','见山','长庚','立本','知远','定川','秉烛','听澜','允中','元朗','季白','仲文','敬斋','怀瑾','松龄','守业','望津'],
  female:['素娥','云绮','秋娘','婉娘','芷兰','予安','令仪','采薇','月如','清茹','织云','青荷','若蘅','素心','听雪','疏影'],
  master:['清玄','玄素','长衡','守一','太朴','明烛','云笈','青崖','元符','抱拙'],
  sister:['阿宁','阿沅','阿棠','阿禾','阿绒','阿蕖'],
  brother:['阿砚','阿骐','阿满','阿禾','阿戌'],
  elder:['守拙','仲文','敬斋','松龄','望津','秉烛','允中','元朗']
};

/** 出身只是倾向，不是定数：同一出身也可能落在别的门第。 */
const FAMILY_WEIGHTS={
  clan:{clan:6,herbs:2,refuge:2},
  sect:{clan:6,herbs:2,refuge:2},
  scholar:{clan:5,herbs:2,refuge:3},
  rogue:{clan:3,herbs:4,refuge:3},
  hunter:{clan:2,herbs:3,refuge:5},
  herbalist:{clan:2,herbs:6,refuge:2},
  merchant:{clan:4,herbs:3,refuge:3},
  outcast:{clan:1,herbs:2,refuge:7},
  mortal:{clan:3,herbs:4,refuge:3}
};

const vows={
  guard:['重诺','以守护故人为先，心魔最多降低 2，声望 +2',-2,2],
  study:['慎思','凡事先辨真伪，神识 +2',0,0],
  vengeance:['决绝','不肯忍下旧怨，物攻 +3，心魔 +3',3,0]
};
/** 立志的中文说明，供叙事与界面复用。 */
export const vowDetail=vow=>vows[vow]?.[1]||'';
const memories={
  rescue:['渡口救人','你下水救起同乡，两人将一对竹哨分持，约好以哨声求援。','竹哨回音','找回当年的竹哨，查清是谁向渡口发出了求救声。','截船水匪'],
  rival:['同窗反目','同窗将失窃的账册藏进你的书箱。你含冤离开，始终记得那枚墨印。','墨印沉冤','寻访账册的最后一位经手人，夺回当年的原页。','销账客'],
  seal:['残印之谜','师父交给你一张缺角的族谱，嘱咐你在认亲前先验明印记。','无名谱页','按族谱上的水纹寻找旧宅，向守谱人询问缺页的去向。','守谱傀儡']
};
const years=[0,18,64,175,420,930,2100,5400,17000];
const milestones=['引气入体','辟谷筑基','凝结金丹','碎丹成婴','神游天地','炼虚入道','法身合一','修至大乘','踏入渡劫'];

export function buildBiography(state,path,draft){
  const p=state.player,bg=p.backgroundId;
  const span=(years[p.realm]||0)+Math.round((years[p.realm+1]||32000)*.25*p.stage/Math.max(1,maxStageOf(p.realm)));
  const elapsed=p.mortal?0:span;
  p.age=16+elapsed;
  const here=currentMapNode(state.map);
  if(draft!==undefined){
    const clan=draft?.clan||here.name+'故里';
    const pathBonds=(path?.bonds||[]).map(n=>({...n,realm:typeof n.realm==='number'?
      n.realm===0&&n.stage==null?'凡人':realmTitle({realm:n.realm,stage:n.stage||0}):n.realm}));
    const bonds=[...pathBonds,...(draft?.bonds||[]).map(n=>({...n,location:n.kin?n.location:here.name}))];
    return {...draft,source:'ai',zone:mapZone(state.map),home:here.name,site:here.name,
      clan,bonds,departed:[],timeline:draft?.timeline||[],elapsed,past:'ai',vow:'free'};
  }
  const tags=(path?.choices||[]).flatMap(c=>c.tags||[]);
  const has=(...k)=>k.some(t=>tags.includes(t));
  const rng=createRng(hashText(`${p.rngSeed||Date.now()}|${state.name}|cast`));
  const pick=list=>list[rng.int(0,list.length-1)];
  /** 加权抽取：数值只表示相对可能，不必凑成 100。 */
  const weigh=table=>{
    const entries=Object.entries(table).filter(([,weight])=>weight>0);
    const total=entries.reduce((sum,[,weight])=>sum+weight,0);
    let rest=rng.next()*total;
    for(const [key,weight] of entries){
      rest-=weight;
      if(rest<0) return key;
    }
    return entries[entries.length-1][0];
  };
  // 家门由出身和五轮经历共同影响，不再一一对应
  const familyWeights={...(FAMILY_WEIGHTS[bg]||FAMILY_WEIGHTS.rogue)};
  if(has('clan','birth')) familyWeights.clan+=4;
  if(has('herb','kind')) familyWeights.herbs+=3;
  if(has('refuge','exile','alone')) familyWeights.refuge+=3;
  const family=weigh(familyWeights);
  const pastWeights={rescue:3,rival:3,seal:2};
  if(has('ruthless','demon')) pastWeights.rival+=4;
  if(has('kind','herb')) pastWeights.rescue+=3;
  if(has('scholar','clan','lucky')) pastWeights.seal+=3;
  if(bg==='outcast') pastWeights.seal+=3;
  if(bg==='hunter'||bg==='mortal') pastWeights.rescue+=1;
  const past=weigh(pastWeights);
  const vowWeights={guard:3,study:3,vengeance:2};
  if(past==='rescue') vowWeights.guard+=3;
  if(past==='rival') vowWeights.vengeance+=2;
  if(past==='seal') vowWeights.study+=2;
  if(has('ruthless','demon')) vowWeights.vengeance+=4;
  if(has('scholar','root')) vowWeights.study+=3;
  if(has('kind')) vowWeights.guard+=3;
  const vow=weigh(vowWeights);
  const near=state.map.nodes.filter(n=>n.id!==here.id && n.status!=='ruined' && roadRoute(state.map,n,{travel:1}));
  const home=near.find(n=>n.type==='town')||near[0]||here;
  const school=near.find(n=>n.type==='sect')||here;
  const surname=Array.from(state.name)[0]||'沈';
  const adopted=family==='refuge'||bg==='outcast';
  const clan=family==='clan'?surname+'氏旁支':family==='refuge'?'清溪义庄':'百草庐';
  const craft=family==='clan'?'守谱':family==='refuge'?'护送流民':'采药';
  // 家里人未必齐全：有双亲、有单亲、有祖辈带大，也有被收留的
  const household=adopted?'adopted':weigh({both:5,fatherless:1.2,motherless:1,elders:1.4});
  const houseWord={clan:'这一房',herbs:'这间药庐',refuge:'这个家'}[family];
  const householdText={
    both:'在'+clan+'长大，随家人'+craft+'。',
    fatherless:'父亲在你记事之前病故，母亲一个人撑着'+houseWord+'。',
    motherless:'母亲走得早，父亲既当爹又当娘，把你拉扯大。',
    elders:'父母常年在外奔走谋生，你由祖父祖母带大。',
    adopted:'你被'+clan+'收留，跟着养父母'+craft+'。'
  }[household];
  const [temper,effect,demon,rep]=vows[vow];
  const [title,event,quest,story,enemy]=memories[past];
  const timeline=[{age:7,text:householdText},{age:11,text:event},{age:16,text:'立下「'+vows[vow][1]+'」之志。'}];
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
      const age=16+years[i];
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
  const remember=raw=>{
    const n={...raw};
    const age=Number(n.age||16)+elapsed;
    const realm=typeof n.realm==='number'?n.realm:0;
    const mortal=realm===0 && n.stage==null;
    if(age>=(mortal?80:REALMS[realm].lifespan)){
      departed.push(n.name+'（'+n.relationship+'）');
      return null;
    }
    n.age=age;
    n.realm=typeof n.realm==='string'?n.realm:mortal?'凡人':realmTitle({realm,stage:n.stage||0});
    if(raw.faction!==undefined) n.faction=raw.faction;
    if(n.name===state.name) n.name+='前辈';
    const existing=bonds.find(x=>x.name===n.name);
    if(existing) return existing;
    bonds.push(n);
    return n;
  };
  const used=new Set([state.name]);
  const uniqueName=make=>{
    for(let i=0;i<32;i++){
      const name=make();
      if(!used.has(name)){used.add(name);return name;}
    }
    const name=make()+rng.int(2,9);
    used.add(name);
    return name;
  };
  const guardianWork={
    father:{
      clan:['旁支管事','账房执笔','族中教习','库房掌钥','祠堂执事'],
      herbs:['药庐坐堂','药材采买','炮制师傅','坐馆郎中'],
      refuge:['义庄守夜','护送流民','渡口艄公','车行把式']
    },
    mother:{
      clan:['账房女史','绣坊主事','灶上掌勺','族学女师'],
      herbs:['药庐抓药','药圃照看','熬药女工'],
      refuge:['义庄缝补','替人浆洗','赶集摆摊']
    },
    grandfather:{
      clan:['族中长者','祠堂守谱人','旧宅看门人','乡里保正'],
      herbs:['药圃老手','炮制老师傅','看铺老人'],
      refuge:['义庄老执事','渡口老船工','替人看风水']
    },
    grandmother:{
      clan:['族中长者','灶上老人','纺线为生'],
      herbs:['晒药老人','药圃帮手','替人熬药'],
      refuge:['义庄缝补','替人浆洗','照看别家孩童']
    }
  };
  const siblingRoles={
    妹妹:{gender:'女',identity:'家中幼女',age:[10,15]},
    弟弟:{gender:'男',identity:'家中幼子',age:[8,14]},
    姐姐:{gender:'女',identity:'待字长姐',age:[18,23]},
    哥哥:{gender:'男',identity:'随父习业',age:[19,25]}
  };
  const add=unit=>{
    const rank=unit.rank??-1;
    return remember({name:unit.name,gender:unit.gender,age:unit.age,identity:unit.identity,location:unit.location,
      relationship:unit.relationship,affinity:unit.affinity,realm:rank<0?0:rank,
      stage:rank<0?undefined:(unit.stage??rng.int(0,maxStageOf(rank))),
      faction:unit.household?clan:'',
      note:unit.household?'与你在'+clan+'共同生活过。':event,
      life:{origin:clan,past:unit.past||(unit.household?'曾在'+home.name+craft:title),
        goal:unit.goal||(unit.household?'守住一家人的生计':story)}});
  };
  const personName=role=>{
    if(role==='mother'||role==='grandmother') return uniqueName(()=>pick(CAST.surnames.filter(s=>s!==surname))+pick(CAST.female));
    return uniqueName(()=>surname+pick(role==='grandfather'?CAST.elder:CAST.male));
  };
  const guardianSpec={
    father:{gender:'男',relation:adopted?'养父':'父亲',age:[38,52],affinity:[58,72],
      goals:['守住一家人的生计','让这一房不被看轻','攒够灵石供你入山门']},
    mother:{gender:'女',relation:adopted?'养母':'母亲',age:[35,47],affinity:[64,78],
      goals:['把一家人的日子过稳','替儿女寻一门好亲事','守好家里的账目']},
    grandfather:{gender:'男',relation:'祖父',age:[58,72],affinity:[50,64],
      goals:['盼着族里后辈有人出头','守着祖上传下的旧物','把祠堂的谱续完']},
    grandmother:{gender:'女',relation:'祖母',age:[56,68],affinity:[54,68],
      goals:['照看孙辈长大','把家里的针线活计做完','替全家求个平安']}
  };
  // 家中长辈是否有修为，跟着门第一起推演
  const guardianRank=role=>{
    const senior=role==='father'||role==='grandfather';
    if(family==='clan') return rng.next()<(senior?.85:.35)?(senior&&rng.next()<.2?2:1):-1;
    if(family==='herbs') return rng.next()<.3?0:-1;
    return rng.next()<.12?0:-1;
  };
  const householdRoles=(({
    both:['father','mother'],
    fatherless:['mother'],
    motherless:['father'],
    elders:['grandfather','grandmother'],
    adopted:['father','mother']
  })[household]);
  for(const role of householdRoles){
    const spec=guardianSpec[role],rank=guardianRank(role);
    add({name:personName(role),relationship:spec.relation,gender:spec.gender,age:rng.int(...spec.age),
      identity:pick(guardianWork[role][family]),location:home.name,affinity:rng.int(...spec.affinity),rank,
      stage:rank<0?undefined:rng.int(0,rank>0?1:2),goal:pick(spec.goals),household:true});
  }
  const siblingKinds=[];
  const siblingPool=Object.keys(siblingRoles);
  for(let i=0;i<weigh({0:2,1:6,2:2});i+=1){
    const left=siblingPool.filter(role=>!siblingKinds.includes(role));
    if(left.length) siblingKinds.push(pick(left));
  }
  for(const role of siblingKinds){
    const spec=siblingRoles[role];
    add({name:uniqueName(()=>surname+pick(spec.gender==='女'?CAST.sister:CAST.brother)),
      relationship:adopted?'义'+(role==='哥哥'?'兄':role[0]):role,gender:spec.gender,age:rng.int(...spec.age),identity:spec.identity,
      location:home.name,affinity:rng.int(44,58),household:true,
      goal:pick(spec.gender==='女'?['想跟着你出门见见世面','盼着家里有人出息','守在家里照看爹娘','想学一门手艺傍身']:['想跟着你出门见见世面','盼着家里有人出息','守在家里照看爹娘','想随父学一门营生'])});
  }
  const friendGender=pick(['男','女']);
  const friendName=uniqueName(()=>pick(CAST.surnames)+pick(friendGender==='女'?CAST.female:CAST.male));
  const friendIdentity=friendGender==='女'?pick(['同窗','邻家女子','药庐学徒','同乡']):pick(['同窗','邻家少年','药庐学徒','同乡']);
  const friendRelation=past==='rival'?'仇敌':friendGender==='女'?pick(['青梅之好','手帕之交','总角之交']):pick(['竹马之交','总角之交']);
  const masterGender=pick(['男','男','女']);
  const masterName=uniqueName(()=>pick(CAST.surnames)+pick(CAST.master));
  const friend=add({name:friendName,relationship:friendRelation,gender:friendGender,age:16,identity:friendIdentity,
    location:home.name,affinity:past==='rival'?-rng.int(55,75):rng.int(38,56),rank:Math.max(0,p.realm-1),stage:rng.int(0,2),
    goal:pick(['与你结伴同入山门','想弄清当年那桩事的底细','寻一条自己的修行路'])});
  const master=add({name:masterName,relationship:'师父',gender:masterGender,age:rng.int(45,68),
    identity:pick(['授业师父','引路恩师','传功客卿']),location:school.name,affinity:rng.int(38,56),
    rank:Math.min(REALMS.length-1,p.realm+1),past:'曾在'+school.name+'授业'});
  for(const n of path?.bonds||[]) remember(n);
  if(departed.length && !bonds.some(n=>n.faction===clan)){
    bonds.push({name:uniqueName(()=>surname+pick(CAST.male)),age:29,gender:'男',realm:'炼气期三层',identity:'旧宅守卷人',relationship:'故人之后',affinity:22,
      faction:clan,location:home.name,note:'从长辈留下的旧卷中得知你的名字。'});
  }
  const keyPerson=(past==='seal'?master:friend)||bonds.find(n=>n.relationship==='故人之后')||bonds[0];
  return {zone:mapZone(state.map),family,clan,past,vow,temper,effect,elapsed,timeline,bonds,departed,quest,story,enemy,
    contact:keyPerson?.name,home:home.name,site:here.name};
}

// 关系与共同经历属于身世，修为、去向和生死以当前人物为准。
export function familyToday(s){
  const b=s.biography;
  if(b?.source!=='ai'||!Array.isArray(b.family)) return [];
  return b.family.map(r=>{
    if(!r.name || r.status==='已故' || r.status==='身世不明') return r;
    const n=s.npcs.find(person=>person.name===r.name && person.kin);
    if(!n) return r;
    const status=!living(n)?'已故':present(s,n)?'同地':'异地';
    return {...r,status,location:sceneLocation(s,n),age:n.age,realm:n.realm,faction:n.faction,
      episode:living(n)?n.destiny?.episode:undefined};
  });
}

export function biographyText(s){
  const b=s.biography;
  if(!b) return '';
  const names=b.bonds.map(person=>{
    const n=s.npcs.find(n=>n.name===person.name)||person;
    return n.name+'（'+n.relationship+(living(n)?'':'，已故')+'）';
  }).join('、');
  const result=s.chronicles?.oldDebt;
  if(b.source==='ai') return [b.prose && '身世：'+b.prose,
    b.prose && b.clan && '家门：'+b.clan+(b.household?'（'+b.household+'）':''),b.prose && b.site && '开局地点：'+b.site,
    b.family?.length && '开局亲族（下列近况优先于身世旧事，亲缘固定，异地经历须经传讯才为玩家所知，已故者不可复生）：'+familyToday(s).map(r=>
      [r.relationship,r.name,r.status,r.location,r.realm,r.rootLabel,r.faction,
        r.secluded?'隐修，外人不知其实力':'',r.note,r.episode && r.episode.date+'近况：'+r.episode.text].filter(Boolean).join('·')).join('；'),
    b.temper && '性情：'+b.temper,names && '旧日关系：'+names,
    b.timeline?.length>0 && '年谱：'+b.timeline.map(e=>e.age+'岁'+e.text).join('；'),
    b.wish && '心愿：'+b.wish,result?'旧事已决：'+result.ending:b.quest && '未了旧事：'+b.story].filter(Boolean).join('\n');
  return (result?'旧事已决：'+result.ending+'。':'未了旧事：'+b.quest+'。')+'家门：'+b.clan+'。性情：'+b.temper+'，'+vowDetail(b.vow)+'。旧日关系：'+names+'。'+
    (b.departed.length?'已故，不得作为在世人物出场：'+b.departed.join('、')+'。':'')+
    '年谱：'+b.timeline.map(e=>e.age+'岁'+e.text).join('；')+'。';
}

