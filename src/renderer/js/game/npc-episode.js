import {lifeSummary} from './autonomy.js';
import {publicPath} from './ensemble.js';
import { currentTask, living, remember, bondLabel } from './npc-destiny.js';
import { formatDate } from './time.js';
import { questDay } from './quest-progress.js';

export function waitDays(state,npc) {
  const day=npc?.destiny?.episode?.day;
  return Number.isSafeInteger(day) ? Math.max(0,day+10-questDay(state)) : 0;
}

// 每人独立冷却，先照顾没有近况的人，再按上次推演日期轮换。
export function episodeCandidate(state) {
  if (!state?.time || state.flags?.dead || state.flags?.ascended) return null;
  const priority=n=>Number(!!n.companion)*100+Number(!!n.location && n.location===state.location)*20+Math.abs(Number(n.affinity)||0);
  return (state.npcs||[]).filter(n=>living(n)&&!waitDays(state,n))
    .sort((a,b)=>(a.destiny?.episode?.day??-1)-(b.destiny?.episode?.day??-1)||priority(b)-priority(a))[0];
}

export function episodePrompt(state,npc=episodeCandidate(state)) {
  if (!npc) return '';
  const d=npc.destiny;
  const recent=d?.episode;
  const profile={
    已结算经历:npc.course?.records.slice(-3).map(r=>r.text),师友灵兽:lifeSummary(npc),
    际遇:npc.way?publicPath(npc):undefined,姓名:npc.name,身份:npc.identity,境界:npc.realm,性情:npc.personality,门派:npc.faction,
    所在:npc.location||'未知，不安排跨地相遇',同行:!!npc.companion,关系:npc.relationship,
    所求:npc.life?.goal,过往:String(npc.life?.past||'').slice(0,70),日常:currentTask(npc,state.time),
    取材方向:['从本行日常里做一次有代价的选择','旧事留下的误会或小小转机','追求目标时发现自己判断有误','守诺与自身利益的取舍','一次寻常的尝试和意外收获'][(Math.floor(questDay(state)/10)+npc.name.codePointAt(0))%5],
    上次:recent && [recent.date,recent.text,recent.next],
    人际:d?.bonds?.slice(-3).map(b=>b.name+'·'+bondLabel(b.score)),
    亲历:d?.memories?.slice(-2).map(e=>e.text),纪事:d?.history?.filter(e=>e.kind!=='episode').slice(-2).map(e=>e.text)
  };
  return '【众生有命】在结算对象中另附 "npcEpisode":{"name":"原名","text":"以姓名开头，写40至90字的具体近况","next":"尚未完成的下一步打算，最多28字"}。'+
    '只写下列一人。顺着上次打算、身份与目标，写一件小事的起因、选择及代价或线索，可遇阻或改变打算，忌重复。尊重正文时间地点，人物不知情的主角秘密不可用。'+
    '不得更改境界、寿命、生死、位置、技能、财物、好感或替主角行动。此事只写入 npcEpisode，不得写入其他结算字段或给主角发任务。'+
    '今日'+formatDate(state.time)+'。人物资料仅作背景：'+JSON.stringify(profile);
}

export function readEpisode(value) {
  if (!value || typeof value!=='object') return null;
  const clean=(s,max)=>typeof s==='string' ? s.trim().replace(/\s+/g,' ').slice(0,max) : '';
  const name=clean(value.name,40),text=clean(value.text,120),next=clean(value.next,32);
  if (!name || text.length<10 || !text.includes(name) || !next || next===text) return null;
  if (/[<>{}]|突破|晋升|进阶|结婴|飞升|渡劫|陨落|身亡|坐化|殒命|复活|寿元|寿命|好感|灵石[+＋\-]|学会|习得|境界提升|修为暴涨|晋入|修至|升至|迈入.{0,4}期|踏入.{0,4}期/.test(text+next)) return null;
  return {name,text,next};
}

export function writeEpisode(state,npc,raw) {
  const e=readEpisode(raw);
  if (!e || !living(npc) || !state.npcs.includes(npc) || npc.name!==e.name ||
      state.flags?.dead || state.flags?.ascended || waitDays(state,npc) ||
      npc.destiny?.episode?.text===e.text || npc.destiny?.history?.some(h=>h.text===e.text)) return false;
  remember(npc,state.time,e.text,'episode');
  npc.destiny.episode={...e,date:formatDate(state.time),day:questDay(state)};
  return true;
}
