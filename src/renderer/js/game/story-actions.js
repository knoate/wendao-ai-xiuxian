import {factionContext} from './faction-book.js';
import {voiceRules} from './narration.js';
import {npcAtPlayerLocation,toggleCompanion,learnFromNpc} from './npc-actions.js';
import {societyRules} from './ensemble.js';
import {meetWanderer,acceptSaga, questAction, travelTo, useItem, inventoryList, enterMapPlace} from './state.js';
import {pending,tracked,questDestination} from './quest-progress.js';
import {sagaOffers,sagaChoices} from './quest-sagas.js';
import {storyDestination,planTrip} from './journey.js';
import {currentMapNode} from './map.js';
import {startClosedCultivation} from './cave-actions.js';
import {exploreSite} from './exploration.js';
import {activeEvent} from './regional-events.js';
import {meditateRest} from './location-actions.js';
import {intervene,forecast} from './tempest.js';
import {living} from './npc-destiny.js';
import {realmTitle} from './stats.js';
import {eventContext} from './story-events.js';

const fail=message=>({ok:false,message});
const action=(kind,run,confirm='')=>({kind,run,confirm});
const blocked=message=>action('blocked',()=>fail(message));
const unquote=s=>s.replace(/^[「《“]|[」》”]$/g,'');
const label=q=>q.title.replace(/\s/g,'');
const familyKey='familyFate';

function number(text){
  if(/^\d+$/.test(text)) return Number(text);
  const digit=c=>'零一二三四五六七八九'.indexOf(c);
  text=text.replace('两','二');
  if(text.length===1 && text!=='十') return digit(text);
  const m=text.match(/^([一二三四五六七八九]?)十([一二三四五六七八九]?)$/);
  return m?(m[1]?digit(m[1]):1)*10+(m[2]?digit(m[2]):0):0;
}

function retreat(s,days){
  if(!s.cave?.owned) return fail('尚无洞府，无法闭关。可先尝试「就地吐纳」。');
  if(s.player.stones<days) return fail('闭关需 '+days+' 枚灵石，现有灵石不足。');
  const notes=[];
  let elapsed=0;
  while(elapsed<days){
    const r=startClosedCultivation(s,Math.min(30,days-elapsed));
    if(!r.ok){
      if(!elapsed) return r;
      notes.push(r.message);
      break;
    }
    elapsed+=r.days;
    notes.push(...r.messages.slice(1).filter(t=>!t.startsWith('天地风云')));
    if(s.flags.dead || s.flags.ascended) break;
  }
  return {ok:true,message:'在'+s.cave.name+'闭关 '+elapsed+' 日，聚灵阵耗去 '+elapsed+' 枚灵石。'+notes.join(' ')};
}

function familyJourney(state,mode,defend){
  const b=state.biography;
  if(!b) return null;
  if(!state.birthWorld?.result){
    if(defend) return null;
    const patron=state.birthWorld?.side;
    const view=forecast(state);
    const aid=view?.actions.find(a=>a.id===String(patron));
    if(aid) return action('world',s=>intervene(s,s.tempest.round,aid.id),
      '家门仰仗'+view.r.sides[patron]+'。要花费 '+aid.cost+' 枚灵石驰援该宗门吗？本轮不能改选。');
    const debt=sagaOffers(state).find(a=>a.key==='oldDebt');
    if(debt) return action('accept',s=>acceptSaga(s,debt),'接下「'+debt.title+'」，追查家门旧事？');
    return blocked('眼下暂无新的家门委托，可在任务簿查看已有线索。');
  }
  const current=state.quests.find(q=>pending(q)&&q.arc?.key===familyKey);
  const offer=sagaOffers(state).find(a=>a.key===familyKey);
  if(!current && !offer) return blocked(state.birthWorld.ending?'家门余波已了结。':'请先回到'+b.zone+'，再接取家门余波。');
  if(defend && state.birthWorld.prevailed) return blocked('家中并无劫修，等你回去开匣。');
  const here=currentMapNode(state.map).name===b.home;
  const dest=storyDestination(state,b.home);
  if(!here){
    const plan=dest && planTrip(state,dest,mode);
    if(!plan?.ok) return blocked(plan?.message||'尚未找到回乡的路。');
  }
  return action('family',s=>{
    const accepted=current?{ok:true,quest:current}:acceptSaga(s,offer);
    if(!accepted.ok) return accepted;
    const journey=here?{ok:true,message:'你已在'+b.home+'。'}:travelTo(s,dest,mode);
    if(!journey.ok) return journey;
    const prefix=(current?'':'你接下了「家门余波」。')+journey.message;
    if(journey.event?.encounter || s.flags.dead) return {...journey,message:prefix};
    if(!defend) return {...journey,message:prefix+(s.birthWorld.prevailed?'旧宅里还有一只宝匣待开。':'趁乱劫掠的修士还在此地。')};
    const battle=questAction(s,accepted.quest.id,'fight');
    return {...journey,message:prefix+(battle.message||''),encounter:battle.encounter};
  });
}

function combat(s,target){
  const missions=s.quests.filter(q=>pending(q)&&q.arc?.steps[q.arc.index]?.type==='battle');
  const pronoun=/^(?:他|她|它|对方|敌人|拦路人)?$/.test(target);
  const matches=missions.filter(q=>pronoun?questDestination(s,q)===currentMapNode(s.map).name:
    q.arc.enemy===target || q.arc.steps[q.arc.index].text===('击退'+target));
  if(matches.length>1) return blocked('此地有多场交锋，请写明要迎战谁。');
  if(matches.length){
    const q=matches[0];
    if(!sagaChoices(s,q).some(([key])=>key==='fight')) return blocked('请先前往'+questDestination(s,q)+'再迎战。');
    return action('fight',state=>questAction(state,q.id,'fight'));
  }
  const local=s.npcs.filter(n=>living(n)&&!n.companion&&n.location?.split(' · ').includes(currentMapNode(s.map).name));
  const enemies=local.filter(n=>pronoun?n.affinity<=-60:n.name===target);
  if(enemies.length===1){
    if(s.player.hp<=1) return blocked('气血不足，先服药或调息。');
    const n=enemies[0];
    return action('fight',()=>({ok:true,encounter:{name:n.name,realm:n.realm,desc:'你向'+n.name+'发起挑战。'}}),
      '向'+n.name+'发起斗法？');
  }
  if((pronoun && local.length) || enemies.length>1) return blocked('无法确定交手对象，请写明对方姓名。');
  // 未登记的剧情对手依旧走原有 AI 遭遇协议。
  return null;
}

// 只拦截完整的肯定行动。假设、对白、询问和未匹配的剧情继续交给原叙事管线。
export function planStoryAction(s,raw){
  const text=String(raw).trim().replace(/[。！!]+$/,'').replace(/^我(?:决定|要|选择)?/,'').replace(/[ \t]/g,'');
  if(!text || /[?？\n]|^(?:若|如果|想|打算|不|假如|能否|是否)/.test(text)) return null;
  const here=currentMapNode(s.map);
  const active=s.quests.filter(pending);
  let m=text.match(/^(?:服下|服用|吃下|吞下|吞服)(?:一[枚颗粒])?([^，。；、]{1,32})$/);
  if(m){
    const name=unquote(m[1]);
    const items=inventoryList(s).filter(i=>i.name===name && i.qty>0);
    if(!items.length) return /[丹丸散药液]$/.test(name)?blocked('行囊里没有「'+name+'」。'):null;
    if(items.length!==1 || items[0].kind!=='consumable'||items[0].type==='sell') return blocked('无法直接服用，请核对行囊中的物品。');
    return action('pill',state=>useItem(state,items[0].id));
  }
  m=text.match(/^(?:回洞府)?闭关(?:修炼)?([零一二两三四五六七八九十\d]+)(天|日|个月|月|年)$/);
  if(m){
    const days=number(m[1])*(m[2]==='年'?360:m[2].endsWith('月')?30:1);
    if(days<1 || days>360) return blocked('请指定一日至一年的闭关时长。');
    return action('retreat',state=>retreat(state,days),days>=30 && s.cave?.owned && s.player.stones>=days?
      '闭关最多 '+days+' 日，每日耗一枚灵石，按每三十日分段修炼。期间世界照常变化，限期委托可能到期。':'');
  }
  if(/^(?:就地|原地)?(?:打坐调息|调息|打坐休息)$/.test(text)) return action('rest',meditateRest);
  if(/^(?:就地|原地|打坐|灵脉)?吐纳(?:修炼)?$/.test(text)) return action('breath',state=>exploreSite(state,'breath'));
  if(['神识探查','探查四周','以神识探查四周','探查'+here.name,'在舆图施展神识，探查'+here.name].includes(text)) return action('scan',state=>exploreSite(state,'scan'));
  const regional=activeEvent(s,here);
  if(['采药','采矿'].includes(text) && (text==='采矿')===/矿/.test(here.name)) return action('gather',state=>exploreSite(state,'gather'));
  if(regional?.action && [regional.action,regional.action+'·'+here.name].includes(text)) return action('site',state=>exploreSite(state,regional.key));
  const visitName=text.match(/^(?:前去)?(?:结识|拜访|拜会)(.{1,12})$/)?.[1];
  if(visitName && s.ensemble?.strangers.some(n=>n.name===visitName)) return action('visit',state=>meetWanderer(state,visitName));
  const invite=text.match(/^(?:邀请(.{1,18})同行|请(.{1,18})离队|向(.{1,18})请教修行)$/);
  if(invite){
    const name=invite[1]||invite[2]||invite[3];
    const n=s.npcs.find(n=>n.name===name);
    if(!n) return null;
    if(!living(n)) return blocked(name+'已故。');
    if(!n.companion && (!n.location || !npcAtPlayerLocation(s,n))) return blocked(name+'不在此地。');
    if(invite[3]) return action('learn',state=>learnFromNpc(state,n));
    if(!!invite[1]===!!n.companion) return blocked(n.companion?'已在同行。':'此人没有同行。');
    return action('companion',state=>toggleCompanion(state,n));
  }
  const stance=forecast(s)?.actions.find(a=>['0','1','aid','claim','scout','supply'].includes(a.id)&&a.label.replace(/\s/g,'')===text);
  if(stance) return action('world',state=>intervene(state,state.tempest.round,stance.id),stance.label+'。'+stance.hint+(stance.cost?'，消耗 '+stance.cost+' 枚灵石。':''));
  const family=text.match(/^(?:(?:返回|回到|赶回)([^，,]+)[，,])?(?:帮助|支援|援助)家族(击退(?:那些)?(?:趁火打劫的修士|趁乱劫修|劫修))?$/);
  if(family && (!family[1]||family[1]===s.biography?.home && s.birthWorld?.result)) return familyJourney(s,'foot',!!family[2]);
  m=text.match(/^(?:接下|接取|揭下|领取)(?:这份|这个|这项)?(?:委托|任务|悬赏)?(.{0,45})$/);
  if(m){
    const name=unquote(m[1]);
    const offers=sagaOffers(s);
    const found=offers.filter(o=>!name || label(o)===name);
    if(!name && !/委托|任务|悬赏/.test(text)) return null;
    if(!name && found.length!==1){
      const mentioned=offers.filter(o=>s.history?.at(-1)?.content?.includes(o.title));
      if(mentioned.length===1) return action('accept',state=>acceptSaga(state,mentioned[0]),'接下「'+mentioned[0].title+'」？');
      return {...blocked(offers.length?'有多份委托，请选定要接的那一份。':'当前九州榜没有可接的委托。'),options:offers.slice(0,5).map(o=>'接下「'+o.title+'」')};
    }
    if(!found.length && name && s.quests.some(q=>label(q)===name)) return blocked('任务簿已有「'+name+'」，无需再接。');
    if(found.length===1) return action('accept',state=>acceptSaga(state,found[0]));
    if(found.length>1) return blocked('有同名委托，请在九州榜确认。');
    if(/任务|委托|「|《/.test(text)) return blocked('当前九州榜没有这份委托。');
  }
  m=text.match(/^(?:交付|提交|完成)(?:任务|委托)?(.{0,45})$/);
  if(m){
    const selected=m[1]?active.filter(q=>label(q)===unquote(m[1])):[tracked(s)].filter(Boolean);
    if(selected.length>1) return blocked('有多份同名委托，请在任务簿中确认。');
    if(!selected.length && m[1] && s.quests.some(q=>label(q)===unquote(m[1]))) return blocked('这份委托已经结束。');
    if(selected.length===1){
      const q=selected[0];
      if(q.arc && !sagaChoices(s,q).some(([k])=>k==='finish')) return blocked('尚有未办之事或待选结局，请先完成当前一环。');
      return action('deliver',state=>questAction(state,q.id,q.arc?'finish':'deliver'));
    }
  }
  const options=active.flatMap(q=>q.arc?sagaChoices(s,q).map(([key,title])=>({q,key,title:title.split(' · ')[0]})):[]);
  const choices=options.filter(o=>text===o.title || o.key==='dig' && /^(?:开匣|开启宝匣|打开宝匣)$/.test(text));
  if(choices.length>1) return blocked('有多份委托可执行这个行动，请在任务簿中选择。');
  if(choices.length===1){
    const {q,key,title}=choices[0];
    return action(key,state=>questAction(state,q.id,key),['restore','keep','light','dark'].includes(key)?'「'+q.title+'」选择'+title+'后，另一条路将关闭。':'');
  }
  m=text.match(/^(?:(?:拔剑|出剑|挥剑|持剑)?(?:向|朝|对)(.{1,24}?)(?:攻去|出手|动手|发起挑战)|(?:迎战|挑战|攻击|击退|拔剑攻击)([^，。；]{0,24}))$/);
  if(m) return combat(s,m[1]||m[2]);
  const visit=here.places?.find(p=>text==='进入'+p.name || text==='进入'+here.name+'·'+p.name);
  if(visit) return action('visit',state=>enterMapPlace(state,visit.id));
  const route=active.find(q=>q.arc?.steps[q.arc.index]?.type==='travel' && q.arc.steps[q.arc.index].text.replace(/\s/g,'')===text);
  m=text.match(/^(?:立即|即刻)?(?:动身)?(御剑|徒步|步行|骑乘灵兽|乘坐飞舟|乘飞舟|瞬移|传送阵)?(?:飞往|前往|赶往|去往|返回|回到|赶回|前去|去|抵达|到达)([^，。；、]{1,35})$/);
  if(m||route){
    const target=route?questDestination(s,route):unquote(m[2]);
    const dest=storyDestination(s,target);
    if(!dest) return null;
    const mode=({御剑:'sword',骑乘灵兽:'mount',乘坐飞舟:'ship',乘飞舟:'ship',瞬移:'blink',传送阵:'gate'})[m?.[1]]||'foot';
    return {...action('travel',state=>travelTo(state,dest,mode)),dest,mode};
  }
  return null;
}

export function performStoryAction(s,plan){
  if(s.flags.dead || s.flags.ascended || s.battle?.active) return fail('此刻不能执行该行动。');
  const result=plan.run(s);
  if(!result.ok) return result;
  const encounter=result.encounter||result.event?.encounter;
  const facts=[result.message,result.event?.text,encounter?'即将迎战'+encounter.name+'，尚未交手。':''].filter(Boolean).join(' ');
  return {...result,encounter,facts};
}

export function ruleChoices(s){
  const q=tracked(s);
  const choices=[];
  if(s.birthWorld?.result && !s.birthWorld.ending && !s.quests.some(t=>t.arc?.key===familyKey && pending(t)) &&
      sagaOffers(s).some(o=>o.key===familyKey)) choices.push('接下「家门余波」');
  if(q){
    const dest=questDestination(s,q);
    if(dest && dest!==currentMapNode(s.map).name && storyDestination(s,dest)) choices.push('前往'+dest);
    if(q.arc){
      for(const [,text] of sagaChoices(s,q)) choices.push(text.split(' · ')[0]);
      const regional=activeEvent(s,currentMapNode(s.map));
      if(q.arc.eventKey && regional?.key===q.arc.eventKey && regional.action) choices.push(regional.action);
    }else if(q.status==='ready') choices.push('交付任务');
    else if(q.objectives?.some(o=>!o.done && o.type==='explore' && o.target===currentMapNode(s.map).name)) choices.push('神识探查');
  }
  return [...new Set(choices)].slice(0,4);
}

// 本地短叙事保留规则回执；遇敌时只落到交手前。
export function localActionProse(s,kind,result){
  if(s.flags.dead || s.flags.ascended) return result.facts;
  if(result.encounter) return '你屏住呼吸，紧盯着眼前的'+result.encounter.name+'。一场交锋已避无可避。';
  if(kind==='accept') return '你揭下写着「'+result.quest.title+'」的榜文。'+result.quest.desc;
  if(kind==='travel' && !result.event) return '一路行至'+s.location+'。'+(currentMapNode(s.map).desc||'你停步辨认四周的道路。');
  if(kind==='retreat') return '你缓缓收功，推开'+s.cave.name+'的门。门外天光落在衣袖上，恍如隔世。';
  if(kind==='pill') return '丹药入口即化。你定下心神，细察药力在经脉间的走向。';
  return result.facts;
}

export function actionMessages(s,input,result,batch,narration){
  return [{role:'system',content:'将已结算的行动写成一段约百字的仙侠正文。延续前文的人称和文风。只描写这次行动、环境和切身感受，保留事实，不罗列数值，不续写下一步，不添加对话、人物、物品、路程或战果，不输出选项、标签或状态块。'+societyRules+voiceRules(narration,s.name)+'\n'+eventContext(batch)},
    {role:'user',content:JSON.stringify({势力志:factionContext(s,input),前文:s.history.at(-1)?.content.slice(-350),行动:input,结果:result.facts,所在:s.location,境界:realmTitle(s.player)})}];
}

export function actionProse(raw){
  const text=String(raw||'').trim();
  return text.length>=12 && text.length<=600 && !/[<>{}\x60]|【抉择】|\[\[交手\]\]/.test(text)?text:'';
}
