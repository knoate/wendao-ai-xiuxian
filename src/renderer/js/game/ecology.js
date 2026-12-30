import {makeEnemy,realmTitle,maxStageOf} from './stats.js';
import {questDay} from './quest-progress.js';

function hash(text){
  let h=2166136261;
  for(const c of text) h=Math.imul(h^c.charCodeAt(0),16777619);
  return h>>>0;
}
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const habitats=[
  [/雪|寒|冰|潭|湖|海|河|泽|水/,'水泽',['寒潭蛟','玄甲龟'],'水下石窟'],
  [/炎|火|赤|焰|熔/,'火脉',['赤焰狼','雷纹虎'],'熔岩裂隙'],
  [/矿|洞|墓|遗|墟|禁地/,'幽窟',['噬魂蛛','血蝠'],'地下暗穴'],
  [/峰|崖|岭|雷|云/,'高山',['青鸾','雷纹虎'],'绝壁巢台'],
  [/林|谷|莽|竹/,'密林',['青纹蛇','山魈','雷纹虎'],'古木深处'],
  [/.*/,'山野',['灰背妖狼','赤焰狼','山魈'],'山腰石穴']
];
const visible=n=>n?.discovered!==false && n?.status!=='ruined' && ['wilds','secret','ruin'].includes(n?.type);
const zone=s=>s.map?.zone||'本地';
const mark=(p,i)=>p.id+'-'+i;
function spawn(p,day){
  const i=++p.serial;
  const power=clamp(p.qi*2+hash(mark(p,i))%4-4,0,19);
  const realm=Math.floor(power/13);
  return {id:mark(p,i),number:i,realm,stage:Math.min(maxStageOf(realm),power%13),health:1,rest:day};
}
function nest(s,n,day){
  const seed=hash([s.player?.rngSeed||s.id,zone(s),n.id].join('|'));
  const [,terrain,pool,lair]=habitats.find(([re])=>re.test(n.name));
  const qi=clamp(1+Number(n.danger||0)+(n.type==='secret'?2:0)+(/灵脉|灵气浓郁|灵矿/.test(n.name+n.desc)?1:0),1,9);
  const p={id:zone(s)+'/'+n.id,home:n.id,at:n.id,origin:n.name.slice(0,6),terrain,lair,qi,species:pool[seed%pool.length],
    food:55+seed%36,serial:0,members:[],last:day,tide:0};
  for(let i=0;i<3+seed%3;i++) p.members.push(spawn(p,day));
  const chief=p.members[0];
  chief.stage=Math.min(maxStageOf(chief.realm),chief.stage+2);
  if(qi>=7) {chief.realm=1;chief.stage=Math.min(3,qi-7);}
  return p;
}

// Areas are retained across map changes. Only the active map advances.
export function ensureEcology(s){
  if(!s.map?.nodes?.length || !s.time) return [];
  const day=questDay(s);
  if(!Array.isArray(s.ecology?.packs)) s.ecology={packs:[],news:[]};
  const e=s.ecology;
  if(!Array.isArray(e.news)) e.news=[];
  const active=[];
  for(const n of s.map.nodes.filter(visible)){
    let p=e.packs.find(x=>x.id===zone(s)+'/'+n.id);
    if(!p){
      p=nest(s,n,day);
      e.packs.push(p);
    }
    if(!s.map.nodes.some(x=>x.id===p.at && visible(x))) p.at=p.home;
    active.push(p);
  }
  return active;
}
const node=(s,id)=>s.map.nodes.find(n=>n.id===id);
export const leader=p=>p.members.reduce((a,b)=>!a||b.realm*13+b.stage>a.realm*13+a.stage?b:a,null);
// Stable individual epithets stay with the animal after migration or succession.
const tones='苍玄霜赤青暮银夜流寒丹绯碧雪岚白';
const signs='痕影月光砂星纹羽风瞳霞岫烟云雨岚';
export function label(p,m){
  const n=hash(p.id)+m.number-1;
  return p.species+'·'+p.origin.slice(0,2)+'·'+tones[Math.floor(n/16)%16]+signs[n%16]+(m.number>256?Math.floor(m.number/256):'');
}
export const wildRank=m=>realmTitle(m);
export const inTide=(s,p)=>p.tide>questDay(s);
function note(s,p,day,text){
  const location=node(s,p.at)?.name;
  s.ecology.news.push({day,location,text:location+' · '+text});
  s.ecology.news=s.ecology.news.slice(-10);
}
function routes(s,p){
  const start=node(s,p.at);
  // A pack can cross one settlement but cannot occupy it.
  const ids=new Set(start.links||[]);
  for(const id of [...ids]){
    const via=node(s,id);
    if(via && via.discovered!==false && !visible(via)) for(const dest of via.links||[]) ids.add(dest);
  }
  return s.map.nodes.filter(n=>visible(n)&&n.id!==p.at&&ids.has(n.id));
}

function week(s,p,packs,day){
  const roll=hash(p.id+'|'+day);
  const rivals=packs.filter(x=>x!==p && x.at===p.at && x.members.length);
  const prey=12+roll%19;
  p.food=clamp(p.food+prey-p.members.length*5-rivals.length*8,0,100);
  p.hunt='猎获 '+prey+' · 消耗 '+(p.members.length*5+rivals.length*8);
  if(p.food<30 && p.members.length && day>=(p.moveAfter||0)){
    const targets=routes(s,p).sort((a,b)=>packs.filter(x=>x.at===a.id).length-packs.filter(x=>x.at===b.id).length);
    if(targets.length){
      const old=node(s,p.at).name;
      p.at=targets[0].id;
      p.food=60;
      p.moveAfter=day+28;
      const other=packs.find(x=>x!==p && x.at===p.at && x.members.length);
      let loss;
      if(other){
        other.moveAfter=Math.max(other.moveAfter||0,day+7);
        const loser=other.members.length>=p.members.length?p:other;
        loss=loser.origin+loser.species+'首领负伤。';
        loser.food=Math.max(0,loser.food-15);
        const m=leader(loser);
        m.health=Math.max(.1,m.health-.18);
      }
      note(s,p,day,p.species+'因缺粮从'+old+'迁来，'+(other?'与'+other.origin+other.species+'争夺猎场，'+loss:'在此觅食。'));
    }else if(p.food===0 && p.members.length>1){
      p.members.pop();
      note(s,p,day,p.species+'猎物不足，一头离群。');
    }
  }
  if(day-p.last>=28 && p.food>=55 && p.members.length<6){
    const empty=!p.members.length;
    p.members.push(spawn(p,day));
    p.food-=20;
    p.last=day;
    note(s,p,day,empty?'一头'+p.species+'迁入空巢。':p.species+'巢中新增一头幼兽。');
  }
  const chief=leader(p);
  if(chief?.realm>=1 && chief.rest<=day && chief.health>=.7 && p.members.length>=4 && day>=p.tide+28 &&
     (roll%4===0 || p.food<35)){
    p.tide=day+7;
    note(s,p,day,chiefName(p)+'率众冲出巢穴，兽潮将持续七日，击退首领可平息。');
  }
}
function chiefName(p){return label(p,leader(p));}

export function advanceEcology(s,days,packs=ensureEcology(s),time=s.time){
  if(!packs.length) return;
  const end=questDay({time}),start=end-days;
  for(let day=start+1;day<=end;day++){
    for(const p of packs){
      for(const m of p.members) if(m.health<1) m.health=Math.min(1,m.health+.035);
      if(day===p.tide && p.members.length) note(s,p,day,p.species+'退回猎场，兽潮消散。');
      if(day%7===0 && day>p.last) week(s,p,packs,day);
    }
  }
}
export function ecologyContext(s){
  if(!s.ecology?.packs || !s.map || !s.time) return '';
  const local=s.ecology.packs.filter(p=>p.at===s.map.currentId && p.id===zone(s)+'/'+p.home && p.members.length);
  return '山海生态（仅作背景，不强制开战）：'+local.map(p=>p.species+p.members.length+'头，首领'+chiefName(p)+wildRank(leader(p))+(inTide(s,p)?'，兽潮中':'')).join('；')+
    '。近期兽踪：'+s.ecology.news.slice(-2).map(x=>x.text).join('；');
}
export function wildEncounter(s,id){
  const packs=ensureEcology(s);
  const p=packs.find(x=>x.at===s.map.currentId && x.members.some(m=>m.id===id));
  const m=p?.members.find(x=>x.id===id);
  if(!m || m.rest>questDay(s)) return null;
  const name=label(p,m);
  const enemy=makeEnemy(m.realm,0,hash(m.id),{name,playerStage:m.stage,beast:{name,species:p.species}});
  enemy.hp=Math.max(1,Math.round(enemy.maxHp*m.health));
  return {...enemy,wildId:id,desc:node(s,p.at).name+' · '+wildRank(m)+(inTide(s,p)?' · 兽潮':'')};
}
export function wildTravel(s,event){
  if(event && event.kind!=='ambush') return event;
  if(s.player.traits?.includes('world_child')) return event;
  const local=ensureEcology(s).filter(p=>p.at===s.map.currentId && p.members.length);
  const tide=local.find(p=>inTide(s,p));
  if(event && !event.encounter?.desc?.includes('妖兽')) return event;
  if(!tide && !event) return event;
  const p=tide||local[0];
  if(!p) return event;
  const member=tide?leader(p):p.members.find(m=>m.rest<=questDay(s));
  const encounter=wildEncounter(s,member?.id);
  return encounter?{kind:'ambush',encounter,text:(tide?'兽潮拦路，':'山径间，')+encounter.name+'迎面扑来。'}:event;
}
export function settleWild(s,b,result){
  const id=b.enemy.wildId;
  if(!id) return;
  const p=ensureEcology(s).find(x=>x.members.some(m=>m.id===id));
  if(!p) return;
  const day=questDay(s),m=p.members.find(x=>x.id===id);
  const won=result.winner==='player';
  const calm=won && m===leader(p) && inTide(s,p);
  if(calm) p.tide=day;
  if(won && result.choice!=='mercy'){
    if(!b.testMode && !b.mode && !b.selfDestructed && !b.equalTurns && b.enemy.hp<=0 && result.choice==='normal'){
      const bag=s.player.husks??=[];
      if(!bag.some(x=>x.id===id)){
        const note=bag.length>=8?'遗骸已满，本次未收取。':'收取「'+b.enemy.name+'」遗骸，可在世界 · 灵兽炼制尸傀。';
        if(bag.length<8) bag.push({id,name:b.enemy.name,species:p.species,realm:m.realm});
        result.events.push(note);
        result.narrative+=' '+note;
      }
    }
    p.members=p.members.filter(x=>x!==m);
    p.last=day;
    if(result.choice==='plunder') p.food=0;
  }else{
    m.health=clamp(b.enemy.hp/b.enemy.maxHp,.01,1);
    if(won) m.rest=day+7;
  }
  const action=!won?'脱离战斗，余下气血 '+Math.ceil(m.health*100)+'%。':
    result.choice==='mercy'?'获释，隐匿七日。':result.choice==='bond'?'认主离群。':'已被击败，离开兽群。';
  note(s,p,day,b.enemy.name+action+(calm?'兽潮平息。':''));
  result.narrative+=' '+s.ecology.news.at(-1).text;
}

export function matchWild(s,encounter){
  if(!encounter || encounter.spar || encounter.dungeonNode || encounter.wildId || encounter.enemies?.length || encounter.huntTurn!=null) return encounter;
  for(const p of ensureEcology(s)){
    if(p.at!==s.map.currentId) continue;
    const m=p.members.find(x=>label(p,x)===encounter.name);
    if(m) return wildEncounter(s,m.id)||encounter;
  }
  return encounter;
}
