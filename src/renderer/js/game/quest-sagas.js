import { storyEvent } from './story-events.js';
import { plant } from './causality.js';
import { bulletin } from './regional-events.js';
import { weatherOf } from './weather.js';
import { currentMapNode } from './map.js';
import { mapZone, roadRoute } from './journey.js';
import { WORLD_POIS } from './worldmap.js';
import { zoneOf } from './worldstart.js';
import { pending, questDay } from './quest-progress.js';
import { npcAffinity, normalizeAffinity, relationForAffinity } from './npcs.js';
import { addLog, addTimeline, upsertFaction } from './state.js';

export function sagaRewards(a){
  const rewards={stones:a.key==='treasure'?100:35,exp:80,reputation:a.faction?3:0};
  if(a.key==='heirloom') rewards.gift=a.dark?{kind:'artifact',name:'照怨镜'}:{kind:'jade',name:'守真玉简',skillName:'守真诀'};
  if(a.key==='legacy') rewards.gift=a.dark?{kind:'jade',name:'蚀血祖印玉简',skillName:'蚀血封魂诀'}:{kind:'jade',name:'归元祖印玉简',skillName:'归元印诀'};
  if(a.key==='front'){
    rewards.stones+=Math.max(0,a.power||0)*5;
    if(a.member) rewards.contribution=20;
  }
  if(a.key==='mentor') rewards.gift={kind:'jade',name:'松风传道玉简',skillName:'松风化意诀'};
  if(a.key==='bond') rewards.gift={kind:'artifact',name:'双鱼合璧环'};
  if(a.key==='treasure') rewards.gift={kind:'artifact',name:a.steps[0].target.slice(0,10)+'·探星鉴'};
  return rewards;
}

const roads={travel:'抵达',survey:'查探',battle:'迎战',dig:'掘藏'};
const step=(type,target,text=roads[type]+target)=>({type,target,text});
const at=(s,a)=>currentMapNode(s.map)?.name===a.target;
const located=(npc,node)=>String(npc.location||'').split(/\s*·\s*/).includes(node.name);
const live=n=>n && !n.dead && n.status!=='dead';
const limit=n=>Math.min(3,Math.max(-3,n));
const home=(s,a)=>mapZone(s.map)===a.zone?s.map:s.regions?.[a.zone];
const today=s=>questDay(s);
const mission=(key,title,desc,steps,extra={})=>({key,title,desc,steps,...extra});
const record=(s,text)=>{
  addLog(s,'world',text);
  addTimeline(s,{kind:'world',title:'九州榜易卷',text});
};

// 各区独立开榜。离开本区后只结算已经发布的委托。
export function openFront(s){
  const m=s?.map;
  if(!m?.nodes?.length || !s.time || m.front) return;
  const places=m.nodes.filter(n=>n.discovered!==false && n.status!=='ruined');
  const sects=places.filter(n=>n.type==='sect');
  const source=sects[0]||places.find(n=>n.type==='town')||currentMapNode(m);
  if(!source) return;
  const target=places.find(n=>n!==source && n.type==='wilds' && roadRoute(m,n,{travel:1})) || source;
  const rival=(s.npcs||[]).find(n=>live(n)&&!n.companion&&n.location && places.some(p=>located(n,p)) && npcAffinity(n)>=0);
  m.front={start:today(s),issuer:source.name,opponent:sects[1]?.name||'山外劫修',target:target.name,
    rival:rival?.name||'',sect:source.type==='sect',status:'open'};
}

function resolveFront(s,map,won,actor){
  const f=map.front;
  if(!f || ['saved','lost'].includes(f.status)) return;
  f.status=won?'saved':'lost';
  map.order=limit((map.order||0)+(won?1:-1));
  const power=map.sectPower??={};
  for(const [name,sign] of [[f.issuer,1],[f.opponent,-1]]){
    if(f.sect || name!==f.issuer) power[name]=limit((Number(power[name])||0)+sign*(won?1:-1));
  }
  f.result=won?actor+'守住'+f.target+'，'+f.issuer+'声势渐盛。':f.target+'失守，'+f.opponent+'占据要道。';
  storyEvent(s,'front:'+f.issuer,f.result);
  record(s,f.result);
}

export function tickFronts(s){
  for(const m of [s.map,...Object.values(s.regions||{})]){
    const f=m?.front;
    if(!f) continue;
    const age=today(s)-f.start;
    let npc=s.npcs?.find(n=>n.name===f.rival);
    if(f.status==='open' && !f.rival){
      npc=s.npcs?.find(n=>live(n)&&!n.companion&&m.nodes.some(p=>p.discovered!==false && located(n,p)));
      f.rival=npc?.name||'';
    }
    if(age>=5 && f.status==='open' && live(npc) && !npc.companion){
      f.status='taken';
      record(s,f.rival+'抢先揭下'+f.issuer+'的守境令。');
    }
    if(age>=12 && f.status==='taken' && live(npc) && !npc.companion) resolveFront(s,m,true,f.rival);
    if(age>=30){
      resolveFront(s,m,false,'');
      delete m.front;
    }
  }
  openFront(s);
}

export function frontText(s){
  const m=s.map,f=m?.front;
  if(!f) return '';
  const age=today(s)-f.start;
  const news=f.result || (f.status==='taken'?f.rival+'已揭榜，正在守境':f.status==='player'?'你已揭榜':
    f.rival && age<5?f.rival+'将在'+(5-age)+'日后揭榜':'尚无人揭榜');
  return f.issuer+'对阵'+f.opponent+' · '+news+' · '+(30-age)+'日后换榜。治安 '+(m.order||0)+
    (f.sect?' · '+f.issuer+'声势 '+(m.sectPower?.[f.issuer]||0):'');
}

export function sagaOffers(s){
  if(!s.map || !s.time || s.flags.dead || s.flags.ascended) return [];
  const m=s.map,f=m.front,zone=mapZone(m),stories=s.chronicles||{};
  const list=[];
  const here=currentMapNode(m);
  if(!here) return [];
  const known=m.nodes.filter(n=>n.discovered!==false && n.status!=='ruined');
  const other=known.find(n=>n!==here && roadRoute(m,n,{travel:1})) || here;
  const b=s.biography;
  const world=s.birthWorld;
  if(world?.result && !world.ending && zone===b.zone){
    const steps=world.prevailed?[step('dig',b.home,'在'+b.home+'开封家门分得的宝匣')]:
      [step('battle',b.home,'在'+b.home+'击退趁乱劫掠的修士')];
    list.push(mission('familyFate','家门余波',world.result+steps[0].text+'，决定如何处置这笔资财。',steps,{enemy:'趁乱劫修'}));
  }
  if(b?.quest && zone===b.zone && !stories.oldDebt && !s.quests.some(q=>q.arc?.key==='oldDebt' && pending(q))){
    if(b.source==='ai'){
      list.push(mission('oldDebt',b.quest,b.story+' 线索与'+b.contact+'有关。',
        [step('battle',b.site,'在'+b.site+'迎战'+b.enemy)],{enemy:b.enemy,npc:b.contact,past:b.past}));
    }else list.push(mission('oldDebt',b.quest,b.story+' 线索与'+b.contact+'有关。先回'+b.home+'，再返'+b.site+'迎战。',
      [step('travel',b.home,'走访'+b.home+'的旧宅'),step('battle',b.site,'返回'+b.site+'，击退'+b.enemy)],
      {enemy:b.enemy,npc:b.contact,past:b.past}));
  }
  if(b && zone===b.zone && stories.oldDebt?.unlock && !stories.heirloom){
    list.push(mission('heirloom','经年故物',stories.oldDebt.ending+'。约定满一年后，在'+b.home+'接取家门留下的信物。',
      [step('wait','','等候故人来信'),step('travel',b.home,'回到'+b.home+'取信物')],
      {unlock:stories.oldDebt.unlock,dark:stories.oldDebt.choice==='dark'}));
  }
  if(!stories.origin && known.some(n=>n.exploration?.scanned)){
    list.push(mission('origin','残谱寻亲','探查时拾得半枚家印。循印访故地，决定将家传心法交还族人，还是炼作血契。',
      [step('travel',other.name),step('battle',other.name,'击退夺印人')],{enemy:'夺印人',days:60}));
  }
  if(stories.origin?.failed && !stories.remedy) list.push(mission('remedy','失印余波','家印已失，救出知情的族老，仍有机会找回传承。',
    [step('battle',here.name,'解救族老')],{enemy:'守牢邪修'}));
  if(stories.legacyDay && !stories.legacy) list.push(mission('legacy','百年之约','家印封存百年，待时机成熟后破阵取回祖传道法。可先推进其他任务。',
    [step('wait','', '静候封印消散'),step('battle',stories.shrine,'破除守印傀儡')],{enemy:'守印傀儡',unlock:stories.legacyDay,dark:(stories.remedy||stories.origin)?.choice==='dark'}));
  for(const npc of (s.npcs||[]).filter(live)){
    const role=/道侣|爱慕/.test(npc.relationship)?'bond':/师父|师尊|恩师|弟子/.test(npc.relationship)?'mentor':
      npcAffinity(npc)<=-60 || /仇敌/.test(npc.relationship)?'enemy':'';
    if(!role || stories[role] || list.some(l=>l.key===role)) continue;
    const label={bond:'同心劫',mentor:'师门试心',enemy:'宿怨难消'}[role];
    list.push(mission(role,label+' · '+npc.name,npc.name+'的旧事牵出一名拦路修士。战后可决定这段因果的去向。',
      [step('travel',other.name),step('battle',other.name,'击退拦路修士')],{npc:npc.name,enemy:'拦路修士'}));
  }
  const issuer=(s.npcs||[]).find(n=>live(n) && located(n,here) && !n.companion && npcAffinity(n)>=10 && n.name!==f?.rival);
  if(issuer && other!==here) list.push(mission('letter',issuer.name+' · 家书托付',issuer.name+'托你送信至'+other.name+'，再回到'+here.name+'复命。',
    [step('travel',other.name,'送信至'+other.name),step('travel',here.name,'返回'+here.name+'报平安')],{poster:issuer.name,days:45}));
  if(f?.status==='open'){
    list.push(mission('front','守境令 · '+f.issuer,f.issuer+'请你守住'+f.target+'。失守会降低治安，增加本区赶路风险。',
      [step('battle',f.target,'击退'+f.opponent+'先锋')],{enemy:f.opponent+'先锋',days:30+f.start-today(s),faction:f.sect?f.issuer:'',issuer:f.issuer,member:s.player.sect?.name===f.issuer,power:m.sectPower?.[f.issuer]||0}));
  }
  for(const {node,event} of bulletin(s)){
    if(!event.action || node.danger>s.player.realm+3 || list.some(l=>l.key===event.kind)) continue;
    const trip=roadRoute(m,node,weatherOf(s));
    if(!trip || trip.days>=event.remaining || s.quests.some(q=>pending(q)&&q.objectives.some(o=>o.type==='resolve'&&o.target===node.name))) continue;
    list.push(mission(event.kind,event.title+' · '+node.name,'在当地山川志选择「'+event.action+'」。'+event.effect+'。完成后回榜复命。',
      [step('resolve',node.name,event.action+' · '+node.name)],{eventKey:event.key,days:event.remaining}));
  }
  const secret=known.find(n=>['secret','ruin'].includes(n.type)&&roadRoute(m,n,{travel:1}));
  if(secret) list.push(mission('rift','秘境开门 · '+secret.name,'从此地进入秘境，通关后回报。每轮榜期仅可接取一次。',
    [step('dungeon',secret.name,'通关'+secret.name+'秘境')],{days:30}));
  const remote=WORLD_POIS.filter(p=>zoneOf(p)!==zone && !m.nodes.some(n=>n.name===p.name) &&
    (!s.regions?.[zoneOf(p)] || s.regions[zoneOf(p)].nodes.some(n=>n.name===p.name && n.discovered!==false)));
  const kinds=['escort','treasure','pursuit'];
  for(const [i,key] of kinds.entries()){
    const dest=remote[(Math.floor((f?.start||1)/30)*3+i*17)%remote.length]?.name;
    if(!dest) continue;
    const label=['护送商队','异域寻宝','跨境追凶'][i];
    const action=['护送商队击退截道者','按残图开启宝匣','追捕潜逃劫修'][i];
    list.push(mission(key,label+' · '+dest,'跨区前往'+dest+'，'+action+'。途中费用自理。',
      [step('travel',dest),step(i===1?'dig':'battle',dest,action)],{enemy:i===0?'截道者':'潜逃劫修',days:90}));
  }
  return list.filter(l=>!s.quests.some(q=>q.arc?.key===l.key && (pending(q) ||
    (q.arc.zone===zone && (l.eventKey?l.eventKey===q.arc.eventKey:q.arc.cycle===f?.start))))).map(l=>({...l,zone,cycle:f?.start}));
}

export function checkStage(s,q){
  const a=q.arc;
  const goal=a.steps[a.index];
  const passed=goal && (goal.type==='travel' && at(s,goal) || goal.type==='wait' && today(s)>=a.unlock ||
    goal.type==='resolve' && home(s,a)?.nodes.find(n=>n.name===goal.target)?.exploration?.resolvedEvent===a.eventKey ||
    goal.type==='dungeon' && (s.flags.dungeonClears||0)>a.clears && s.flags.lastDungeonSite===goal.target);
  if(passed) a.index++;
  q.objectives.forEach((o,i)=>o.done=i<a.index);
  q.status=a.index===a.steps.length?'ready':'active';
  q.note=goal?.type==='wait'&&!passed?'封印尚余 '+(a.unlock-today(s))+' 日':'第 '+Math.min(a.index+1,a.steps.length)+' 环 / '+a.steps.length;
}

export function sagaChoices(s,q){
  const a=q.arc,goal=a.steps[a.index];
  if(goal){
    if(!at(s,goal)) return [];
    if(goal.type==='battle') return [['fight','迎战'+a.enemy]];
    if(goal.type==='dig') return [['dig','循图开匣']];
    return [];
  }
  if(a.key==='familyFate') return [['restore','资助家门 · 家门声望 +12'],['keep','留作盘缠 · 灵石 +60，家门声望 −5']];
  if(a.key==='oldDebt'){
    const branches={rescue:['归还竹哨，守住旧约','售出竹哨，独吞酬金'],rival:['公开原页，化解旧怨','扣下原页，以怨报怨'],seal:['印记证实你是守谱一脉后人，交还族谱，认祖归宗','印记证实你是守谱一脉后人，带走族谱，隐姓埋名']};
    const [light,dark]=a.past==='ai'?[s.biography.light,s.biography.dark]:branches[a.past];
    return [['light',light+' · 声望 +5'],['dark',dark+' · 声望 −5，灵石 +60']];
  }
  if(['origin','remedy','mentor','bond','enemy'].includes(a.key)){
    const labels={origin:['归还家印','炼成血契'],remedy:['护送族老','索取禁术'],mentor:['敬奉师门','自立门户'],bond:['同守誓约','斩断情缘'],enemy:['化解旧怨','以怨报怨']};
    const [good,evil]=labels[a.key];
    return [['light',good+' · 善缘，声望 +5'],['dark',evil+' · 魔因，声望 −5，灵石 +60']];
  }
  return [['finish','了结差事']];
}

export function closeSaga(s,q,choice){
  const a=q.arc,m=home(s,a);
  const won=q.status==='done';
  const history=s.chronicles??={};
  if(a.key==='front' && m?.front?.start===a.cycle) resolveFront(s,m,won,s.name);
  if(['origin','remedy','legacy','mentor','bond','enemy'].includes(a.key)){
    history[a.key]={failed:!won,choice};
    if(won && ['origin','remedy'].includes(a.key)){
      history.legacyDay=today(s)+36000;
      history.shrine=currentMapNode(s.map).name;
    }
  }
  if(a.key==='heirloom' && won) history.heirloom=true;
  if(!won){
    q.feedback=a.key==='origin'?'家印失落，族老被囚。「失印余波」已开启。':'此行未果。';
    addLog(s,'quest',q.feedback);
    return;
  }
  const dark=choice==='dark';
  if(a.key==='familyFate'){
    const restore=choice==='restore';
    if(!restore) s.player.stones+=60;
    upsertFaction(s,{name:s.biography.clan,type:'clan',reputation:restore?12:-5});
    q.feedback=s.birthWorld.ending=restore?'资财送回家门，家门声望 +12。':'留下盘缠，灵石 +60，家门声望 −5。';
    s.player.karma.push(q.title+' · '+q.feedback);
  } else if(['dark','light'].includes(choice)){
    const sign=dark?-1:1;
    history.path=(history.path||0)+sign;
    if(dark) s.player.stones+=60;
    s.player.reputation=Math.max(-999,Math.min(999,s.player.reputation+5*sign));
    const npc=s.npcs.find(n=>n.name===a.npc);
    if(npc){
      npc.affinity=normalizeAffinity(npcAffinity(npc)+sign*20);
      if((a.key==='enemy'||a.past==='rival') && !dark) npc.affinity=Math.max(0,npc.affinity);
      if((dark && a.key!=='oldDebt') || a.key==='enemy'||a.past==='rival') npc.relationship=relationForAffinity(npc.affinity,'陌生');
    }
    q.feedback=sagaChoices(s,q).find(([id])=>id===choice)[1];
    if(a.key==='oldDebt'){
      const b=s.biography;
      history.oldDebt={choice,ending:q.feedback.split(' · ')[0],unlock:today(s)+360};
      const change=b.source==='ai'||b.vow==='study'||s.player.traits?.includes('no_emotion')?0:(b.vow==='vengeance'?-1:1)*sign;
      s.player.heartDemon=Math.max(0,Math.min(100,s.player.heartDemon-change*3));
      upsertFaction(s,{name:b.clan,type:'clan',reputation:5*sign});
      q.feedback+=' · '+(change>0?'践诺，心魔减轻':change<0?'违愿，心魔加重':'旧事已明')+' · 九州榜开启「经年故物」';
    }
    plant(s,choice,q.title+' · '+q.feedback.split(' · ')[0]);
    s.player.karma.push(q.title+' · '+q.feedback);
  } else q.feedback='功成 · '+q.title;
  if(a.poster){
    const npc=s.npcs.find(n=>n.name===a.poster);
    if(live(npc)){
      npc.affinity=normalizeAffinity(npcAffinity(npc)+4);
      q.feedback+=' · '+a.poster+'收信致谢，好感提升';
    }
  }
  if(m){
    m.merit=(m.merit||0)+2;
    const ally=m.nodes.find(n=>n.id===m.allyId);
    if(ally && ally.name!==q.faction) upsertFaction(s,{name:ally.name,type:'sect',reputation:2});
  }
  q.feedback+=' · 委托地区功绩 +2';
  addTimeline(s,{kind:'quest',title:q.title,text:q.feedback});
  addLog(s,'quest',q.feedback);
}

