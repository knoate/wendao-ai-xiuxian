import {publicLives} from './autonomy.js';
import {ecologyContext} from './ecology.js';
import {factionConflict} from './faction-book.js';
import { uid } from '../util/id.js';
import { tempestContext } from './tempest.js';

function places(s) {
  return [...new Set([s.location,...(s.map?.nodes || []).filter(n=>n.discovered!==false).map(n=>n.name)].filter(Boolean))];
}

export function worldNewsPrompt(s) {
  const recent=(s.worldPulse || []).slice(-5).map(({id,location,text,clue})=>({id,location,text,clue}));
  const people=(s.npcs || []).filter(n=>!n.dead && n.destiny?.episode)
    .sort((a,b)=>b.destiny.episode.day-a.destiny.episode.day).slice(0,3)
    .map(n=>[n.name,n.location,n.destiny.episode.text]);
  return [
    '【世界动态】在结算对象中可附一条 worldNews。优先承接正文中公开事件、天地风云或旧闻，写清起因、具体人物或势力的应对及可见影响。没有可信进展则省略。',
    '"worldNews":{"title":"简短标题","location":"已知地名","kind":"world 或 omen 或 conflict 或 tidings","source":"具体消息渠道","text":"30至100字新进展","clue":"可去查证的线索","parentId":"承接旧闻时填原id，否则省略"}',
    '勿泄露密谈、内心与隐秘修行。传言标明未证实，不替玩家行动，不宣判胜负、生死、突破或发奖。勿为传闻修改地图。避免换地名复述。',
    publicLives(s),
    ecologyContext(s),
    tempestContext(s),
    JSON.stringify({时间:s.time,已知地名:places(s).slice(0,24),上次风云:s.tempest?.history?.[0]?.summary,人物背景:people,旧闻:recent})
  ].filter(Boolean).join('\n');
}

export function readWorldNews(raw) {
  if (!raw || typeof raw!=='object') return null;
  const news={};
  for (const [key,max] of Object.entries({title:22,location:40,source:22,text:120,clue:50,parentId:80})) {
    const value=typeof raw[key]==='string' ? raw[key].trim() : '';
    if (!value && ['clue','parentId'].includes(key)) continue;
    if (!value || value.length>max || /[<>\r\n]/.test(value)) return null;
    news[key]=value;
  }
  if (news.text.length<15 || !['world','omen','conflict','tidings'].includes(raw.kind)) return null;
  return {...news,kind:raw.kind};
}

export function fingerprint(entry) {
  const text=entry.text || '';
  return (entry.location ? text.replaceAll(entry.location,'') : text).replace(/[\s，。！？、]/g,'');
}

export function writeWorldNews(s,raw) {
  const news=readWorldNews(raw);
  if (!news || !places(s).includes(news.location) || factionConflict(s,news.text)) return null;
  const list=s.worldPulse ||= [];
  if (list.some(e=>e.ai && e.turn===s.turn) ||
      list.slice(-12).some(e=>fingerprint(e)===fingerprint(news) || e.title===news.title)) return null;
  if (!list.some(e=>e.id===news.parentId && e.turn<s.turn)) delete news.parentId;
  const entry={...news,ai:true,id:uid('pulse'),npc:'',turn:s.turn,time:{...s.time},at:new Date().toISOString()};
  list.push(entry);
  if (list.length>30) list.splice(0,list.length-30);
  return entry;
}
