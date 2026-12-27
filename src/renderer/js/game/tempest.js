import {recordFactionContest} from './faction-book.js';
import { familyLetter, storyEvent } from './story-events.js';
import { familyOutcome } from './birth-world.js';
import { count } from './marks.js';
import { questDay } from './quest-progress.js';
import { addItem, removeItem, countItem, upsertFaction } from './state.js';
import { living } from './npc-destiny.js';
import { DAYS_PER_MONTH, MONTHS_PER_YEAR } from './time.js';

const tales = [
  { title:'镜湖秘境', omen:'湖面倒映出第二轮月亮。两派都在收购残缺的水府图。',
    clash:'水门已开，先集齐三枚潮纹印的人便能掌控渡口。', prize:'取得水府渡口，向散修开放外殿',
    aid:'绘制避险图', item:'qi_pill', benefit:'聚气丹 ×1' },
  { title:'赤砂矿争', omen:'废矿深处传来金石声，失踪的矿工带回了一块温热的赤砂。',
    clash:'两派沿矿脊布阵，争夺仅剩的一条安全矿道。', prize:'拿下赤砂矿契，重开商路',
    aid:'安置矿户', item:'heal_pill', benefit:'疗伤丹 ×1' },
  { title:'雪岭药劫', omen:'一夜白霜封住药田，山巅却有一片青光不散。',
    clash:'药师正抢在冰层合拢前转移母株，两派各自开辟山道。', prize:'保住母株，在山下分发药苗',
    aid:'救护药农', item:'spirit_herb', benefit:'凝露草 ×3' },
  { title:'万妖渡江', omen:'渔舟空载而归，江心浮起一排比船还长的鳞片。',
    clash:'妖群分流冲击两岸，谁能先封住江眼，谁就能执掌水寨。', prize:'封住江眼，接管两岸水寨',
    aid:'接应渡船', item:'heal_pill', benefit:'疗伤丹 ×1' }
];

const clamp = n => Math.max(0,Math.min(100,n));
const names = ['黄枫谷','掩月宗','灵兽山','清虚门'];
const roll = key => {
  let n=2166136261;
  for (const c of key) n=Math.imul(n^c.codePointAt(0),16777619);
  return n>>>0;
};

export function dateOf(day) {
  const month=Math.floor((day-1)/DAYS_PER_MONTH);
  return '第'+(Math.floor(month/MONTHS_PER_YEAR)+1)+'年'+(month%MONTHS_PER_YEAR+1)+'月'+((day-1)%DAYS_PER_MONTH+1)+'日';
}

function begin(s,world,start) {
  // 本轮阵营固定，途中加入宗门或换地图不会改写已投入的资源。
  const pool=[...new Set([s.player.sect?.name,
    ...(s.factions||[]).filter(f=>f.type==='sect').map(f=>f.name),
    ...(s.map?.nodes||[]).filter(n=>n.type==='sect' && n.discovered!==false && n.status!=='ruined').map(n=>n.name),
    ...names].filter(Boolean).map(n=>n.trim().slice(0,24)))];
  const birth=world.round===0?s.birthWorld:null;
  const seed=birth?.seed||s.id;
  const left=pool[world.round % pool.length];
  const rest=pool.filter(n=>n!==left);
  const right=rest[roll(seed+'|pair|'+start)%rest.length];
  const sides=[left,right];
  if(birth) birth.sides=[...sides];
  for (const name of sides) {
    if (!world.ranks.some(r=>r.name===name)) world.ranks.push({name,power:50+(birth?.power||0)*(name===left?8:-8)});
  }
  const strength=sides.map(name=>{
    const power=world.ranks.find(r=>r.name===name).power;
    const members=(s.npcs||[]).filter(n=>living(n) && n.faction===name).length;
    return 30+Math.round(power/4)+Math.min(members,4)*2+roll(seed+start+name)%11;
  });
  return {start,age:0,sides,strength,kind:((s.birthWorld?.kind||0)+world.round)%tales.length,choice:'',scouted:false,supplied:false,claimed:false,winner:null};
}

export function ensureTempest(s) {
  const w=s.tempest;
  const r=w?.current;
  if (Number.isSafeInteger(w?.round) && w.round>=0 && Number.isSafeInteger(r?.start) && r.start>0 &&
      Number.isInteger(r.age) && r.age>=0 && r.age<30 &&
      ['', '0','1','aid'].includes(r.choice) && typeof r.claimed==='boolean' && typeof r.scouted==='boolean' &&
      Number.isInteger(r.kind) && tales[r.kind] && Array.isArray(w.history) && w.history.every(h=>typeof h?.summary==="string" && Number.isInteger(h.day)) &&
      Array.isArray(r.sides) && r.sides.length===2 && r.sides[0]!==r.sides[1] &&
      Array.isArray(r.strength) && r.strength.length===2 && r.strength.every(Number.isFinite) &&
      (r.age<20 ? r.winner===null : [0,1].includes(r.winner) && w.history.length>0) && Array.isArray(w.ranks) &&
      w.ranks.every(x=>typeof x?.name==='string' && Number.isFinite(x.power)) &&
      r.sides.every(name=>w.ranks.some(x=>x.name===name))) return w;
  const world={round:0,history:[],ranks:[]};
  world.current=begin(s,world,questDay(s));
  s.tempest=world;
  return world;
}

const roundSeed=s=>(s.tempest.round===0 && s.birthWorld?.seed)||s.id;
function swing(s,r,i) {
  return roll([roundSeed(s),r.start,r.kind,i,'援军'].join('|'))%21-10;
}

function strength(s,r,age) {
  return r.strength.map((base,i)=>base+(age>=10?swing(s,r,i):0)+
    (age>=20?roll([roundSeed(s),r.start,i,'决战'].join('|'))%11:0)+
    (r.choice===String(i)?12+(r.supplied?8:0):0));
}

export function forecast(s) {
  const w=s.tempest;
  if (!w) return null;
  const r=w.current, age=r.age;
  const done=r.winner!==null;
  const tale=tales[r.kind];
  const phase=done?'余波':age<5?'风声':'争夺';
  const remaining=Math.max(0,(done?30:age<5?5:20)-age);
  const scores=strength(s,r,done?20:age);
  const news=done?w.history[0]?.summary:age<5?tale.omen:tale.clash;
  const intel=r.scouted && age<10 ? r.sides.map((name,i)=>name+' '+signed(swing(s,r,i))).join('、') : '';
  const actions=[];
  if (!done && age>=0 && age<10 && !r.scouted && !r.choice)
    actions.push({id:'scout',label:'打听援军',cost:2,hint:'提前查看第 11 日的战力变化，不占用选边机会'});
  if (!done && age>=0 && age<20 && !r.choice) {
    r.sides.forEach((name,i)=>actions.push({id:String(i),label:'驰援'+name,cost:12,
      hint:'战力 +12 · 胜得 30 灵石、宗门声望 +6，败得声望 +2'}));
    actions.push({id:'aid',label:tale.aid,cost:0,hint:'保持中立 · 结局时个人声望 +3'});
  }
  if (!done && age>=10 && age<20 && ['0','1'].includes(r.choice) && !r.supplied) {
    const qty=tale.item==='spirit_herb'?3:1;
    const stock=countItem(s,tale.item);
    actions.push({id:'supply',label:'增援 · '+tale.benefit,cost:0,qty,blocked:stock<qty,
      hint:'消耗对应物资，所援一方战力再 +8 · 持有 '+stock});
  }
  if (done && !r.claimed) actions.push({id:'claim',label:'领取余泽',cost:0,hint:tale.benefit+' · 下轮开始前可领取一次'});
  const side=r.sides[Number(r.choice)];
  const stance=r.choice==='aid'?tale.aid:r.choice?'驰援'+side:'未介入';
  return {tale,r,phase,remaining,news,scores,intel,actions,stance,age};
}

function signed(n) { return (n>=0?'+':'')+n; }

export function intervene(s,round,id) {
  const view=forecast(s);
  const action=view?.actions.find(a=>a.id===id);
  if (!action || s.tempest.round!==round || s.flags?.dead || s.flags?.ascended || s.battle?.active)
    return {ok:false,message:'局势已变，暂时无法行动。'};
  if (id==='supply') {
    if (action.blocked || !removeItem(s,view.tale.item,action.qty,'风云增援')) return {ok:false,message:'物资不足。'};
    count(s,'supply');
    view.r.supplied=true;
    storyEvent(s,'stance:'+round,view.tale.title+' · '+action.label+'，已执行。');
  return {ok:true,message:view.tale.title+' · 增援已至，战力再 +8。'};
  }
  if (s.player.stones<action.cost) return {ok:false,message:'灵石不足。'};
  if(['0','1'].includes(id)){
    count(s,'side');
    count(s,id==='0'?'left':'right');
  }else count(s,id);
  s.player.stones-=action.cost;
  if (id==='scout') view.r.scouted=true;
  else if (id==='claim') {
    view.r.claimed=true;
    addItem(s,view.tale.item,view.tale.item==='spirit_herb'?3:1,'天地风云');
  } else view.r.choice=id;
  return {ok:true,message:view.tale.title+' · '+action.label+(action.cost?'，耗费 '+action.cost+' 灵石。':'。')};
}

function settle(s,w,r,day) {
  const tale=tales[r.kind];
  const scores=strength(s,r,20);
  const win=scores[0]===scores[1]?roll(roundSeed(s)+'|tie|'+r.start)%2:Number(scores[1]>scores[0]);
  r.winner=win;
  const changes=r.sides.map((name,i)=>{
    const rank=w.ranks.find(x=>x.name===name);
    const before=rank.power;
    rank.power=clamp(before+(i===win?8:-6));
    return name+signed(rank.power-before);
  });
  const outcome=r.sides[win]+tale.prize+'。';
  recordFactionContest(s,r.sides,win,outcome,dateOf(day));
  let reward='你未介入。';
  if (r.choice==='aid') {
    const before=s.player.reputation || 0;
    s.player.reputation=Math.min(999,before+3);
    reward=tale.aid+'，个人声望'+signed(s.player.reputation-before)+'。';
  } else if (['0','1'].includes(r.choice)) {
    const side=r.sides[Number(r.choice)];
    const won=Number(r.choice)===win;
    const result=upsertFaction(s,{name:side,type:'sect',reputation:won?6:2});
    if (won && r.supplied) count(s,'supplyWin');
    if (won) s.player.stones+=30;
    reward='驰援'+side+'，该宗声望'+signed(result?.delta || 0)+(won?'，灵石+30。':'。');
  }
  if(w.round===0 && s.birthWorld && !s.birthWorld.result){
    const result=familyOutcome(s,r);
    upsertFaction(s,{name:s.biography.clan,type:'clan',reputation:result.change});
    Object.assign(s.birthWorld,{result:result.text,prevailed:result.prevailed});
    familyLetter(s,result.prevailed,r.sides[win],result.text);
    reward+=result.text+'出生地九州榜已开启「家门余波」。';
  }
  if(w.round || !s.birthWorld) storyEvent(s,'tempest:'+w.round,tale.title+' · '+outcome+reward,{priority:r.choice?2:0});
  const summary=outcome+(r.supplied?'已增援'+tale.benefit+'。':'')+reward;
  w.history.unshift({day,title:tale.title,summary,change:changes.join(' · ')});
  w.history.length=Math.min(24,w.history.length);
  return tale.title+' · '+summary;
}

// 按日期边界结算；一次闭关跨多轮与逐日推进使用相同的轮次和种子。
export function advanceTempest(s,days) {
  const w=ensureTempest(s);
  let day=questDay(s)-days;
  const news=[];
  // 手动校时只改日历；只消费 advanceTime 确认的游戏日。
  while (days>0) {
    const r=w.current;
    const step=Math.min(days,(r.age<20?20:30)-r.age);
    days-=step;
    day+=step;
    r.age+=step;
    if (r.age===20) news.push(settle(s,w,r,day));
    if (r.age===30) {
      w.round++;
      w.current=begin(s,w,day);
    }
  }
  return news;
}

export function tempestContext(s) {
  const v=forecast(s);
  if (!v) return '';
  return '天地风云（仅叙事，不代选、不重复结算）：'+v.tale.title+' · '+v.phase+'，'+
    v.r.sides.map((n,i)=>n+'战力'+v.scores[i]).join('，')+'。'+v.news+' 玩家：'+v.stance;
}
