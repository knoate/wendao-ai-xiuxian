// Only inspect the current scene. Choices and illustration prompts describe possible actions.
import { extractIllustrationPlans } from './illustration.js';

const marker = /(?:\[\[|【【?|［［)\s*(?:交手|开战|进入战斗|战斗)\s*(?:\]\]|】】?|］］)/;
const indirect = /远处|远方|旁观|观战|远观|旁听|围观|目睹|听闻|传来|回忆|想起|曾经|当年|昨日|方才|刚才|听说|据说|传闻|如果|倘若|假如|一旦|若是|仿佛|似乎|演示|模拟|幻象|并未|没有|尚未|并不|未曾|不敢|不会|准备|打算|可能|明日|警告|假装/;
const ended = /战斗结束|战斗已结束|战斗落幕|战斗平息|收剑入鞘|握手言和|化干戈为玉帛|各自收手|已被斩杀|已然身亡|脱离战斗|转身逃走/;

export function storyBattle(state, input, narrative, previousBattle) {
  const raw = String(narrative || '').split('【抉择】')[0];
  const scene = extractIllustrationPlans(raw).body || '';
  const mark = marker.exec(scene);
  const prose = mark ? scene.slice(0,mark.index) : scene;
  const tail = prose.replace(/“[^”]*”|「[^」]*」|『[^』]*』|"[^"]*"/g,'').trim().slice(-320);
  const hero = state.name ? tail.replaceAll(state.name,'你') : tail;
  const last = hero.split(/[。！？\n]+/).filter(s=>s.trim()).slice(-3);
  const direct = /^(?:我)?(?:立即|直接|立刻)?(?:开战|进入(?:战斗|斗法)|动手|开始战斗|开始斗法)[！!。]*$/.test(input);
  const attack = /(?:扑向|扑杀向|袭向|攻向|刺向|斩向|劈向|杀向|冲杀向|砍向|轰向|直取|射向|攻击)你(?:的|面门|咽喉|胸口|眉心|心口|要害|而来|[，、；]|$)|(?:朝|向|对着|冲着)你.{0,10}(?:扑来|袭来|杀来|刺来|斩来|劈来|轰来|攻来|发动攻击|发起攻击|扑了过来)|你(?:与|和|同).{1,12}(?:交上了手|战作一团|战在一起|展开激战|开始交手|展开战斗|陷入激战)|你(?:已|被迫)?(?:进入战斗|陷入战斗|遭到伏击|遭到袭击)|(?:^|你与.{1,12}的)(?:战斗|大战|激战|斗法)(?:就此|正式|随即|瞬间|终于)?(?:打响|爆发|开始|拉开序幕)/;
  const active = [...last].reverse().find(s=>!indirect.test(s) && attack.test(s));
  if (!mark && (ended.test(hero) || (!direct && (!active || previousBattle)))) return null;

  const context = active || last.at(-1) || '';
  const known = (state.npcs || []).filter(n=>n.name && !n.dead && context.includes(n.name));
  const foe = context.match(/黑衣人|蒙面人|黑衣修士|劫修|妖兽|妖狼|魔修|山匪|刺客|狼妖|黑狼|巨蟒/);
  const name = known.length===1 ? known[0].name : foe?.[0] || '拦路敌手';
  return { prose:mark ? raw.slice(0,raw.indexOf(mark[0])) : raw, encounter:{name,tier:0,desc:'',enemies:[]} };
}

// Recheck after character evolution: the returned encounter may replace our fallback.
export function matchSpar(state,input,scene,encounter) {
  const text=String(scene||'').split('【抉择】')[0].slice(-360);
  const action=String(input||'').trim();
  const previous=state.history?.filter(m=>m.role==='assistant').at(-1);
  const continuation=/^(?:接受|答应|应战|迎战|上台|登台|同意|好|奉陪|请赐教|开始吧|上擂台)/.test(action);
  const prior=continuation && !previous?.battleReport ? previous?.content?.slice(-160) : '';
  const context=[prior,action,text,encounter?.desc].join(' ');
  const friendly=/切磋|点到为止|比试|过招|友谊赛|比武|论剑|较量/;
  const contest=/宗门大比|门内大比|宗门小比|门派大比|擂台赛|大比.{0,6}(?:擂台|决赛|首轮|第二轮)/;
  if (!contest.test(context) && !friendly.test(context)) return null;
  if (/生死战|生死擂|生死状|不死不休|痛下杀手|突下杀手|偷袭|伏击|截杀|刺杀|假借切磋/.test(context)) return null;
  const hero=state.name ? text.replaceAll(state.name,'你') : text;
  const direct=/^(?:我)?(?:现在|立即|直接)?(?:(?:与|和|跟|同).{1,14})?(?:开始|进行|正式开始)?(?:切磋|比试|过招|比武)(?:一下|一番|一场|几招)?[。！!]*$/.test(action);
  const ready=/(?:切磋|比试|比武|比赛|对决|大比|较量)(?:正式|就此)?开始|开始(?:切磋|比试|比武)|裁判.{0,10}(?:开始|令下)|双方.{0,8}(?:摆开架势|同时出手|抱拳行礼)|你.{0,14}(?:登上擂台|跃上擂台|走上擂台|相对而立|交手|过招|切磋起来)|你(?:的)?对手是|你与.{1,12}(?:开始|正式|当即)切磋|你.{0,8}(?:登台|上台)应战/.test(hero);
  if (!encounter && (!direct && !ready && !(continuation && prior && /切磋|比试|过招/.test(prior) && /出招|亮剑|拔剑|摆开架势/.test(hero)) || /观众席|台下观|观看|不愿|取消|并未|明日|下月|届时|回忆|曾经|旁观|观战|围观|拒绝|婉拒|尚未|还未|改日|结束|落幕|切磋完毕|是否|可愿/.test(hero))) return null;
  const names=(state.npcs||[]).filter(n=>n.name && !n.dead && n.name!==state.name && context.includes(n.name));
  const named=names.find(n=>n.name===encounter?.name) || names.find(n=>action.includes(n.name)) || (names.length===1?names[0]:null);
  const isContest=contest.test(context);
  const fallback=isContest?'同门选手':'切磋道友';
  const name=encounter?.name && !['拦路敌手','同门选手','切磋道友'].includes(encounter.name) ? encounter.name : named?.name || fallback;
  return {...encounter,name,tier:encounter?.tier??0,enemies:[],spar:true,contest:isContest};
}
