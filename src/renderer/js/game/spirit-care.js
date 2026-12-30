import {makeEnemy,REALMS,maxStageOf,realmTitle,staminaOf} from './stats.js';
import {npcRealmOf} from './npcs.js';
import {questDay} from './quest-progress.js';
import {lineage} from './bestiary.js';
import {removeItem,spendStamina,addLog,touch} from './state.js';
import {storyEvent} from './story-events.js';

const limit=(v,max,initial=0)=>Number.isFinite(v)?Math.max(0,Math.min(max,Math.floor(v))):initial;
const traits=['勇猛','温顺','机敏','忠勇'];
export const bonded=b=>b?.kind==='spirit' && b.status==='bonded';
export const need=p=>40+p.stage*6+p.realm*65;
export const atLimit=p=>p.realm===REALMS.length-1 && p.stage===maxStageOf(p.realm);
export const major=p=>p.stage===maxStageOf(p.realm);
export const dailyRate=p=>2+Number(p.temper==='机敏')+Number(p.awake)+Number(p.bond>=60);
export function petStats(b,p=b.care){
  const base=makeEnemy(p.realm,0,1,{name:b.name,beast:b,playerStage:p.stage});
  const factor=(p.awake?1.2:1)*(p.human?1.15:1);
  return {
    hp:Math.round(base.hp*factor),spirit:30+p.realm*30+p.stage*2+(p.awake?15:0),
    atk:Math.round(base.atk*factor*(p.temper==='勇猛'?1.1:1)),
    def:Math.round(base.def*factor),kit:base.lineage
  };
}
export function initPet(b){
  if(!bonded(b)) return;
  const raw=b.care||{};
  const rank=npcRealmOf({realm:b.rank});
  const tier=String(b.rank||'').match(/([一二三四五六七八九1-9])阶/);
  const n=tier?(Number(tier[1])||'零一二三四五六七八九'.indexOf(tier[1])):0;
  const realm=limit(raw.realm,REALMS.length-1,n?Math.min(REALMS.length-1,Math.floor(n/2)):rank.realm);
  const stage=limit(raw.stage,maxStageOf(realm),Math.min(maxStageOf(realm),rank.stage));
  const seed=Array.from((b.species||b.name)+b.name).reduce((a,c)=>a+c.codePointAt(0),0);
  const p=b.care={realm,stage,temper:traits.includes(raw.temper)?raw.temper:traits[seed%4],
    loyalty:limit(raw.loyalty,100,60),bond:limit(raw.bond,100,15),awake:raw.awake===true,
    bolts:limit(raw.bolts,3),passed:raw.passed===true && realm>=3,human:raw.human===true && raw.passed===true && realm>=3,
    fed:limit(raw.fed,1e9),trained:limit(raw.trained,1e9),heart:limit(raw.heart,1e9)};
  // human 是已经渡劫化形的永久能力，form 只是眼下形态。旧档默认延续人形。
  p.form=p.human && raw.form!=='beast'?'human':'beast';
  p.appearance=p.human && typeof raw.appearance==='string'?raw.appearance.slice(0,60):'';
  p.journal=Array.isArray(raw.journal)?raw.journal.filter(e=>e&&typeof e.text==='string'&&typeof e.next==='string').slice(-12):[];
  if(Number.isInteger(raw.run?.turn)) p.run=raw.run;
  const v=petStats(b,p);
  p.hp=limit(raw.hp,v.hp,v.hp);
  p.spirit=limit(raw.spirit,v.spirit,v.spirit);
  p.xp=limit(raw.xp,need(p));
  if(!b.rank || raw.realm!==undefined || n) b.rank=realmTitle(p);
  return p;
}
export function growPets(s,days){
  for(const b of (s.beasts||[]).filter(bonded)){
    const p=b.care||initPet(b),v=petStats(b);
    p.hp=Math.min(v.hp,p.hp+days*Math.ceil(v.hp*.15));
    p.spirit=Math.min(v.spirit,p.spirit+days*Math.ceil(v.spirit*.2));
    p.xp=Math.min(need(p),p.xp+days*dailyRate(p));
  }
}
export function petText(b){
  if(!bonded(b)||!b.care) return '';
  const p=b.care;
  return [realmTitle(p),p.temper,'亲密'+p.bond,'忠诚'+p.loyalty,p.awake?'血脉已醒':'',p.human?'已化形，仍是同一灵兽·当前'+(p.form==='human'?'人形'+(p.appearance?'（'+p.appearance+'）':''):'原形'):p.passed?'已渡劫':'',p.hp?'':'负伤休养',p.journal?.length?'上次经历：'+p.journal.at(-1).text+'；打算：'+p.journal.at(-1).next:''].filter(Boolean).join('·');
}

export function careOptions(s,b){
  if(!bonded(b)) return [];
  const p=b.care||initPet(b),v=petStats(b),today=questDay(s);
  const tired=!p.hp;
  const ready=p.hp>=Math.ceil(v.hp*.8)&&p.spirit>=Math.ceil(v.spirit*.8);
  const opts=[
    ['feed','喂养 · 凝露草×1',p.fed===today?'今日已喂养':''],
    ['train','陪练 · 精力 6',p.trained===today?'今日已陪练':tired?'需先疗伤':staminaOf(s.player)<6?'精力不足':''],
    ['core','炼化 · 一阶妖丹×1',p.xp>=need(p)?'修为已满':''],
    ['heart','抚慰 · 灵石 2',p.heart===today?'今日已抚慰':s.player.stones<2?'灵石不足':'']
  ];
  if(!atLimit(p)) opts.push(['rise',major(p)?'破境':'突破',p.xp<need(p)?'修为未满':!ready?'气血与灵力需八成':major(p)&&p.loyalty<65?'忠诚需65':'']);
  if(!p.awake) opts.push(['awake','血脉觉醒 · 一阶妖丹×1',p.bond<40?'亲密需40':tired?'需先疗伤':'']);
  if(!p.passed){
    const gate=p.realm<3?'需元婴':!p.awake?'须先觉醒':p.bond<70||p.loyalty<80?'亲密70、忠诚80':!p.bolts&&!ready?'气血与灵力需八成':'';
    const canPay=(hp,mp)=>p.hp>Math.ceil(v.hp*hp) && p.spirit>=Math.ceil(v.spirit*mp);
    const title=['洗髓雷','炼魂雷','化形雷'][p.bolts];
    opts.push(['trial',title+' · 硬接',gate||(!canPay(.25,.1)?'气血或灵力不足':'')]);
    if(!gate) opts.push(['ward',title+' · 灵盾',canPay(.1,.25)?'':'气血或灵力不足']);
  }
  if(p.human) opts.push(['form',p.form==='human'?'恢复原形':'化为人形',tired?'需先疗伤':s.battle?.active?'斗法中不能变形':'']);
  if(p.passed&&!p.human) opts.push(['human','化形',p.bond<85?'亲密需85':'']);
  return opts;
}

export function tendPet(s,b,key){
  if(!s.beasts?.includes(b)||!bonded(b)||s.flags?.dead||s.flags?.ascended) return {ok:false,message:'当前无法养成'};
  const row=careOptions(s,b).find(x=>x[0]===key);
  if(!row||row[2]) return {ok:false,message:row?.[2]||'条件未满足'};
  const p=b.care,v=petStats(b),day=questDay(s);
  const token={feed:'spirit_herb',core:'beast_core',awake:'beast_core'}[key];
  if(token&&!removeItem(s,token,1,'灵兽养成',b.name)) return {ok:false,message:token==='spirit_herb'?'缺少凝露草':'缺少一阶妖丹'};
  let msg='';
  switch(key){
    case 'feed':
      p.fed=day;p.hp=Math.min(v.hp,p.hp+Math.ceil(v.hp*.4));p.spirit=v.spirit;
      p.bond+=p.temper==='温顺'?8:6;p.loyalty+=4;msg='食用凝露草，恢复气血和灵力。';break;
    case 'heart':
      s.player.stones-=2;p.heart=day;p.bond+=5;p.loyalty+=6;msg='与你亲近了几分。';break;
    case 'train':
      spendStamina(s,6);p.trained=day;p.bond+=3;p.xp+=18;p.loyalty+=2;msg='随你演练本命招式。';break;
    case 'core':p.xp+=35;msg='炼化妖丹，积累修为。';break;
    case 'rise':
      if(major(p)){p.realm++;p.stage=0;}else p.stage++;
      p.xp=0;b.rank=realmTitle(p);msg='突破至'+b.rank+'。';break;
    case 'awake':
      p.awake=true;msg='觉醒「'+lineage(b).talent+'」，解锁「'+lineage(b).special+'」。';break;
    case 'ward':
    case 'trial':
      p.hp-=Math.ceil(v.hp*(key==='trial'?.25:.1));
      p.spirit-=Math.ceil(v.spirit*(key==='trial'?.1:.25));
      p.bolts++;
      p.passed=p.bolts===3;
      msg=p.passed?'挺过三道化形雷劫，灵台澄明。':'接下第'+p.bolts+'道劫雷。';
      break;
    case 'form':
      p.form=p.form==='human'?'beast':'human';
      msg=p.form==='human'?'化为人形。':'恢复原形。';break;
    case 'human':
      p.human=true;p.form='human';msg='凝成人形，仍保留本名与契约，可与你交谈。';break;
  }
  p.loyalty=Math.min(100,p.loyalty);p.bond=Math.min(100,p.bond);p.xp=Math.min(need(p),p.xp);
  const message=b.name+msg;
  if(['awake','rise','human'].includes(key)||(['trial','ward'].includes(key)&&p.passed)) storyEvent(s,'pet:'+b.id+':'+key,message,{priority:2});
  b.updatedTurn=s.turn;
  addLog(s,'story',message);touch(s);
  return {ok:true,message};
}
