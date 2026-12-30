import {assetActions,settleAsset} from './npc-assets.js';
import {npcRealmOf,npcCombat} from './npcs.js';
import {equipProfile} from './foundation.js';
import {label,leader} from './ecology.js';
import {lineage} from './bestiary.js';
import {questDay} from './quest-progress.js';
import {formatDate} from './time.js';
import {realmTitle} from './stats.js';

function draw(key,max=100){
  let h=2166136261;
  for(const c of key) h=Math.imul(h^c.codePointAt(0),16777619);
  return (h>>>0)%max;
}
const rank=n=>{const r=npcRealmOf(n);return r.realm*13+r.stage;};
const score=(a,b)=>a.destiny?.bonds?.find(x=>x.name===b.name)?.score||0;
const herbal=n=>/医修|药师|丹师|炼丹|灵农/.test(n.identity);
const alchemist=n=>/医修|药师|丹师|炼丹|丹修/.test([n.identity,n.life?.past,n.life?.goal].join(' '));
const masterOf=(a,b)=>a.course.master===b.name;
const paired=(a,b)=>masterOf(a,b)||masterOf(b,a);
const sameSect=(a,b)=>a.faction && a.faction===b.faction;
const append=(list,row,max)=>{list.push(row);if(list.length>max) list.splice(0,list.length-max);};
function init(n,s){
  if(!n.foundation) equipProfile(n,s.ensemble?.seed||s.id);
  if(!n.foundation) return;
  if(!n.course) n.course={herbs:herbal(n)?2:0,pills:0,insight:0,master:'',students:[],allies:[],records:[],wins:0,losses:0};
  return n.course;
}
function canTeach(teacher,student,people){
  if(student.course.master || teacher.course.students.length>=2 || rank(teacher)<rank(student)+3) return false;
  if(teacher.age && student.age && teacher.age<=student.age) return false;
  if(teacher.faction && student.faction && teacher.faction!==student.faction) return false;
  if(score(student,teacher)<0 || (!sameSect(teacher,student)&&score(student,teacher)<1)) return false;
  const seen=new Set([student.name]);
  for(let m=teacher;m;m=people.get(m.course?.master)){
    if(seen.has(m.name)) return false;
    seen.add(m.name);
  }
  return true;
}
function power(n){
  const c=npcCombat(n);
  return c.atk+c.def+c.mAtk+c.spd+(n.course.pet?10:0);
}
function removeAlly(a,b){
  a.course.allies=a.course.allies.filter(x=>x!==b.name);
}
function bankInsight(n,amount){
  n.course.insight=Math.min(12,n.course.insight+amount);
}
export function lifeSummary(n){
  const c=n.course;
  if(!c) return '';
  return [c.master&&'师承 '+c.master,c.students.length&&'弟子 '+c.students.join('、'),
    c.allies.length&&'盟友 '+c.allies.join('、'),c.pet&&'灵兽 '+c.pet.name+'（'+c.pet.rank+'）',
    (c.wins+c.losses)&&'争斗 '+c.wins+' 胜 '+c.losses+' 负'].filter(Boolean).join(' · ');
}
export function publicLives(s){
  const rows=(s.lifeNews||[]).slice(-4);
  return rows.length?'众生行迹（已结算，只写后续。异地须有消息来源，不代主角知情，不重复发放或改写）：'+rows.map(r=>r.date+' '+r.text).join('；'):'';
}

// Resolve each participant at most once per ten-day period. No player inventory or model calls.
export function autonomousDay(s,time,people,packs,remember,connect){
  if(time.day%10) return;
  const day=questDay({time});
  const place=n=>String(n.location||'').split('·').at(-1).trim();
  const list=people.filter(n=>!n.dreamDelay && !/未知|不明|不详/.test(n.realm) && !npcRealmOf(n).mortal && init(n,s));
  const byName=new Map(list.map(n=>[n.name,n]));
  const seed=(s.ensemble?.seed||s.id)+'|'+day+'|';
  const order=list.sort((a,b)=>draw(seed+a.name,100003)-draw(seed+b.name,100003));
  const nodes=new Map((s.map?.nodes||[]).filter(n=>n.discovered!==false).map(n=>[n.name,n]));
  for(const a of order){
    const c=a.course;
    if(c.last>=day) continue;
    c.last=day;
    const loc=place(a),site=nodes.get(loc);
    const nearby=loc?order.filter(b=>b!==a && !(b.course.last>=day) && place(b)===loc):[];
    const roll=draw(seed+a.name+'|事');
    function record(kind,text,b,delta=0){
      const row={date:formatDate(time),day,kind,text,location:loc||'',people:b?[a.name,b.name]:[a.name]};
      if(b){
        b.course.last=day;
        connect(a,b,delta,time,text);
        append(b.course.records,row,24);
      }else remember(a,time,text,'task');
      append(c.records,row,24);
      if(!['采药','服丹','授业','营生','采购'].includes(kind)) append(s.lifeNews??=[],row,30);
    }
    // 无需在线模型也能在旬末使用已收到的装备和功法。
    if(a.assets?.bag.length){
      const view={...s,time};
      const use=assetActions(view,a).find(o=>o.type==='wear'||o.type==='read');
      if(use && settleAsset(view,a,use)){
        record(use.type==='wear'?'换装':'参悟',a.name+use.text+'。');
        continue;
      }
    }
    const mentor=nearby.find(b=>canTeach(b,a,byName));
    if(mentor && roll<65){
      c.master=mentor.name;mentor.course.students.push(a.name);
      record('拜师',a.name+'在'+loc+'向'+mentor.name+'行拜师礼，获准入门。',mentor,2);
      continue;
    }
    const pupil=nearby.find(b=>masterOf(a,b));
    if(pupil && roll<40 && pupil.course.insight<8){
      bankInsight(pupil,4);
      record('授业',a.name+'为'+pupil.name+'拆解行气关窍，助其消化所学。',pupil,1);
      continue;
    }
    const rival=nearby.find(b=>!paired(a,b) && score(a,b)<=-2 && day-(b.course.clash??-90)>=30);
    if(rival && day-(c.clash??-90)>=30 && roll<65){
      const win=power(a)*(90+draw(seed+a.name+'斗',21))>=power(rival)*100?a:rival;
      const lose=win===a?rival:a;
      c.clash=rival.course.clash=day;
      win.course.wins++;lose.course.losses++;
      removeAlly(a,rival);removeAlly(rival,a);
      bankInsight(lose,3);
      record('争斗',a.name+'与'+rival.name+'在'+loc+'因旧怨交手，'+win.name+'占上风，'+lose.name+'退走复盘。',rival,-1);
      continue;
    }
    const ally=nearby.find(b=>score(a,b)>=2 && !paired(a,b) && !c.allies.includes(b.name) && b.course.allies.length<2);
    if(ally && c.allies.length<2 && roll<60){
      c.allies.push(ally.name);ally.course.allies.push(a.name);
      record('结盟',a.name+'与'+ally.name+'在'+loc+'约定结伴寻宝，所得平分。',ally,1);
      continue;
    }
    const pack=packs.find(p=>site && p.at===site.id && p.members.length>=3 && p.tide<=day);
    if(pack && !c.pet && !a.companion && a.foundation.stones>=8 && roll<(/兽|驯/.test(a.identity)?85:18)){
      const m=pack.members.find(x=>x!==leader(pack) && x.rest<=day && x.realm*13+x.stage<=rank(a));
      if(m){
        const name=label(pack,m);
        const kit=lineage({name,species:pack.species});
        c.pet={id:m.id,name,species:pack.species,rank:realmTitle(m),element:kit.element,attack:kit.attack};
        pack.members.splice(pack.members.indexOf(m),1);
        pack.last=day;
        a.foundation.stones-=8;
        record('驯兽',a.name+'在'+loc+'耗费八枚灵石布下契阵，'+name+'认主离群。');
        continue;
      }
    }
    if(c.pills && c.insight<5 && (roll<55 || c.pills>=2)){
      c.pills--;bankInsight(a,6);
      record('服丹',a.name+'服用一枚养气丹，闭目调息。');
      continue;
    }
    if(c.herbs>=2 && a.foundation.stones>=2 && c.pills<3 && alchemist(a)){
      c.herbs-=2;a.foundation.stones-=2;c.pills++;
      record('炼丹',a.name+'以两份灵草、两枚灵石开炉，炼出一枚养气丹。');
      continue;
    }
    const buyer=nearby.find(b=>score(a,b)>=0 && b.foundation.stones>=4 && b.course.herbs<2);
    if(c.herbs && buyer && roll<72){
      a.foundation.stones+=4;buyer.foundation.stones-=4;
      c.herbs--;buyer.course.herbs++;
      record('交易',buyer.name+'以四枚灵石向'+a.name+'购得一份灵草。',buyer,1);
      continue;
    }
    if(!site || a.companion) continue;
    if(!['wilds','ruin','secret'].includes(site.type)){
      if(day-(c.work||-30)<30) continue;
      c.work=day;
      if(herbal(a) && c.herbs<2){
        c.herbs++;
        record('采药',a.name+'在'+loc+'照料药圃，分得一份灵草。');
      }else if(a.foundation.stones>=5 && c.herbs<2 && roll<40){
        a.foundation.stones-=3;c.herbs++;
        record('采购',a.name+'在'+loc+'向药铺买下灵草一份，支出三枚灵石。');
      }else{
        const job=/阵/.test(a.identity)?'检修护阵':/符/.test(a.identity)?'替人绘符':/剑/.test(a.identity)?'巡守山道':'护送行商';
        a.foundation.stones+=2;
        record('营生',a.name+'在'+loc+job+'，得酬两枚灵石。');
      }
      continue;
    }
    const partner=nearby.find(b=>!b.companion && c.allies.includes(b.name) && score(a,b)>0);
    if(roll>=65 && day-(c.treasure||-30)>=30 && (!partner || day-(partner.course.treasure||-30)>=30)){
      const other=nearby.find(b=>!paired(a,b)&&!b.companion&&!c.allies.includes(b.name));
      if(!partner && other && /好斗|孤傲|暴躁/.test(a.personality+other.personality)){
        record('结怨',a.name+'与'+other.name+'都声称先发现灵草，争执之下药根折断。',other,-1);
      }else{
        const share=2+draw(seed+a.name+'宝',5);
        c.treasure=day;
        if(partner) partner.course.treasure=day;
        a.foundation.stones+=share;
        if(partner) partner.foundation.stones+=share;
        const clues=['追着溪中的碎晶找到一处浅矿','从山壁石缝中剥出灵石','循旧路寻到一只遗落的储物袋'];
        const find=clues[draw(seed+a.name+'藏',clues.length)];
        record('寻宝',a.name+(partner?'与'+partner.name:'')+'在'+loc+find+'，'+(partner?'各分得':'得灵石')+share+'枚。',partner,1);
      }
    }else if(c.herbs<6){
      c.herbs++;record('采药',a.name+'在'+loc+'采得一份灵草，留作炼丹。');
    }
  }
}
