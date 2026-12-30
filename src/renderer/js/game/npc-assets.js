import {ITEMS,ITEM_SLOTS} from './stats.js';
import {npcRealmOf,normalizeNpcSkills} from './npcs.js';
import {questDay} from './quest-progress.js';
import {present} from './npc-scene.js';
import {living} from './npc-destiny.js';

function def(s,id){
  if(typeof id!=='string') return null;
  if(Object.hasOwn(s.customItems||{},id)) return s.customItems[id];
  return Object.hasOwn(ITEMS,id)?ITEMS[id]:null;
}
const amount=x=>Number.isSafeInteger(x)&&x>0?x:0;
const slots=['weapon','armor','accessory','treasure'];
const limits={atk:8,def:8,hp:60,agi:3,spirit:30};
const score=d=>Object.entries(d?.bonus||{}).reduce((t,[k,v])=>t+(Number(v)||0)/(['hp','spirit'].includes(k)?8:1),0);

function refreshGear(s,n){
  const a=n.assets;
  a.bonus={};
  for(const [slot,id] of Object.entries(a.worn)){
    const d=def(s,id);
    if(!slots.includes(slot)||!ITEM_SLOTS.includes(slot)||d?.slot!==slot){delete a.worn[slot];continue;}
    for(const [key,max] of Object.entries(limits)){
      const stat=({agi:'spd',spirit:'mp'})[key]||key;
      a.bonus[stat]=(a.bonus[stat]||0)+Math.min(max*(1+npcRealmOf(n).realm),amount(d.bonus?.[key]));
    }
  }
}

// 旧人物沿用原有根基、余额和道途库存。仅新登场人物按身份带少量随身物品。
export function initAssets(s,n,fresh=false){
  const old=n.assets;
  const a=n.assets={bag:[],worn:{...old?.worn},books:[],log:[],coins:amount(old?.coins)};
  if(n.foundation && a.coins){n.foundation.stones+=a.coins;a.coins=0;}
  if(Array.isArray(old?.bag)) for(const r of old.bag){
    if(def(s,r?.id)&&amount(r.qty)) put(n,r.id,r.qty);
  }
  if(Array.isArray(old?.books)) a.books=normalizeNpcSkills(old.books);
  if(Array.isArray(old?.log)) a.log=old.log.filter(x=>typeof x==='string').slice(-10);
  if(Number.isInteger(old?.day)) a.day=old.day;
  if(fresh&&!old&&n.foundation){
    const role=n.identity||'';
    if(/医修|药师|丹师|丹修/.test(role)) put(n,'heal_pill',1);
    else if(/符师|符修/.test(role)) put(n,'talisman',1);
    else if(/商人|掌柜|行商/.test(role)) {put(n,'map_jade',1);put(n,'qi_pill',1);}
    else put(n,'spirit_herb',1);
  }
  refreshGear(s,n);
  return a;
}

export function purse(n){return amount(n.foundation?.stones??n.assets?.coins);}
export function pay(n,delta){
  if(n.foundation) n.foundation.stones=purse(n)+delta;
  else n.assets.coins=purse(n)+delta;
}
export function put(n,id,qty=1){
  const row=n.assets.bag.find(r=>r.id===id);
  if(row) row.qty+=qty;
  else n.assets.bag.push({id,qty});
}
export function take(n,id){
  const row=n.assets.bag.find(r=>r.id===id);
  if(!row?.qty) return false;
  if(!--row.qty) n.assets.bag.splice(n.assets.bag.indexOf(row),1);
  return true;
}
export function recordAsset(s,n,text){
  n.assets.log.push('第'+s.turn+'回合 · '+text);
  n.assets.log=n.assets.log.slice(-10);
}
export function holdings(s,n){
  const a=n.assets||initAssets(s,n);
  return {
    灵石:purse(n),背包:a.bag.map(r=>def(s,r.id)?.name+' ×'+r.qty),
    装备:slots.map(slot=>def(s,a.worn[slot])?.name||n.foundation?.[slot]).filter(Boolean),
    功法:[n.foundation?.art,...a.books.map(x=>x.name)].filter(Boolean),
    炼丹材料:n.course?'灵草'+n.course.herbs+'、养气丹'+n.course.pills:undefined,
    近期收支:a.log.slice(-2)
  };
}
export function assetActions(s,n){
  const a=n.assets||initAssets(s,n);
  const options=[];
  if(!living(n)||npcRealmOf(n).mortal||a.day===questDay(s)) return options;
  for(const {id} of a.bag){
    const d=def(s,id);
    if(!d) continue;
    const slot=d.slot;
    const previous=a.worn[slot]?score(def(s,a.worn[slot])):(['weapon','armor'].includes(slot)?n.foundation?.grade||0:0);
    if(slots.includes(slot)&&score(d)>previous){
      options.push({type:'wear',id,text:'换装「'+d.name+'」'});
    }
    if(d.kind==='manual'&&d.skill?.name&&!d.volumes&&a.books.length<4&&
        ![...a.books,...(n.skills||[])].some(x=>x.name===d.skill.name)){
      options.push({type:'read',id,text:'研读「'+d.name+'」，参悟'+d.skill.name});
    }
    if(id==='spirit_herb'&&n.course&&n.course.herbs<6){
      options.push({type:'herb',id,text:'把一份凝露草收入炼丹药匣'});
    }
  }
  // 只按真实同场、非敌对且买得起的需要生成交易，模型不指定数量和价格。
  if(a.bag.some(r=>r.id==='spirit_herb') && n.location && !n.inferred?.location && !n.sceneAbsentAt){
    const peer=s.npcs.find(b=>b!==n&&living(b)&&b.location===n.location&&!b.inferred?.location&&
      !b.sceneAbsentAt&&present(s,n)===present(s,b)&&b.course&&b.course.herbs<2&&purse(b)>=4&&
      b.assets?.day!==questDay(s)&&!b.assets?.bag.some(r=>r.id==='spirit_herb')&&
      !n.destiny?.bonds?.some(x=>x.name===b.name&&x.score<0));
    if(peer) options.push({type:'sell',id:'spirit_herb',peer,text:'以4灵石将一份凝露草卖给'+peer.name});
  }
  return options.slice(0,12);
}

// 只能执行请求时给出的选项，返回时再核对一次。不得动用玩家的背包。
export function settleAsset(s,n,choice){
  if(!choice||!s.npcs.includes(n)) return '';
  const action=assetActions(s,n).find(x=>x.type===choice.type&&x.id===choice.id&&x.peer===choice.peer);
  if(!action||!take(n,action.id)) return '';
  const {type,id,peer,text}=action,a=n.assets,d=def(s,id);
  if(type==='wear'){
    if(a.worn[d.slot]) put(n,a.worn[d.slot]);
    a.worn[d.slot]=id;
    refreshGear(s,n);
  }else if(type==='read'){
    const power=Math.min(20+10*npcRealmOf(n).realm,amount(d.skill.power)||12);
    a.books.push(...normalizeNpcSkills([{name:d.skill.name,power,type:d.skill.type,element:d.skill.element}]));
  }else if(type==='herb'){
    n.course.herbs++;
  }else if(type==='sell'){
    if(!peer.assets) initAssets(s,peer);
    pay(peer,-4);pay(n,4);put(peer,id);
    peer.assets.day=questDay(s);
    recordAsset(s,peer,'向'+n.name+'购买凝露草，支出4灵石');
  }
  a.day=questDay(s);
  recordAsset(s,n,text);
  return text;
}

// 仅在玩家已经有物品增减时识别明确的当面赠予，不凭正文额外生成第二笔。
export function giftParty(s,story,id,receiving){
  const name=def(s,id)?.name;
  if(!name||!story) return;
  const hits=new Set();
  for(const line of story.replace(/“[^”]*”|「[^」]*」道/g,'').split(/[。！？；，,\n]/)){
    if(!line.includes(name)||/打算|准备|曾经|回忆|若是|假如|并未|没有|未能|拒绝|答应|计划|想要|将会|昨日|明日|原本|倘若/.test(line)) continue;
    for(const n of s.npcs||[]){
      if(!present(s,n)||!line.includes(n.name)||s.npcs.some(other=>other!==n&&other.name.includes(n.name)&&line.includes(other.name))) continue;
      const clause=line.trim().replace(n.name,'乙').replace(s.name,'甲').replace(name,'物');
      const direct=receiving
        ? /^乙(?:又|便|随即)?(?:(?:将|把).{0,10}物.{0,3}(?:递给|交给|赠给|赠予|送给)了?[你我甲]|(?:赠给|赠予|送给|递给|交给)了?[你我甲].{0,10}物)/
        : /^[你我甲](?:又|便|随即)?(?:(?:将|把).{0,10}物.{0,3}(?:递给|交给|赠给|赠予|送给)了?乙|(?:赠给|赠予|送给|递给|交给)了?乙.{0,10}物)/;
      if(direct.test(clause)) hits.add(n);
    }
  }
  if(hits.size===1) return [...hits][0];
}
