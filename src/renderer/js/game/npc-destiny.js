import {dailyStudy,specialChance,recordRise,societyDay,newGeneration} from './ensemble.js';
import { npcRealmOf } from './npcs.js';
import { REALMS, maxStageOf, stageNameOf } from './stats.js';
import { addDays, formatDate } from './time.js';

export function living(npc) {
  return !!npc?.name && !npc.dead && !['dead','死亡','陨落','坐化'].includes(npc.status);
}

// 独立于剧情随机流；拆分闭关、读档重进均不改变同一天的结果。
function roll(key) {
  let n = 2166136261;
  for (const c of key) n = Math.imul(n ^ c.codePointAt(0), 16777619);
  return (n >>> 0) % 100;
}

function validEffort(value) {
  return Number.isSafeInteger(value) && value >= 0 && value <= 100000 ? value : 0;
}

export function normalizeDestiny(raw = {}) {
  const rows = (key, limit) => Array.isArray(raw?.[key])
    ? raw[key].filter(e => typeof e?.text === 'string').slice(-limit).map(e => ({
      date: String(e.date || '').slice(0,32), text: e.text.slice(0,120), kind: String(e.kind || '').slice(0,16)
    })) : [];
  return {
    ...(Number.isSafeInteger(raw?.episode?.day) && typeof raw.episode.text==='string' && typeof raw.episode.next==='string'
      ? {episode:{...(typeof raw.episode.task==="string"?{task:raw.episode.task.slice(0,32)}:{}),day:raw.episode.day,date:String(raw.episode.date||'').slice(0,32),
        name:String(raw.episode.name||'').slice(0,40),text:raw.episode.text.slice(0,120),next:raw.episode.next.slice(0,32)}} : {}),
    effort: validEffort(Number(raw?.effort)),
    realm: String(raw?.realm || '').slice(0,200),
    history: rows('history',12), memories: rows('memories',8),
    bonds: Array.isArray(raw?.bonds) ? raw.bonds.filter(b => typeof b?.name === 'string' && b.name && Number.isInteger(b.score))
      .slice(-60).map(b => ({ name:b.name.slice(0,40), score:Math.max(-5, Math.min(5,b.score)) })) : [],
    pending: ['gift','offend'].includes(raw?.pending) ? raw.pending : ''
  };
}

function book(npc) {
  const d=npc.destiny;
  if (!Array.isArray(d?.history) || !Array.isArray(d.bonds) || !Array.isArray(d.memories))
    npc.destiny=normalizeDestiny(d);
  return npc.destiny;
}

export function remember(npc, time, text, kind = 'news', personal = false) {
  const d = book(npc);
  const list = personal ? d.memories : d.history;
  list.push({date:formatDate(time), text:text.slice(0,120), kind});
  if (list.length > (personal ? 8 : 12)) {
    // 重复的日常不应挤掉所有突破、赠礼和恩怨。
    const routine = list.findIndex(e => ['task','talk','cultivation'].includes(e.kind));
    list.splice(routine < 0 ? 0 : routine,1);
  }
  if (personal && ['gift','offend'].includes(kind)) d.pending = kind;
}

export function bondLabel(score) {
  return score >= 3 ? '挚友' : score > 0 ? '相善' : score <= -3 ? '宿敌' : score < 0 ? '不睦' : '释然';
}

export function connect(a, b, delta, time, text) {
  const score = Math.max(-5, Math.min(5, (book(a).bonds.find(x => x.name === b.name)?.score || 0) + delta));
  for (const [npc, other] of [[a,b],[b,a]]) {
    const d = book(npc);
    d.bonds = d.bonds.filter(x => x.name !== other.name).slice(-59);
    d.bonds.push({name:other.name, score});
    remember(npc,time,text,'bond');
  }
}

export function cultivation(npc) {
  const {realm,stage,mortal} = npcRealmOf(npc);
  const raw = String(npc.realm || '').replace('练气','炼气').replace('金丹','结丹');
  const current = REALMS[realm];
  if (mortal || !raw.startsWith(current.name)) return null;
  // 不把模糊境界（如“筑基巅峰”“炼气后期”）当成第一层，避免倒退。
  const phase = raw.slice(current.name.length).replace(/^期/, '').trim();
  const exact = phase === stageNameOf(realm,stage) || (realm === 0 && phase === (stage+1)+'层');
  if (!exact) return null;
  const major = stage === maxStageOf(realm);
  const next = REALMS[realm + Number(major)];
  if (!next) return null;
  const target = next.name + next.suffix + stageNameOf(realm + Number(major), major ? 0 : stage+1);
  const need = (90 + stage*10) * (realm+1) ** 2 * (major ? 3 : 1);
  return {target, need, chance:specialChance(npc,major ? current.chance : 100)};
}

// 优先采用具体的生活线索。整理草药不代表会开方，求医也不代表是医师。
const occupations = [
  [/医修|医师|医者|郎中|大夫|坐诊|行医/, ['核对旧方中的药量','整理复诊脉案','比对相近药方的用法']],
  [/丹师|炼丹/, ['核对丹方的配比','清理丹炉里的药渣','复盘上次开炉的火候']],
  [/药童|药农|药师|采药|辨识药材|(?:整理|晾晒|挑拣|分拣|照料|贮藏|侍弄|打理).{0,6}(?:草药|药材|药圃)/,
    ['翻晒药草，挑去受潮的叶片','按采收时节分装药材','检查药篓里的草药是否生虫','给新晒干的药材系上名签']],
  [/家主|族长|主事长辈|操持家业|族老|族长老/, ['核对族中各房的用度','清点族库，核查出入簿','与族人商议下月开支','翻查族中积压的旧账']],
  [/掌柜|商贩|行商|经商|账房|理账|生意/, ['核对进货账目','盘点存货，拟补货单','打听近来市价的涨跌']],
  [/阵师|阵法师|布阵/, ['校验阵眼方位','比对地脉走向与阵图','推演阵纹的衔接']],
  [/符师|画符|制符/, ['试调符墨的浓淡','校对残缺的符文','反复练习一道符的收笔']],
  [/剑修|剑客|练剑|剑法|剑诀/, ['拆解剑招中的破绽','练习变招时的步法','校正出剑的角度']],
  [/铁匠|锻造|炼器|铸剑/, ['挑拣矿料中的杂质','检查炉膛和风箱','比对淬火后的刃口']],
  [/灵农|农夫|农户|种田|耕种/, ['挑选饱满的种子','巡看田埂有无缺口','清理田边水渠']],
  [/猎户|猎人|兽迹/, ['沿兽径辨认足印','修补磨损的绳套','查看山口的兽踪']],
  [/守卫|巡卫|护卫|守门|巡逻/, ['核对轮值名册','检查值守处的门锁','沿巡防路线排查盲点']],
  [/掌门|宗主|长老|执事/, ['翻阅门下弟子的功课记录','核对门中物资用度','安排弟子轮值']],
  [/夫子|先生|教书|书生|抄录/, ['校勘旧书中的错字','誊清昨日的札记','整理散页，重新装订']],
  [/散修/, ['打听附近可接的差事','估算下月修行用度','寻找适合静修的落脚处']]
];

function pursuit(npc) {
  const goal=npc.life?.goal || '';
  if (/追查|调查|查明|寻人|寻找.*下落/.test(goal))
    return ['核对线索中的地名','梳理尚未查明的疑点','打听可靠的消息来源'];
  if (npc.companion) return ['整理随行的行囊','与同行人核对路线','察看沿途可歇脚之处'];
  for (const clue of [npc.identity,npc.note,npc.tradeSkill,npc.alias,goal]) {
    if (!clue) continue;
    const match=occupations.find(([pattern])=>pattern.test(clue));
    if (match) return match[1];
  }
  if (/父亲|母亲|娘亲|爹爹/.test([npc.identity,npc.relationship].join(' ')))
    return ['替孩子收好换季的衣物','清点家中米粮与日用','修补家里磨破的旧衣'];
  if (npc.age>0 && npc.age<14) return ['跟着长辈认字','帮家里收拾碗筷','在院中练习写字'];
  if (cultivation(npc) || /修士|弟子|道友|师兄|师姐/.test(npc.identity))
    return ['梳理行气时的滞涩之处','复习入门功法','静坐调息，稳固根基'];
  const place=npc.location || '附近';
  return ['打听'+place+'的粮价','修补随身的旧物','盘算下旬的衣食用度','在'+place+'打听短工的行情'];
}

export function currentTask(npc, time) {
  if (!living(npc)) return '生平已止';
  if (/^(重伤|受伤|养伤|疗伤|病重|卧病)$/.test(npc.status)) return '静养休息，调理身体';
  if (npc.status==='闭关') return '闭关静修';
  const episode=npc.destiny?.episode;
  if (episode?.next && time?.year && time.month && time.day) {
    const elapsed=((time.year-1)*12+time.month-1)*30+time.day-episode.day;
    if (elapsed>=0 && elapsed<10) return episode.task || '打算 · '+episode.next.replace(/[。！？]+$/,'');
  }
  const cycle = ((time?.year || 1)-1)*36 + ((time?.month || 1)-1)*3 + Math.floor(((time?.day || 1)-1)/10);
  const tasks=pursuit(npc);
  return tasks[(roll(npc.name) + cycle) % tasks.length];
}

export function lifePlan(npc, time) {
  const task = currentTask(npc,time);
  if (!living(npc)) return task;
  const path = cultivation(npc);
  if (!path) return task;
  const effort = npc.destiny?.realm === npc.realm ? validEffort(npc.destiny.effort) : 0;
  return task + ' · 冲击' + path.target + ' ' + Math.min(99,Math.floor(effort*100/path.need)) + '%';
}

export function progressText(npc) {
  const path=living(npc) && cultivation(npc);
  if (!path) return '';
  const n=npc.destiny?.realm===npc.realm ? validEffort(npc.destiny.effort) : 0;
  if(npc.kin) return '积累 '+n+' / '+path.need+' · 修炼与冲关由角色演化决定。';
  return '积累 '+n+' / '+path.need+(npc.way?' · 按灵根、勤勉与际遇逐日积累。':' · 每日 +1，同地挚友每五日额外 +1。')+
    (path.chance<100?'大境界突破成功率 '+path.chance+'%，失败保留一半积累。':'');
}

function meet(npcs, time, seed) {
  const groups = new Map();
  for (const npc of npcs) {
    if (!npc.location) continue;
    if (!groups.has(npc.location)) groups.set(npc.location,[]);
    groups.get(npc.location).push(npc);
  }
  for (const group of groups.values()) {
    group.sort((a,b) => roll(seed+a.name)-roll(seed+b.name));
    for (let i=1; i<group.length; i+=2) {
      const a = group[i-1], b = group[i];
      const bond = book(a).bonds.find(x=>x.name===b.name)?.score || 0;
      const friendly = a.faction && a.faction === b.faction;
      const tense = /暴躁|孤傲|好斗/.test([a.personality,b.personality].join());
      const good = roll(seed+a.name+'|'+b.name) < 65 + (friendly ? 15 : 0) + bond*5 - (tense ? 25 : 0);
      const text = a.name+'与'+b.name+(good ? '交换心得，彼此受益。' : '因分配物资起了争执。');
      connect(a,b,good ? 1 : -1,time,text);
    }
  }
}

// 只走实际流逝的日子，不根据旧档年份倒推经历。
export function advanceLives(state, days, onDay) {
  let npcs = [...(state.npcs||[]),...(state.ensemble?.strangers||[])].filter(living);
  const time = {...state.time};
  const news = [];
  const byName = new Map(npcs.map(n => [n.name,n]));
  // 亲属只累计可用时间，行动交由角色演化。寿元仍随全体人物结算。
  let locals=npcs.filter(n=>!n.kin);
  const paths = new Map(locals.map(n => [n,cultivation(n)]));
  for (let day=0; day<days && (npcs.length || state.ensemble || onDay); day++) {
    const date = formatDate(time);
    const seed = (state.ensemble?.seed||state.id) + date;
    if (time.day === 30) meet(locals,time,seed);
    for (const npc of npcs) {
      if(npc.kin){
        if(npc.dreamDelay>0) npc.dreamDelay--;
        else npc.kin.elapsedDays=Math.min(365,(npc.kin.elapsedDays||0)+1);
        continue;
      }
      const d = book(npc);
      if (time.day % 10 === 0 && !(time.day === 30 && d.history.at(-1)?.date === date)) {
        remember(npc,time,currentTask(npc,time),'task');
      }
      const changedRealm=(npc.realm || '') !== d.realm;
      if (changedRealm) {
        if(npc.course) npc.course.insight=0;
        d.realm = npc.realm || '';
        d.effort = 0;
      }
      if(npc.dreamDelay>0){npc.dreamDelay--;continue;}
      const path = paths.get(npc);
      if (!path) continue;
      // 地点可以缺省。先将条件转成确定的增量，避免 Number(undefined) 令门槛失效。
      const bonus = !changedRealm && !npc.way && time.day%5===0 && typeof npc.location==='string' && npc.location.trim() &&
        d.bonds.some(b => b.score >= 3 && byName.get(b.name)?.location === npc.location);
      const progress = validEffort(d.effort);
      d.effort = (progress < path.need ? progress : 0) + (bonus ? 2 : dailyStudy(npc));
      if(npc.course?.insight>0){
        npc.course.insight--;
        d.effort++;
      }
      if (!(d.effort >= path.need)) continue;
      const success = roll(seed+npc.name) < path.chance;
      d.effort = success ? 0 : Math.floor(path.need/2);
      const text = npc.name + (success ? '突破至'+path.target+'。' : '冲击'+path.target+'未果，重新巩固根基。');
      if (success) {
        if(npc.course) npc.course.insight=0;
        d.realm = npc.realm = path.target;
        paths.set(npc,cultivation(npc));
      }
      remember(npc,time,text,'realm');
      recordRise(state,npc,time,text,success);
      if(!npc.way || state.npcs.includes(npc)) news.push(text);
    }
    societyDay(state,time,locals,remember,connect);
    const {years}=addDays(time,1);
    onDay?.(time,locals,remember,connect);
    if (years) {
      for (const npc of npcs) {
        if (Number.isFinite(npc.age)) npc.age++;
      }
      const fresh=newGeneration(state,time,npcs);
      if(state.ensemble){
        npcs=npcs.filter(living).concat(fresh);
        locals=npcs.filter(n=>!n.kin);
        byName.clear();
        for(const n of npcs) byName.set(n.name,n);
        for(const n of fresh) paths.set(n,cultivation(n));
      }
    }
  }
  return news;
}

export function lifeContext(npc, time) {
  if (!living(npc)) return '已故';
  const d = npc.destiny;
  const bond = d?.bonds?.at(-1);
  const memory = d?.memories?.slice().reverse().find(e => e.kind !== 'talk');
  return '近事:' + currentTask(npc,time) +
    (d?.episode ? '·'+d.episode.date+'亲历：'+d.episode.text+'·尚未完成的打算：'+d.episode.next : '') +
    (bond ? '·与'+bond.name+bondLabel(bond.score) : '') +
    (memory ? '·旧事:'+memory.text.slice(0,32) : '');
}

// 旧版未记录突破前境界，只对连续日期、按顺序逐阶演化的系统纪事提供手动校正。
const ladder = REALMS.flatMap(r => r.stageNames.map(stage => r.name+r.suffix+stage));
function dateNumber(date) {
  const m=/^第 (\d+) 年 (\d+) 月 (\d+) 日$/.exec(date);
  if (!m || +m[2]<1 || +m[2]>12 || +m[3]<1 || +m[3]>30) return null;
  return (+m[1]*12 + +m[2])*30 + +m[3];
}

export function rapidRise(npc) {
  const d=npc.destiny;
  if (!d?.history?.length || npc.realm!==d.realm) return null;
  let index=ladder.indexOf(npc.realm),day=null;
  const rows=[];
  for (let i=d.history.length-1;i>=0 && index>0;i--) {
    const row=d.history[i];
    if (row.kind!=='realm') continue;
    const stamp=dateNumber(row.date);
    if (stamp===null || (day!==null && stamp!==day-1)) break;
    const failed=row.text===npc.name+'冲击'+ladder[index+1]+'未果，重新巩固根基。';
    if (!failed && row.text!==npc.name+'突破至'+ladder[index]+'。') break;
    if (!failed) index--;
    day=stamp;
    rows.push(row);
  }
  const steps=ladder.indexOf(npc.realm)-index;
  if (rows.length<2 || !steps) return null;
  return {rows,steps,from:ladder[index],to:npc.realm};
}

export function correctRise(npc,preview) {
  const plan=rapidRise(npc);
  if (!plan || plan.to!==preview?.to || plan.from!==preview.from || plan.rows.length!==preview.rows.length)
    return {ok:false,message:'人物记录已变化，请重新查看。'};
  const d=npc.destiny;
  d.history=d.history.filter(row=>!plan.rows.includes(row));
  npc.realm=d.realm=plan.from;
  d.effort=0;
  return {ok:true,message:npc.name+'的境界已校正为'+plan.from+'。'};
}
