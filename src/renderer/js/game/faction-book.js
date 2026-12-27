import {REALMS} from './stats.js';
import {formatDate} from './time.js';

export const ranks=REALMS.map(r=>r.name);
const clean=(x,max=24)=>typeof x==='string'?x.trim().replace(/[<>\r\n]/g,'').slice(0,max):'';
const nameOf=x=>{
  const name=clean(x);
  return /^(?:无|未知|不详|不明|无门无派|散修|无所属|暂无|本宗|该宗|宗门|门派|本门|家族|商会|势力|无势力|无门派|无宗门|__proto__|constructor|prototype)$/.test(name)?'':name;
};
export const rankOf=text=>ranks.find(r=>String(text||'').replace('金丹','结丹').replace('练气','炼气').includes(r));
const typeOf=name=>/氏|家族|世家|家$/.test(name)?'clan':/商会|商行|商盟|钱庄/.test(name)?'guild':/王朝|皇朝|官府/.test(name)?'court':/魔教|魔道/.test(name)?'demon':/宗|门|谷|派|阁|山|殿|宫|寺|院|堡|教/.test(name)?'sect':'other';
const total=(row,k)=>row.counts[k]||0;
const named=(row,k)=>row.members.filter(x=>x.rank===k).length;
const living=n=>!n.dead && !['dead','陨落','死亡','坐化'].includes(n.status);
const key=n=>n.player?'@player':n.name;
const find=(s,name)=>s.factionBook?.find(r=>r.name===name);
const date=s=>s.time?formatDate(s.time):'';
function note(s,row,text){
  row.events.unshift({date:date(s),text});
  row.events.length=Math.min(18,row.events.length);
}
function mapData(s){
  const sites=new Map();
  for(const m of [s.map,...Object.values(s.regions||{})]){
    for(const n of m?.nodes||[]){
      if(n.discovered===false || sites.has(n.name)) continue;
      sites.set(n.name,{node:n,map:m});
    }
  }
  return sites;
}
function evidence(s,sites,row){
  const site=sites.get(row.name)||sites.get(row.seat);
  const node=site?.node;
  const map=site?.map||s.map;
  const power=s.tempest?.ranks?.find(r=>r.name===row.name)?.power;
  const influence=map?.sectPower?.[row.name];
  return {seat:node?.name||'',zone:site?.map?.zone||'',status:node?.status||'normal',danger:node?.danger||0,
    desc:clean(node?.desc,130),places:(node?.places||[]).filter(p=>p.discovered!==false).slice(0,6).map(p=>p.name),
    power,influence:Number.isFinite(influence)?influence:0,order:site?.map?.order||0};
}
export const factionEvidence=(s,row)=>evidence(s,mapData(s),row);

const numeral='[零〇一二两三四五六七八九十百千0-9]+';
const names=ranks.join('|')+'|金丹|练气';
const quantities=new RegExp('('+numeral+')(?:名|位|个|尊)(?:坐镇的|驻守的)?('+names+')|('+names+')(?:期)?(?:修士|强者|老祖|长老|真人|真君|大能)?(?:共计|仅有|共有|仅剩|只有|有|共|计|为|[:：])?('+numeral+')(?:名|位|人|尊)','g');
function number(x){
  if(/^\d+$/.test(x)) return Number(x);
  let n=0,d=0;
  for(const c of x){
    const unit={十:10,百:100,千:1000}[c];
    if(unit){n+=(d||1)*unit;d=0;}
    else d='零一二三四五六七八九'.indexOf(c.replace('两','二').replace('〇','零'));
  }
  return n+d;
}
function figures(text){
  const counts={};
  for(const m of text.matchAll(quantities)){
    const k=rankOf(m[2]||m[3]),v=number(m[1]||m[4]);
    if(k && v<=99999) counts[k]=v;
  }
  return counts;
}
function estimate(row,info){
  // 地图只为首次推演定基线，后续封山、易主不重掷名册。
  const level=Math.max(0,Math.min(5,(row.type==='sect'?1:0)+Math.floor(info.danger/2)+
    Number(info.influence>0||info.power>=65)-Number(info.status==='ruined'||info.influence<0)));
  const counts={};
  for(let i=0;i<=level;i++) counts[ranks[i]]=Math.min(10000,Math.pow(5,level-i)*(i===0?4:1));
  return counts;
}
function members(s){
  const byName=new Map();
  const add=(f,n)=>{
    const name=nameOf(f);
    if(!name||!n.name) return;
    if(!byName.has(name)) byName.set(name,[]);
    byName.get(name).push(n);
  };
  const seen=new Set();
  for(const n of [...(s.npcs||[]),...(s.ensemble?.strangers||[])]){
    if(seen.has(n.name)) continue;
    seen.add(n.name);
    if(living(n)) add(n.faction,{name:n.name,rank:rankOf(n.realm)||'',role:clean(n.identity),hidden:!!n.way&&!s.npcs.includes(n)});
  }
  if(s.player?.sect?.name&&!s.flags?.dead&&!s.flags?.ascended){
    add(s.player.sect.name,{name:s.name,rank:s.player.mortal?'':ranks[s.player.realm],role:s.player.sect.rank,player:true});
  }
  return byName;
}
function align(s,row,list){
  const prev=new Map(row.members.map(m=>[key(m),m]));
  const next=new Map(list.map(m=>[key(m),m]));
  for(const [id,m] of prev){
    const now=next.get(id);
    if(m.rank===now?.rank) continue;
    if(m.rank){
      row.counts[m.rank]=Math.max(0,total(row,m.rank)-1);
      if(!row.fixed.includes(m.rank)) row.fixed.push(m.rank);
    }
    if(!now) note(s,row,m.name+'不再列入门下'+(m.rank?'，'+m.rank+'减一人':'')+'。');
    else if(m.rank && now.rank){
      row.counts[now.rank]=total(row,now.rank)+1;
      if(!row.fixed.includes(now.rank)) row.fixed.push(now.rank);
      note(s,row,m.name+'由'+m.rank+'转入'+now.rank+'。');
    }
  }
  row.members=list;
  for(const rank of ranks){
    const count=named(row,rank);
    if(count>total(row,rank)) row.counts[rank]=count;
  }
}
export function syncFactions(s,extra=[]){
  if(!Array.isArray(s.factionBook)) s.factionBook=[];
  const sites=mapData(s),people=members(s);
  const index=new Map(s.factionBook.map(r=>[r.name,r]));
  function include(raw,type){
    const name=nameOf(raw);
    if(!name) return;
    if(index.has(name)){
      if(type && type!=='other' && index.get(name).type==='other') index.get(name).type=type;
      return;
    }
    const row={name,type:type||typeOf(name),source:'local',seat:'',branches:[],events:[],members:[],counts:{},fixed:[]};
    const info=evidence(s,sites,row);
    row.counts=estimate(row,info);
    if(info.seat){
      row.seat=info.seat;
      if(!/敌袭|来犯|传闻|据说/.test(info.desc)) setFacts(row,figures(info.desc));
    }
    index.set(name,row);
    s.factionBook.push(row);
  }
  for(const f of s.factions||[]) include(f.name,f.type);
  for(const f of extra) include(f.name,f.type);
  for(const {node} of sites.values()) if(node.type==='sect') include(node.name,'sect');
  for(const name of s.tempest?.current?.sides||[]) include(name,'sect');
  for(const name of people.keys()) include(name);
  for(const q of s.quests||[]) if(q.faction) include(q.faction);
  for(const row of s.factionBook){
    const list=people.get(row.name)||[];
    if(row.reported?.length){
      row.reported=row.reported.filter(m=>{
        const npc=s.npcs?.find(n=>n.name===m.name);
        if(npc && living(npc) && !npc.faction && (!npc.realm||rankOf(npc.realm)===m.rank)){
          npc.faction=row.name;
          npc.realm||=m.rank;
          list.push({name:npc.name,rank:m.rank,role:clean(npc.identity)});
        }
        return !npc && !list.some(n=>n.name===m.name);
      });
      list.push(...row.reported);
    }
    align(s,row,list);
    const site=sites.get(row.name);
    const base=site||sites.get(row.seat);
    if(base){
      const status=base.node.status||'normal';
      if(row.status && row.status!==status) note(s,row,'驻地变动 · '+statusTitle(status));
      if(site && !row.seat){
        row.seat=row.name;
        if(row.source==='local' && !row.events.length && !row.fixed.length){
          const info=evidence(s,sites,row);
          row.counts=estimate(row,info);
          align(s,row,row.members);
          setFacts(row,figures(info.desc));
        }
      }
      row.status=status;
    }
  }
  return s.factionBook;
}
export const statusTitle=x=>({normal:'安宁',ruined:'残破',occupied:'被占据',secret:'隐秘',unstable:'动荡'})[x]||x;
function setFacts(row,counts){
  for(const [rank,count] of Object.entries(counts)){
    if(row.fixed.includes(rank)||count<named(row,rank)) continue;
    row.counts[rank]=count;
    row.fixed.push(rank);
  }
}


export const profileRule='正文首次涉及具名组织，或提到尚待推演的组织时，给 factionProfiles:[{"name":"势力全名","type":"sect|clan|guild|court|demon|other","seat":"已探明地图地名","branches":["掌门统领内外门","执法堂巡山"],"counts":{"炼气":80,"筑基":10,"结丹":3,"元婴":1}}]。仅按本地地势、辖地、危险度、兴衰与正文推演，示例数字不可照抄。counts 为全势力各境界现存总人数，含已知成员，未列视为零。禁止为已有定数的势力增员或重算。npcs 须写 faction 全名、identity、realm。来客不占本宗名额。';
export function parseProfiles(values){
  if(!Array.isArray(values)) return [];
  const rows=[];
  for(const v of values.slice(0,3)){
    const name=nameOf(v?.name);
    if(!name||!v.counts||typeof v.counts!=='object'||Array.isArray(v.counts)) continue;
    const counts={};
    for(const [k,n] of Object.entries(v.counts)){
      if(![...ranks,'金丹','练气'].includes(k)||!Number.isInteger(n)||n<0||n>99999) continue;
      counts[rankOf(k)]=n;
    }
    if(!Object.keys(counts).length) continue;
    const type=['sect','clan','guild','court','demon','other'].includes(v.type)?v.type:typeOf(name);
    rows.push({name,type,counts,seat:clean(v.seat,40),branches:Array.isArray(v.branches)?
      v.branches.slice(0,6).map(t=>clean(t,48)).filter(Boolean):[]});
  }
  return rows;
}

// 只取有明确边界的专名。复杂别称交给角色演化归并，不把每次出现的“山门”当新宗派。
const org=/^([\u4e00-\u9fff]{2,4}?(?:商会|商盟|商行|世家|家族|王朝|帮会|宗|派|帮|盟|教|宫|阁|门|寺|殿|堡|寨))(?=[的中内外有派仅只乃为在共坐执驻传掌门山宗弟长护老修上下强使已来向被遭与又将新欲正一炼筑结金元化覆灭，。、：；！？「」“”\s]|$)/u;
const boundary=/[“「，。、：；！？\s]|(?:拜入|加入|出自|来自|名为|前往|抵达|来到|听闻|听说|隶属于?|投奔|提到|说起|身为|得知|到达|见到|受命于|走进|进入|离开|据说|传闻|由|与|和|在|是|向|从)了?/gu;
function mentioned(s,story){
  const result=new Set();
  for(const word of story.split(boundary)){
    const n=nameOf(word.match(org)?.[1]);
    if(!n||/^(?:[他她你我这那几各]|一个|一座|一名|所有|整个|附近|当地|方才|打开|推开|关闭|走出)/.test(n)) continue;
    if(/(?:大门|房门|城门|法门|外门|内门|藏经阁|任务殿|主殿|大殿)$/.test(n)) continue;
    if(!s.factionBook.some(r=>n!==r.name&&n.includes(r.name))) result.add(n);
    if(result.size>=8) break;
  }
  return result;
}

const own=/^(?:中|内|门下|走出|出现|出动|派出|派来|站着|还有|派遣|驻守着|有着|全宗|上下|宗内|如今|现今|目前|总共|一共|共计|合计|仅有|只有|独有|仅存|仅剩|仅|只剩|共有|拥有|有|坐拥|坐镇着|坐镇|尚有|的|名下|现有|全派|之中|修士|[，：\s])*$/;
const rumor=/传闻|据说|听说|假如|或许|疑似|据传|号称|曾经|昔日|当年|谣言|自称|听闻|可能|恐怕|外援|来犯|来访|拜访|过客|客人|做客|前来|路过|作客|来袭|攻打|围攻|追杀|对付|斩杀|击退|敌方|闯入|并非|不属于|不是|如果|相传|是否|能否|若|[？?]/;
function claims(row,text){
  const tail=text.slice(text.indexOf(row.name)+row.name.length).replace(/^[」”]/,'').replace(/唯一(?:的)?/,'一名');
  const counts={};
  let end=0;
  for(const m of tail.matchAll(quantities)){
    const prefix=tail.slice(end,m.index);
    if(!(end?/^(?:期)?(?:修士|强者|长老|老祖)?[、，\s]*(?:另有|还有|以及)?$/.test(prefix):own.test(prefix))) break;
    end=m.index+m[0].length;
    counts[rankOf(m[2]||m[3])]=number(m[1]||m[4]);
  }
  const absent=tail.match(new RegExp('^(?:中|内|门下|如今|宗内|目前)*(?:没有|并无|已无|暂无)(?:一名|一位)?('+names+')'));
  if(absent) counts[rankOf(absent[1])]=0;
  return counts;
}

// 只有指代唯一时才解释“该宗”“门内”，不把两派混战的总人数算给一家。
function references(s,rows,story){
  if(!/(?:该宗|该派|该商会|该帮|宗内|门内|宗中|门中)/.test(story)) return story;
  const direct=rows.filter(r=>story.includes(r.name));
  const action=s.history?.slice(-2).find(h=>h.role==='user')?.content||'';
  const choices=direct.length?direct:rows.filter(r=>action.includes(r.name));
  const name=choices.length===1?choices[0].name:!choices.length&&rows.find(r=>r.name===s.location)?.name;
  if(!name) return story;
  return story.replace(/(^|[。；，\n“])(?:该宗|该派|该商会|该帮|宗内|门内|宗中|门中)/g,(_,prefix)=>prefix+name);
}
const exactTotal=/仅有|只有|仅剩|唯一|共有|一共|共计|没有|已无|并无|暂无/;
export function factionConflict(s,story){
  const draft=new Map();
  const rows=[...(s.factionBook||[])];
  if(!rows.length) return '';
  for(const name of mentioned(s,story)){
    if(!find(s,name)) rows.push({name,members:[],counts:{},source:'local',fixed:[]});
  }
  for(const line of references(s,rows,story).split(/(?<=[。！？\n；])/)){
    if(rumor.test(line)) continue;
    for(const r of rows){
      if(!line.includes(r.name)) continue;
      // 同一段正文数次提到同一人只占一个名额。检查草稿时不改动真实存档。
      if(!draft.has(r.name)) draft.set(r.name,{...r,counts:{...r.counts},members:[...r.members],fixed:[...r.fixed]});
      const row=draft.get(r.name);
      for(const [k,n] of Object.entries(claims(row,line))){
        const limit=total(row,k);
        const locked=row.source==='ai'||row.fixed.includes(k);
        const exact=exactTotal.test(line);
        if((n>limit && (locked||limit>0)) || (exact && n<(locked?limit:named(row,k)))){
          return row.name+'现有'+k+limit+'人，不能写作'+n+'人。';
        }
        if(!locked && exact) setFacts(row,{[k]:n});
      }
      const another=line.split(row.name)[1]?.match(new RegExp('^(?:中|内|的|门下|又有|还有|有|又出现|又走出)*(?:另一|第二|又一)(?:名|位|个)('+names+')'));
      if(another && total(row,rankOf(another[1]))<2) return row.name+'没有第二位'+another[1]+'修士。';
      for(const {rank,name} of namedClaims(row,line)){
        if(!total(row,rank)&&row.source==='local'&&!row.fixed.includes(rank)) row.counts[rank]=1;
        if(!canRegister(row,name,rank)) return row.name+'的'+rank+'名册不符，'+name+'不可占用他人名额。';
        if(!row.members.some(m=>m.name===name)) row.members.push({rank,name});
      }
    }
  }
  return '';
}

// 仅认“青云宗元婴长老沈明”这类紧邻身份的实名。无名描述不得另造人物。
const namedPattern=new RegExp('^(?:的|唯一的?|唯一一位|仅有的|那位|一名|一位|门下|那名|又一位|另一名|另一位){0,3}('+names+')(?:期|初期|中期|后期|圆满)?(?:太上长老|长老|修士|老祖|真君|掌门|宗主|护法)(?:[，、]?(?:名叫|名为|乃是))?([\\u4e00-\\u9fff]{2,4}?)(?=[，。：、“”与和\\s]|走来|说道|开口|冷笑|出手|现身|闭关|出关|坐镇|$)');
function namedClaims(row,line){
  const list=[];
  for(const tail of line.split(row.name).slice(1)){
    const m=tail.match(namedPattern);
    if(m && !/^(?:[一二三四五六七八九十两零]|只有|仅有|已有|共有|缓缓|正在|突然|现身|当场|出手|坐镇|说道|开口|闭关|出关|名为|一人|两人)/.test(m[2])) list.push({rank:rankOf(m[1]),name:m[2]});
  }
  return list;
}
function canRegister(row,name,rank){
  const known=row.members.find(n=>!n.player && n.name===name);
  if(known?.rank) return known.rank===rank;
  return named(row,rank)<total(row,rank);
}

export function registerFactions(s,story='',delta={}){
  const profiles=parseProfiles(delta.factionProfiles);
  const additions=[...(delta.factions||[]),...(delta.npcs||[]).map(n=>({name:n.faction})),...profiles.filter(p=>story.includes(p.name))];
  if(!Array.isArray(s.factionBook)) syncFactions(s);
  for(const name of mentioned(s,story)) additions.push({name});
  syncFactions(s,additions);
  story=references(s,s.factionBook,story);
  for(const line of story.split(/(?<=[。！？\n；])/)){
    if(rumor.test(line)) continue;
    for(const row of s.factionBook){
      if(!line.includes(row.name)) continue;
      if(row.source==='local'){
        const counts=claims(row,line);
        if(exactTotal.test(line)||!/(?:走出|出现|派来|出动|派出|站着|派遣)/.test(line)) setFacts(row,counts);
        else for(const [rank,n] of Object.entries(counts)){
          if(!row.fixed.includes(rank)) row.counts[rank]=Math.max(total(row,rank),n);
        }
      }
      for(const {rank,name} of namedClaims(row,line)){
        if(row.source==='local'&&!row.fixed.includes(rank)&&!total(row,rank)) row.counts[rank]=1;
        if(canRegister(row,name,rank) && !row.members.some(n=>n.name===name)){
          (row.reported??=[]).push({rank,name});
          row.members.push({rank,name});
        }
      }
    }
  }
  for(const profile of profiles){
    const row=find(s,profile.name);
    if(!row || row.source==='ai' || !story.includes(row.name)) continue;
    const known=mapData(s);
    const seat=known.get(profile.seat);
    if(seat && (!row.seat||row.seat!==row.name)) row.seat=seat.node.name;
    if(row.type==='other') row.type=profile.type;
    row.branches=profile.branches;
    for(const k of ranks){
      if(row.fixed.includes(k)) continue;
      row.counts[k]=Math.max(profile.counts[k]||0,named(row,k));
    }
    row.source='ai';
  }
}

export function npcFactionBlock(s,npc,old){
  const row=find(s,nameOf(npc.faction||old?.faction));
  const rank=rankOf(old?.realm)||rankOf(npc.realm);
  if(row && rank && !total(row,rank) && row.source==='local' && !row.fixed.includes(rank)) return '';
  if(!row||!rank||canRegister(row,npc.name,rank)) return '';
  return row.name+'的'+rank+'修士已有'+total(row,rank)+'人，未增加「'+npc.name+'」。';
}


// 争夺只改变未具名的基层人数，绝不凭一次输赢抹掉已登记的修士。
export function recordFactionContest(s,sides,winner,outcome,when){
  for(const [i,name] of sides.entries()){
    const row=find(s,name);
    if(!row) continue;
    const diff=i===winner?1:total(row,'炼气')>named(row,'炼气')?-1:0;
    if(diff) row.counts.炼气=total(row,'炼气')+diff;
    note(s,row,outcome+(diff>0?' 新收炼气弟子一人。':diff<0?' 一名炼气弟子离散。':' 门下暂无折损。'));
    row.events[0].date=when;
    if(!row.fixed.includes('炼气')) row.fixed.push('炼气');
  }
}

export function factionBrief(row){
  return [...ranks].reverse().filter(k=>total(row,k)||row.fixed.includes(k)).map(k=>{
    const group=row.members.filter(n=>n.rank===k);
    const names=group.slice(0,5).map(n=>n.name+(n.role?'·'+n.role:''));
    return k+total(row,k)+'人'+(group.length?'（'+names.join('、')+'，尚未具名'+(total(row,k)-group.length)+'人）':'');
  }).join('，')||'暂无在册修士';
}
export function factionContext(s,focus='',profile=false){
  if(!s.factionBook?.length) return '';
  const sites=mapData(s);
  const story=String(focus)+' '+(s.history||[]).slice(-3).map(h=>h.content||'').join(' ');
  const priority=r=>(String(focus).includes(r.name)?100:0)+(story.includes(r.name)?20:0)+
    (r.members.some(m=>m.name!==s.name&&story.includes(m.name))?10:0)+
    (s.location===r.seat?8:0)+(s.player?.sect?.name===r.name?5:0)+(s.tempest?.current?.sides?.includes(r.name)?3:0);
  const rows=s.factionBook.map(r=>[r,priority(r)]).sort((a,b)=>b[1]-a[1]).slice(0,6);
  const lines=rows.map(([row])=>{
    const i=evidence(s,sites,row);
    const seat=i.seat?i.seat+'·'+statusTitle(i.status):'驻地待考';
    return [row.name,seat,i.power!=null?'势力值'+i.power:'',row.branches.join('、'),factionBrief(row),
      row.events[0]?.text,profile&&row.source==='local'?'待推演，已确认'+(row.fixed.join('、')||'具名者'):''].filter(Boolean).join('｜');
  });
  if(profile){
    const nodes=[...sites.values()].sort((a,b)=>Number(story.includes(b.node.name))-Number(story.includes(a.node.name)));
    lines.push('地图依据（仅已探明）'+nodes.slice(0,8).map(({node:n,map:m})=>
      [n.name,n.type,m.zone,statusTitle(n.status||'normal'),'险度'+(n.danger||0),'秩序'+(m.order||0),'影响'+(m.sectPower?.[n.name]||0),
        clean(n.desc,48),...(n.places||[]).filter(p=>p.discovered!==false).slice(0,3).map(p=>p.name)].filter(Boolean).join('/')).join('；'));
  }
  return '【势力志】各境界为全势力现存总人数，含具名者和玩家。未列境界为零。复用在册者，未具名者才能首次命名。严禁用化名、隐世长老或临时增援虚增本门人数。访客另计。晋升、离散与兴衰以最新名册为准，旧闻不能覆盖现状。未相识者不可当作故交。\n'+lines.join('\n');
}


export function restoreFactions(s){
  const migrate=!Array.isArray(s.factionBook);
  const seen=new Set();
  s.factionBook=(migrate?[]:s.factionBook).filter(row=>{
    if(!nameOf(row?.name)||seen.has(row.name)||!row.counts||!Array.isArray(row.members)) return false;
    seen.add(row.name);
    row.members=row.members.filter(n=>n?.name && (!n.rank||ranks.includes(n.rank)));
    row.counts=Object.fromEntries(ranks.filter(k=>Number.isSafeInteger(row.counts[k])&&row.counts[k]>=0).map(k=>[k,row.counts[k]]));
    row.events=Array.isArray(row.events)?row.events.filter(e=>typeof e?.text==='string').slice(0,18):[];
    row.branches=Array.isArray(row.branches)?row.branches.filter(t=>typeof t==='string').slice(0,6):[];
    row.fixed=Array.isArray(row.fixed)?row.fixed.filter(k=>ranks.includes(k)):[];
    if(row.reported) row.reported=Array.isArray(row.reported)?row.reported.filter(m=>m?.name&&ranks.includes(m.rank)):[];
    return true;
  });
  syncFactions(s);
  if(migrate){
    const story=(s.history||[]).filter(h=>h.role==='assistant').slice(-12).map(h=>h.content).join('\n');
    if(story) registerFactions(s,story);
  }
}
