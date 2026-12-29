import {createRng} from '../util/rng.js';

const title=/^(?:([\u4e00-\u9fff])?(父|母|猎户|夫子|族老|家族老|掌柜|长老|管事|师兄|师姐|师弟|师妹|道友|夫人|执事|家主|掌门|宗主|师傅|师父|大叔|大娘)|.家长老|药铺掌柜|中年男子|中年妇人|青年男子|年轻女子|父亲|母亲|爹爹|娘亲|爹|娘|老药翁|店小二|老者|老人|少年|少女|妇人|路人|摊主|药童|守卫|弟子|黑衣人|白衣人|神秘人|陌生人|无名氏|某人|未知|不详)$/;
const clanTitle=/^(欧阳|上官|司马|诸葛|慕容|南宫|皇甫|公孙|令狐|长孙|宇文|夏侯|[\u4e00-\u9fff])氏$/;
const isTitle=name=>title.test(name)||clanTitle.test(name);
export const namingRule='新人物按家风、辈分、地域和生计取名，单名双名交错，避免反复使用远山、怀安等惯用名。已登场人物沿用原名。姓加氏只是称呼，须保留本姓另给完整姓名，交代与主角的具体亲缘。';
const missing=v=>!v || /^(?:未知|不详|不明|境界不详|暂无|无记录|不清楚|未透露|未说明|—)$/.test(v);
const cultivator=/修士|弟子|长老|真人|散修|掌门|宗主|剑修|魔修|天骄|执事|道友|丹师|师兄|师姐|师妹|师弟/;
function randomFor(key){
  let seed=2166136261;
  for(const c of key) seed=Math.imul(seed^c.charCodeAt(0),16777619);
  return createRng(seed>>>0);
}
function parent(s,n){
  const label=n.alias||n.name;
  const role=[n.identity,n.relationship].join(' ');
  for(const [type,terms] of [['母亲',['母亲','娘亲','娘','母']],['父亲',['父亲','爹爹','爹','父']]]){
    if(terms.includes(label)||label===s.name[0]+type[0]||role.includes(s.name+type)||
      n.relationship===type||n.identity===type) return type;
  }
}
export function findPerson(s,name){
  return s.npcs.find(n=>n.name===name)||s.npcs.find(n=>n.alias===name);
}

// 对同一存档和称呼稳定取名，不消耗游戏随机数。
export function namedPerson(s,raw,story='',reserved=[],newBiography=false){
  const name=typeof raw.name==='string'?raw.name.trim():'';
  if(!name) return raw;
  story=String(story||'');
  const existing=findPerson(s,name);
  if(!raw.distinct&&existing?.alias===name) return {...raw,name:existing.name};
  const match=title.exec(name);
  const clan=clanTitle.exec(name);
  const stock=newBiography && /^[\u4e00-\u9fff](远山|怀安)$/.test(name);
  if(!match && !clan && !stock) return raw;
  if(clan){
    const mother=story.includes('母亲'+name)||story.includes('娘亲'+name)||story.includes(s.name+'之母'+name);
    if(mother && (!raw.relationship || /^(友善|陌生|亲人|家人)$/.test(raw.relationship)))
      raw={...raw,relationship:'母亲'};
  }
  const kin=parent(s,raw);
  const known=!stock&&kin&&s.npcs.find(n=>n!==raw&&n.name!==name&&parent(s,n)===kin&&
    !isTitle(n.name)&&(!clan||n.name.startsWith(clan[1])));
  if(known) return {...raw,name:known.name,alias:name};
  const rng=randomFor(s.id+'|'+name+'|'+(raw.faction||''));
  const pick=list=>list[rng.int(0,list.length-1)];
  const surname=clan?.[1] || (stock?name[0]:kin==='母亲'||name==='师父'?pick('沈陆柳温顾宋林裴江秦叶程'):
    match[1] || (kin==='父亲'?s.name[0]:pick('沈陆柳温顾宋林裴江秦叶程')));
  const stated=story.split(name).slice(1).map(t=>t.match(/^[，、（(：:\s]*(?:本名|名叫|名为|真名|叫做|名唤|名讳|闺名|原名)[叫是为：:\s]*([\u4e00-\u9fff]{2,4})(?=[，。；、）)\s]|$)/)?.[1]).find(Boolean);
  const used=new Set([s.name,...s.npcs.map(n=>n.name),...reserved,...(s.ensemble?.strangers||[]).map(n=>n.name)]);
  // “苏氏，闺名晚棠”只给出了名，沿用已知的姓。
  const explicit=clan && stated && stated.length<=2 && !stated.startsWith(surname)?surname+stated:stated;
  let full=explicit && !isTitle(explicit)&&!used.has(explicit)?explicit:'';
  const first='清云听景知明初秋玉长静昭亦灵书承庭如令怀元行映思嘉维成绍季修佩兰若以允敬素';
  const last='衡宁川舟言微容月澜松玉尘青行兰雪霜茵棠芷绮禾筠岚瑾枝竹平柏然恪谦策砚朴淳泉照溪柳';
  while(!full||used.has(full)) full=surname+(stock && rng.int(0,4)===0?'':pick(first))+pick(last);
  return {...raw,name:full,...(stock?{}:{alias:name}),identity:missing(raw.identity)?kin||match?.[2]||(clan?'妇人':raw.identity):raw.identity};
}

export function completePerson(s,n,story=''){
  const rng=randomFor(s.id+'|档案|'+n.name);
  const pick=list=>list[rng.int(0,list.length-1)];
  const kin=parent(s,n);
  if(kin && (missing(n.relationship)||n.relationship==='陌生')) n.relationship=kin;
  const lines=String(story||'').split(/[。！？\n]/).filter(line=>line.includes(n.name)||(n.alias&&line.includes(n.alias)));
  const clauses=lines.flatMap(line=>line.split(/[，；]/)).filter(part=>part.includes(n.name)||(n.alias&&part.includes(n.alias)));
  const context=[n.note,...clauses].filter(Boolean).join('，');
  const role=[kin,n.identity,n.relationship,n.alias].filter(Boolean).join(' ');
  const evidence=role+' '+context;
  const fill=(key,value)=>{
    if(!missing(n[key])) return;
    n[key]=value;
    (n.inferred??={})[key]=true;
  };
  fill('gender',clanTitle.test(n.alias)||/母亲|娘亲|师姐|师妹|女修|女子|夫人|妇人|少女|大娘|姑娘/.test(role)?'女':
    /父亲|师兄|师弟|男修|男子|汉子|大叔|少年/.test(role)?'男':pick(['男','女']));
  const described=[n.note,...clauses.map(t=>t.split(t.includes(n.name)?n.name:n.alias)[1]?.split(/看着|望向|看向|注视|打量|扶起|遇见|听说|望着/)[0])].filter(Boolean).join('，');
  const statedRealm=described.match(/(?:炼气|练气)期?[一二三四五六七八九十0-9]+层|(?:筑基|结丹|金丹|元婴|化神|炼虚|合体|大乘|渡劫)(?:期)?(?:初期|中期|后期|大圆满)|凡人/)?.[0];
  if(missing(n.realm)&&statedRealm) n.realm=statedRealm;
  const skilled=cultivator.test(role)||n.root||n.skills?.length;
  if(missing(n.realm)){
    delete n.realm;
    if(!skilled) fill('realm','凡人');
    else if(!cultivator.test(role)||/师兄|师姐|师弟|师妹/.test(role)) fill('realm','炼气期三层');
  }
  const place=s.map?.nodes?.find(x=>x.id===s.map.currentId)?.name||s.location;
  fill('identity',kin||(/药铺|草药|药材/.test(context)?'药师':n.realm==='凡人'?'乡民':'散修'));
  const age=Number.isFinite(n.age)&&n.age>0;
  if(!age){
    delete n.age;
    const statedAge=Number(described.match(/(?:年方|年约|年仅|今年|年岁|现年)?(\d{1,4})岁/)?.[1]);
    const years=kin?(s.player.age||16)+rng.int(20,32):/长老|宗主|掌门|老者|老人|祖父|祖母/.test(role)?rng.int(56,83):
      /童子|药童|孩童/.test(role)?rng.int(9,14):/少年|少女/.test(role)?rng.int(15,19):rng.int(21,44);
    if(statedAge) n.age=statedAge;
    else {
      const floor=/化神|炼虚|合体|大乘|渡劫/.test(n.realm)?320:/元婴/.test(n.realm)?160:/结丹|金丹/.test(n.realm)?70:/筑基/.test(n.realm)?25:0;
      fill('age',floor>years?floor+rng.int(0,30):years);
    }
  }
  const herb=/药|医师|郎中/.test(evidence),trade=/掌柜|商|账|家业|管事|家主|生意/.test(evidence);
  const style=/猎户|猎人|猎手/.test(role)?['辨认兽迹','随山民入林，学会分辨兽径与风向','摸清山中野兽迁徙的路径','腰侧挂着一卷细绳']:
    /铁匠|锻造|炼器/.test(role)?['辨矿锻造','在炉边学过淬火和锻打','试成一炉火候合宜的精铁','掌心布满厚茧']:
    /夫子|先生|书生/.test(role)?['校勘抄录','曾替乡邻抄录旧书','整理散落的乡土文献','指节上沾着淡墨']:
    herb?['辨识药材','随人学习挑拣、晾晒和贮藏药材','将常见药材的采收时令整理成册','袖口沾着细碎草叶']:
    trade?['理账持家','曾帮忙清点库藏，熟悉物价和账目','让来年的收支能有些盈余','腰间系着一只旧钱袋']:
    n.realm==='凡人'?['料理日用','早年常为邻里搭手，熟悉当地生计','攒些积蓄，过安稳日子','衣袖收得利落']:
    ['吐纳行气','入道后曾独自摸索运气法门','精进所修功法，稳固根基','衣襟束得齐整'];
  fill('personality',context.match(/(?:性格|性情|为人)([\u4e00-\u9fff]{2,8})(?=[，。；、\s]|$)/)?.[1]||
    context.match(/沉稳务实|温和慈爱|宽厚温和|寡言少语|冷静沉着|爽朗健谈/)?.[0]||pick(['性情爽直，做事利落','温和耐心，乐于倾听','谨慎细致，少许空诺','沉静寡言，重信守诺']));
  fill('appearance',context.match(/(?:外貌|相貌|身穿|身着|身披)[^，。；]{2,32}/)?.[0]||
    (n.age>=55?'鬓发斑白':pick(['眉目清朗','双眉浓密','眼尾微挑','面庞清瘦']))+'，'+pick(['一身青衣','穿着素色长衫','身着灰布衣衫'])+'，'+style[3]+'。');
  fill('location',place);
  fill('mood',/慈爱|牵挂/.test(context)?'牵挂':'平静');
  n.life={...n.life};
  const defaults={origin:[n.faction||place,n.identity].filter(Boolean).join(' · '),past:style[1],goal:style[2]};
  for(const k of Object.keys(defaults)) if(missing(n.life[k])) n.life[k]=defaults[k];
  n.tradeSkill ||=style[0];
  return n;
}

// 只更新结构化引用。历史正文、旧日对白仍使用当时的称呼。
export function linkPerson(s,from,to){
  if(!from||from===to) return;
  const ref=(obj,key)=>{if(obj?.[key]===from) obj[key]=to;};
  const names=list=>Array.isArray(list)?list.map(x=>x===from?to:x):list;
  ref(s.biography,'contact');
  for(const n of s.biography?.family||[]) ref(n,'name');
  for(const n of s.biography?.bonds||[]) ref(n,'name');
  for(const q of s.quests||[]){
    ref(q,'npc');ref(q.arc,'npc');ref(q.arc,'enemy');
    for(const o of q.objectives||[]) if(['kill','talk','deliver'].includes(o.type)) ref(o,'target');
  }
  for(const list of [...Object.values(s.memory||{}),s.memoryAdd]) if(Array.isArray(list)){
    for(const e of list) if(e?.witnesses) e.witnesses=names(e.witnesses);
  }
  for(const key of ['pendingEncounter','encounter','npcEpisode']) ref(s[key],'name');
  if(Array.isArray(s.factionBook)) for(const row of s.factionBook) for(const m of row.members||[]) ref(m,'name');
  for(const n of s.npcs||[]) for(const bond of n.destiny?.bonds||[]) ref(bond,'name');
  for(const row of s.ensemble?.chronicle||[]) if(row.names) row.names=names(row.names);
  if(s.ensemble?.event?.people) s.ensemble.event.people=names(s.ensemble.event.people);

  for(const e of s.lifeNews||[]) if(e.people) e.people=names(e.people);
}

export function repairPeople(s){
  for(const n of s.npcs){
    if(n.detailsVersion===1 && !clanTitle.test(n.name)) continue;
    const named=namedPerson(s,n,s.biography?.prose||'');
    if(named.name!==n.name&&!s.npcs.some(x=>x.name===named.name)){
      linkPerson(s,n.name,named.name);
      Object.assign(n,named);
    }
    if(clanTitle.test(n.alias)){
      if(n.inferred?.gender || missing(n.gender)) n.gender='女';
      if(parent(s,n) && (n.inferred?.identity || missing(n.identity))) n.identity=parent(s,n);
    }
    completePerson(s,n);
    if(!n.realm) {n.realm='炼气期一层';(n.inferred??={}).realm=true;}
    n.detailsVersion=1;
  }
}
