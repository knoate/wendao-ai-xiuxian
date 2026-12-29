import {equipProfile} from './foundation.js';
import {insight} from './mythic.js';
import {ROOTS,realmTitle,findTrait,startRealmLifespan} from './stats.js';
import {npcRealmOf} from './npcs.js';
import {formatDate} from './time.js';
import {storyEvent} from './story-events.js';

// 奇命的真相只用于本地推演和旁观视角。正文只获得可见的言行。
export const fates={
  ordinary:['凡心自砺','并无异禀，靠勤修积累。','练功簿上逐日记着功课。'],
  reborn:['逆岁重生','带着上一次身死前的记忆重修。前三年每旬多积累 4，旧日先机随后耗尽。','总在旧事发生之前便寄出警信。'],
  modern:['现世穿越者','每研究三旬，复盘试验所得，多积累 9。','用方格纸逐次记录火候，做两炉相同的丹作对照。'],
  streak:['勤修签到系统','连续勤修三旬，额外积累 15。每旬用功不足七日便中断。','每日天未亮就去山门石阶上按一下手印。'],
  barter:['万界商铺系统','每旬可耗 2 份资粮换 8 点积累，断供即停。','常用旁人不识的古钱换来异域药材。'],
  echo:['败者回响','每次争夺落败，下一旬从败局中多悟出 12 点积累。','把每一场败局刻在竹简上，反复推演。'],
  dream:['梦中千秋','每四旬入梦一次，多积累 22，醒后虚弱一旬。','有时一睡数日，醒后写得一手失传的篆字。'],
  debt:['借运天书','每逢第三旬借来 18 点积累，下一旬还债停修。','行大运之后，往往有一阵诸事不顺。'],
  teacher:['授徒返还系统','有同地善缘时，每旬传法返还 5 点积累。','愿意将自己的心得拆开了教给同行人。'],
  sword:['无鞘剑骨','每旬苦练至少八日，剑意反哺 6 点积累。','用一根枯枝也能在青石上留下剑痕。'],
  late:['大器晚成','三十岁前每旬少积累 2，三十岁起每旬多积累 7。','年轻时屡试不中，却数十年如一日地练基本功。'],
  moon:['月蚀灵体','月末一旬多积累 11，月初一旬少积累 4。','每逢月晦，衣襟上便凝出一层寒霜。'],
  vessel:['残魂共生','逢大境冲关多 12% 胜算，失败后需两旬压制残魂。','独处时，偶尔会用两种嗓音自问自答。']
};
const surnames=Array.from('燕温孟裴谢秦唐苏周楚林柳洛陆宋江贺宁程顾');
const names=['见微','藏锋','拾星','如砚','渡川','小满','照雪','鸣秋','闻溪','一舟','青衡','折桂','问津','知远','长庚','栖梧','北辰','明烛','怀瑾','观澜','无咎','清和','忘机','回风'];
const paths=[
  ['行脚医修','寻齐散失的药方','辨认药性','开一间平价医庐'],
  ['剑修','重修断去的剑诀','反复拆招','独创一式剑招'],
  ['阵师','绘制地脉图','查验阵眼','补全古阵图'],
  ['灵农','培育耐寒的稻种','察看灵田','让山村免受寒灾'],
  ['散修','找一处容身之地','接取护送差事','攒够开辟洞府的灵石'],
  ['符师','考订残缺的符文','练习运笔','修成一卷护身符经']
];
const tempers=['谨慎寡言，许诺之前必反复查证','好斗争强，输后仍肯请教','待人宽厚，重诺轻利','孤傲惜时，厌烦应酬','八面玲珑，凡事讲求等价','心直口快，路见不平容易惹事'];
const contests=[
  ['冻原求药','北地医馆悬赏一张能解寒毒的药方','分别送去两味主药','的方子被医馆采用，第一批药已送往北地'],
  ['渡口换阵','旧渡口的地脉偏移，商船出资征集新阵图','各自推演出一条通路','接下修阵的差事，渡船得以复航'],
  ['古谱辨伪','两份剑谱同出一源，卷尾的招式却截然相反','各自呈上校勘的手稿','从旧拓本里找到缺字，平息了剑谱之争'],
  ['春荒赈粟','数地灵田绝收，粮行招人筹措种粮','各自集齐首批粮种','筹得的粮种先行发芽，乡民将其推广到邻村'],
  ['山道悬赏','驿站要重开一条被妖兽占据的山道','各自送回兽群迁徙的线索','率先标出兽巢，替商队绕开了险路'],
  ['夜巡灯符','巡夜人求一盏能照破迷雾的符灯','都送去了试制的样灯','留下的灯符熬过了整夜山雾，巡夜人终于看清山路']
];
// 半年后，同一地的难题会从前人的成果中生出。旧日得主在世时可能回来应战。
const sequels=[
  ['换药','留下的寒方中有一味药渐渐绝迹，医馆求替方','各自送来一包晒干的药草','用随处可见的野草补上了缺药，药价也降了下来'],
  ['河灯引渡','修复的渡口夜间仍有商船触礁，船家想添一盏引路灯','各自给渡船装了一盏灯','将灯芯接入水下阵纹，头一艘夜船平安靠岸'],
  ['剑谱传人','校勘的剑谱流入民间，武馆要选一人执教','分别给新弟子演了一式','让弟子用竹枝破了木桩阵，获聘为武馆教习'],
  ['护种','选出的稻种招来食灵虫，田主重金征求驱虫之法','各自圈出一亩试验田','以草木灰保下了稻苗，村人留足了来年的种粮'],
  ['茶棚旧道','探明的山道有了过路人，商队想设一处歇脚地','各自绘出沿路水源','在石缝里寻到清泉，山路上自此多了一座茶棚'],
  ['万家灯火','留下的灯符过于昂贵，凡人也想在雾夜照明','各自尝试以纸代玉','制出廉价的纸灯，长街第一次彻夜通明']
];
const taleOf=e=>(e.legacy?sequels:contests)[e.i];
function draw(seed,n){
  let x=2166136261;
  for(const ch of String(seed)) x=Math.imul(x^ch.codePointAt(0),16777619);
  return ((x^(x>>>16))>>>0)%n;
}
const alive=n=>n && !n.dead && !['dead','死亡','陨落','坐化'].includes(n.status);
export const cast=s=>[...(s.ensemble?.strangers||[]),...(s.npcs||[]).filter(n=>n.way)].filter(alive);
const rootOf=n=>ROOTS.find(r=>r.id===n.way.root)||ROOTS[3];
export const aptitude=n=>rootOf(n).name;
export const genius=n=>n.way.root==='heaven'||(n.way.root==='variant' && n.way.diligence>=85)||
  (n.way.wins>=3 && n.way.diligence>=90 && n.age<60);
export function deeds(n){
  const a=npcRealmOf(n);
  return a.realm*180+a.stage*10+n.way.fame;
}
export function ranks(s){
  return cast(s).sort((a,b)=>deeds(b)-deeds(a)||a.way.slot-b.way.slot);
}
const otherFates=Object.keys(fates).filter(id=>!['ordinary','modern','reborn'].includes(id));
// 每人独立抽取，不预留名额。同一世可以无人穿越，也可能有多位同乡。
function rollFate(roll){
  const ticket=roll('命格',100);
  if(ticket<55) return 'ordinary';
  if(ticket<61) return 'modern';
  if(ticket<66) return 'reborn';
  return otherFates[roll('奇遇',otherFates.length)];
}
const modernLives=[
  ['工程师',fates.modern[2]],
  ['急诊医生','出诊时总先按伤情轻重系上不同颜色的布条。'],
  ['农学研究员','将一块灵田划成十几小格，每格只改动一种种植条件。'],
  ['气象观测员','每日在同一时辰记录云形、风向和山间灵雾的浓淡。'],
  ['机械师','修补法器之前，习惯先画出每件零件拆开后的样子。'],
  ['地质勘探员','将不同深度的矿石依序封存，沿途还画下岩层的剖面。']
];
export function fateDetails(n){
  const {fate,previousLife}=n.way;
  const entry=fates[fate];
  if(fate!=='modern') return entry;
  // 旧档的穿越者沿用工程师身份。
  const [career,clue]=modernLives[previousLife]||modernLives[0];
  return [entry[0],'前世是现代'+career+'。'+entry[1],clue];
}
// 家人和群像共用修行、机缘与争夺规则。负编号不占用世界新生代的名额。
function makeWay(slot,generation,fate,root,path,diligence,stock,roll){
  const way={slot,generation,fate,root,path,diligence,
    days:0,months:0,study:0,stock,streak:0,rest:0,wins:0,losses:0,fame:0,insight:0};
  if(fate==='modern') way.previousLife=roll('前世',modernLives.length);
  return way;
}

export function relativeWay(p){
  const roll=(key,bound)=>draw(p.seed+'|'+key,bound);
  const fate=roll('奇命',100)<30?rollFate(roll):'ordinary';
  return makeWay(p.slot,0,fate,p.root,roll('道',paths.length),p.diligence,p.stock,roll);
}

function newcomer(s,slot,generation=0){
  const w=s.ensemble;
  const key=w.seed+'|'+slot+'|'+generation;
  const roll=(k,n)=>draw(key+k,n);
  const known=new Set([s.name,...s.npcs.map(n=>n.name),...w.strangers.map(n=>n.name),...w.archive.map(n=>n.name)]);
  const first=roll('姓',surnames.length),last=roll('名',names.length);
  let name;
  for(let i=0;i<=known.size;i++){
    name=surnames[(first+Math.floor(i/names.length))%surnames.length]+names[(last+i)%names.length];
    if(!known.has(name)) break;
  }
  const index=roll('道',paths.length);
  const [identity,goal]=paths[index];
  const talent=roll('灵根',100);
  const root=talent<6?'heaven':talent<17?'variant':talent<45?'dual':'false';
  const fate=rollFate(roll);
  const age=generation?16:16+roll('龄',32);
  const foundationChance=root==='heaven'?55:root==='variant'?30:age-16;
  const realm=!generation && roll('境',100)<foundationChance?1:0;
  const stage=generation?0:realm?roll('阶',3):roll('层',Math.min(12,age-12));
  const location=w.places[roll('落脚',w.places.length)];
  const way=makeWay(slot,generation,fate,root,index,55+roll('勤',45),4,roll);
  return equipProfile({name,gender:roll('性',2)?'男':'女',age,realm:realmTitle({realm,stage}),location,identity,personality:tempers[roll('性情',tempers.length)],
    faction:w.sects[roll('师门',w.sects.length+1)]||'',relationship:'陌生',affinity:0,way,
    traits:[['herb_picker','sword_bone','keen','herb_picker','iron_body','keen'][index]],
    life:{origin:location+'出身的'+identity,past:'以'+paths[index][2]+'为日课',goal}},w.seed);
}
export function initEnsemble(s,seed){
  if(s.ensemble || !s.map?.nodes?.length) return;
  const sites=s.map.nodes.filter(n=>n.discovered!==false && n.status!=='ruined');
  if(!sites.length) return;
  const places=[...new Set([sites.find(n=>n.id===s.map.currentId)?.name,...sites.map(n=>n.name)].filter(Boolean))];
  const w=s.ensemble={seed:String(seed||s.id),elapsed:0,places,sects:[...(s.tempest?.current.sides||[])],
    zone:s.map.zone||s.biography?.zone,strangers:[],chronicle:[],archive:[],event:null};
  const count=8+draw(w.seed+'|初入仙途',25);
  for(let i=0;i<count;i++) w.strangers.push(newcomer(s,i));
  begin(s,s.time);
}

function chronicle(s,time,text,people=[]){
  const w=s.ensemble;
  w.chronicle.push({date:formatDate(time),text,names:people.map(n=>n.name)});
  w.chronicle=w.chronicle.slice(-36);
}
function begin(s,time){
  const w=s.ensemble;
  const list=cast(s).filter(n=>!n.companion && !n.kin);
  if(list.length<2){w.event=null;return;}
  const cycle=Math.floor(w.elapsed/30);
  const i=(draw(w.seed,contests.length)+cycle)%contests.length;
  const legacy=w.legacies?.[i];
  const score=n=>(n.way.path===i?45:0)+(legacy?.winner===n.name?42:0)+draw(w.seed+cycle+'候选'+n.name,100);
  const [a,b]=list.sort((a,b)=>score(b)-score(a)||a.way.slot-b.way.slot);
  const place=legacy?.place||w.places[draw(w.seed+'地'+cycle,w.places.length)];
  w.event={i,people:[a.name,b.name],phase:0,place,legacy:legacy?.winner||''};
  const lead=place+'传来消息：'+(w.event.legacy||'');
  chronicle(s,time,lead+taleOf(w.event)[1]+'。'+a.name+'与'+b.name+'各自应下了此事。',[a,b]);
}

export function specialChance(n,chance){
  if(!n.way || chance===100) return chance;
  const traits=(n.traits||[]).reduce((sum,id)=>sum+(findTrait(id)?.breakthrough||0),0);
  return Math.max(5,Math.min(98,chance+rootOf(n).chance+traits+(n.way.fate==='vessel'?12:0)));
}

// 一旬算一次功课。积累按日投入现有突破规则，奇命有触发条件和代价。
export function dailyStudy(n){
  const w=n.way;
  if(!w) return 1;
  const i=w.days++%10;
  if(!i){
    const period=w.days;
    const worked=w.rest>0?0:Math.min(10,Math.max(1,Math.round(w.diligence/10)+draw(n.name+period,5)-2));
    if(w.rest>0) w.rest--;
    w.worked=worked;
    let points=Math.round(worked*rootOf(n).exp);
    if(worked){
      switch(w.fate){
        case 'reborn': if(period<=1080) points+=4; break;
        case 'modern': if(period%30===21) points+=9; break;
        case 'streak': w.streak=worked>=7?w.streak+1:0; if(w.streak && w.streak%3===0) points+=15; break;
        case 'barter': if(w.stock>=2){w.stock-=2;points+=8;} break;
        case 'echo': points+=w.insight;w.insight=0;break;
        case 'dream': if(period%40===31){points+=22;w.rest++;}break;
        case 'debt': if(period%30===21){points+=18;w.rest++;}break;
        case 'teacher': if(w.taught) points+=5;break;
        case 'sword': if(worked>=8) points+=6;break;
        case 'late': points+=n.age>=30?7:-2;break;
        case 'moon': points+=period%30===21?11:period%30===1?-4:0;break;
      }
    }
    w.points=Math.max(0,points);
  }
  w.study+=Math.floor(w.worked*(i+1)/10)-Math.floor(w.worked*i/10);
  return Math.floor(w.points*(i+1)/10)-Math.floor(w.points*i/10);
}

export function recordRise(s,n,time,text,success){
  if(!n.way) return;
  if(!success && n.way.fate==='vessel') n.way.rest+=2;
  n.way.fame+=success?2:0;
  chronicle(s,time,text,[n]);
}

export function societyDay(s,time,people,remember,connect){
  const w=s.ensemble;
  if(!w) return;
  w.elapsed++;
  if(w.elapsed%10) return;
  const list=people.filter(n=>n.way && alive(n));
  for(const n of list){
    const a=n.way;
    a.taught=n.destiny?.bonds?.some(b=>b.score>0 && people.some(m=>m.name===b.name && m.location===n.location && alive(m)));
    if(w.elapsed%30) continue;
    a.months++;
    a.stock=Math.min(12,a.stock+1);
    a.fame=Math.max(0,a.fame-1);
    if(a.months%3===0 && !n.companion && w.places.includes(n.location) &&
        !s.quests.some(q=>q.npc===n.name && ['active','ready'].includes(q.status))){
      const destination=w.places[draw(w.seed+n.name+a.months,w.places.length)];
      if(destination!==n.location){
        remember(n,time,'为'+n.life.goal+'，从'+n.location+'前往'+destination+'。','journey');
        n.location=destination;
        delete n.sceneAbsentAt;
      }
    }
    if(a.months%6===0){
      const [,,work,aim]=paths[a.path];
      const done=a.study>=130;
      const text=done?n.name+'潜心'+work+'半年，终于如愿，得以'+aim+'。':n.name+'忙于奔波，'+work+'的功课一度停滞，决定从头补起。';
      if(done){
        a.fame+=8;a.stock+=3;
        a.path=(a.path+1+draw(n.name+a.months,paths.length-1))%paths.length;
        n.life.goal=paths[a.path][1];
      }
      else a.diligence=Math.min(99,a.diligence+4);
      a.study=0;
      remember(n,time,text,'career');
      if(draw(w.seed+'|近况|'+w.elapsed+'|'+a.slot,list.length)===0) chronicle(s,time,text,[n]);
    }
  }
  const e=w.event;
  const [a,b]=(e?.people||[]).map(name=>list.find(n=>n.name===name));
  if(a && b){
    const story=taleOf(e);
    if(w.elapsed%30===10){
      e.phase=1;
      chronicle(s,time,a.name+'与'+b.name+story[2]+'。',[a,b]);
    }else if(w.elapsed%30===20){
      e.phase=2;
      const score=n=>n.way.diligence/3+(n.way.path===e.i?18:0)+npcRealmOf(n).realm*6+
        n.way.stock+draw(w.seed+n.name+w.elapsed,40);
      const [win,other]=score(a)>=score(b)?[a,b]:[b,a];
      const bond=win.destiny.bonds.find(x=>x.name===other.name)?.score||0;
      const friendly=draw(w.seed+'合'+w.elapsed,10)<5+bond;
      w.legacies??={};
      if(e.legacy) delete w.legacies[e.i];
      else w.legacies[e.i]={winner:win.name,place:e.place};
      const text=e.place+'一事，'+win.name+story[3]+'。'+other.name+(friendly?'将自己的手稿相赠，两人自此常通书信。':'对评判不服，两人结下了梁子。');
      win.way.fame+=12;win.way.stock+=4;win.way.wins++;
      other.way.losses++;
      if(other.way.fate==='echo') other.way.insight=12;
      if(!friendly) other.way.rest++;
      connect(win,other,friendly?2:-2,time,text);
      const home=s.regions?.[w.zone]||s.map;
      const power=home.sectPower;
      if(power && win.faction && Object.hasOwn(power,win.faction)){
        power[win.faction]=Math.min(3,power[win.faction]+1);
      }
      chronicle(s,time,text,[win,other]);
      if([win,other].some(n=>n.companion || s.biography?.bonds?.some(b=>b.name===n.name))){
        storyEvent(s,'ensemble:'+e.i,text,{priority:0});
      }
    }
  }
  if(w.elapsed%30===0) begin(s,time);
}

export function newGeneration(s,time,list){
  const w=s.ensemble;
  if(!w) return [];
  const additions=[];
  const cohort=list.filter(n=>n.way);
  for(const n of list){
    if((!n.way && !n.kin) || !alive(n)) continue;
    const {realm,stage,mortal}=npcRealmOf(n);
    if(n.age<startRealmLifespan(realm,stage,mortal)) continue;
    n.dead=true;
    n.companion=false;
    const text=mortal?n.name+'寿终，享年'+n.age+'岁。':n.name+'寿尽坐化，享年'+n.age+'岁，止步于'+n.realm+'。';
    chronicle(s,time,text,[n]);
    w.archive.unshift({name:n.name,date:formatDate(time),text});
    w.archive.length=Math.min(36,w.archive.length);
    w.strangers=w.strangers.filter(other=>other!==n);
  }
  // 岁首独立判定新入道者。人多时减缓增速，避免长线存档逐日推演开销过大。
  const current=cast(s);
  const chance=0.45 * 0.5 ** (Math.max(0,cohort.length-24)/8);
  const firstSlot=1+Math.max(-1,...cohort.map(n=>n.way.slot));
  for(let i=0;i<2;i++){
    if(draw(w.seed+'|入道|'+time.year+'|'+i,100000)>=chance*100000) continue;
    const novice=newcomer(s,firstSlot+additions.length,time.year);
    w.strangers.push(novice);
    additions.push(novice);
    chronicle(s,time,novice.name+'在'+novice.location+'开始修行。',[novice]);
  }
  if(!w.event || w.event.people.some(name=>!current.some(n=>n.name===name))) begin(s,time);
  return additions;
}

export function currentContest(s){
  const e=s.ensemble?.event;
  if(!e) return '';
  return taleOf(e)[0]+' · '+e.people.join('与')+' · '+['应约','角逐','已定'][e.phase];
}
export function hiddenTruth(n,s){
  if(insight(s)||n.dreamSeen) return false;
  const w=n.way;
  return w && w.fate!=='ordinary' && (n.affinity||0)<60;
}
export function publicPath(n,s){
  const clue=fateDetails(n);
  const truth=hiddenTruth(n,s)?clue[2]:clue[0]+'。'+clue[2];
  return aptitude(n)+'，'+(genius(n)?'天骄，':'')+n.life.goal+'。'+truth;
}
export const societyRules='玩家只是修行者之一，规则中“主角”仅指操作角色，不是天命所归。视角跟随玩家，世界有自己的因果。其他人按自己的所求、人情与利害行事，可合作、竞争、拒绝或离去。旁观他人的收获、修炼或突破，不给玩家结算奖赏、修为或晋升。无人因玩家身份而让路、倾心、赠宝、降智或留手。机缘会被旁人先得，允许错过、失败、平淡和旁人获胜。进境取决于灵根、命格、实际修行与资源；境界只按系统结算，不代判晋升。异人只露可观察的端倪，旁人不知其隐秘。异地消息须经传闻、书信或目击者传来，不让未相识者无故认识玩家。';
export function ensembleContext(s,input=''){
  if(!s.ensemble) return '';
  const w=s.ensemble;
  const here=s.map.nodes.find(n=>n.id===s.map.currentId)?.name;
  const focus=n=>(String(input).includes(n.name)?100:0)+(n.location===here?15:0)+(w.event?.people.includes(n.name)?8:0)+(genius(n)?3:0);
  const rows=cast(s).sort((a,b)=>focus(b)-focus(a)).slice(0,4);
  const bio=n=>{
    const tie=n.destiny?.bonds?.at(-1);
    const relation=tie?.score?'与'+tie.name+(tie.score>0?'交好':'不睦'):'';
    return [n.name,n.identity,n.faction,n.realm,n.location,s.npcs.includes(n)?'已相识':'未相识',
      n.personality,relation,publicPath(n,s).replace(/。$/,'')].filter(Boolean).join('·');
  };
  const asked=/打听|消息|近况|传闻|听说|见闻|探听|闲聊|交谈|叙旧/.test(input);
  const related=w.chronicle.filter(e=>asked || e.names?.some(name=>String(input).includes(name)) ||
    (here && e.text.includes(here) && /赶路|游历|抵达|前往|探查/.test(input)));
  return '众生近况（仅供叙事，按需取用，不必逐条讲述）：'+rows.map(bio).join('；')+
    (related.length?'。近日传闻：'+related.slice(-2).map(e=>e.text).join(''):'。');
}
