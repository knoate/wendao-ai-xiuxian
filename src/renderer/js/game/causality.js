import {limitBond} from './legend.js';
import { count } from './marks.js';
import { questDay } from './quest-progress.js';
import { npcAffinity, normalizeAffinity, relationForAffinity, npcRelationKind } from './npcs.js';
import { living, remember } from './npc-destiny.js';
import { addMemory } from './memory.js';

// 只有本地已确认的行为能种因。存档不保存可执行的奖励或未发生的剧情。
const threads = {
  gift: {
    days: 5, letter: '托人送来一小袋灵石，信上写着：“那日雪中送炭，至今未忘。”',
    choices: [
      { label:'收下回礼', stones:6 },
      { label:'请对方转助落难散修', affinity:3, relay:true }
    ]
  },
  mercy: {
    days: 9, letter: '送来一封密信，愿偿当日不杀之恩。信末还附着一页静心诀。',
    choices: [
      { label:'回信致谢，参悟静心诀', affinity:12, demon:-3 },
      { label:'请对方替你护送流民', reputation:2, relay:true }
    ]
  },
  offend: {
    days: 3, letter: '托人递来一封战帖。送信人说，若肯备礼致歉，此事尚可转圜。',
    choices: [
      { label:'备礼回信，缓和旧怨', stones:-8, affinity:10 },
      { label:'原帖退回，拒不低头', affinity:-6, demon:2 }
    ]
  },
  levy: {
    days: 7, letter: '将索赔的前因后果写成状纸，托中间人来讨个说法。',
    choices: [
      { label:'退还部分赔款', stones:-12, affinity:8 },
      { label:'坚持原判', reputation:-2, affinity:-4 }
    ]
  },
  light: {
    days: 12, letter: '当初受惠的人凑了一笔谢礼。送礼人说，山下还有一户人家正缺药钱。',
    choices: [
      { label:'留下谢礼', stones:18 },
      { label:'尽数转作药钱', demon:-3, relay:true }
    ]
  },
  dark: {
    days: 12, letter: '近来每次入定，都能听见当日那声叹息。故地有人重提旧事。',
    choices: [
      { label:'出资弥补损失', stones:-24, reputation:3, demon:-2 },
      { label:'不理流言', demon:4, reputation:-2 }
    ]
  }
};
const personal = new Set(['gift','mercy','offend','levy']);
const validDay = n => Number.isSafeInteger(n) && n > 0;

export function restoreThreads(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  return raw.filter(r => {
    if (!r || typeof r.id !== 'string' || !r.id || seen.has(r.id) ||
        !Object.hasOwn(threads,r.kind) || typeof r.cause !== 'string' ||
        !validDay(r.start) || !validDay(r.due) || r.due < r.start ||
        !['waiting','ready','relay','done'].includes(r.status) ||
        (personal.has(r.kind) && (typeof r.name !== 'string' || !r.name))) return false;
    seen.add(r.id);
    return true;
  }).map(r => ({
    id:r.id, kind:r.kind, name:String(r.name || '').slice(0,40), cause:r.cause.slice(0,120),
    start:r.start, due:r.due, status:r.status, result:String(r.result || '').slice(0,240),
    ended: validDay(r.ended) ? r.ended : 0
  }));
}

function prune(s) {
  const done = s.threads.filter(r=>r.status==='done').sort((a,b)=>b.ended-a.ended);
  const old = new Set(done.slice(40));
  s.threads = s.threads.filter(r=>!old.has(r));
}

export function plant(s, kind, cause, npc) {
  if (!s.time || !Object.hasOwn(threads,kind) || (personal.has(kind) && !living(npc))) return;
  const start = questDay(s);
  const name = npc?.name || '';
  const key = name || cause;
  const rows = s.threads ??= [];
  // 每人每类一月一次，未处理的信件不覆盖。
  if (rows.some(r=>r.kind===kind && (r.name || r.cause)===key &&
    (r.status!=='done' || start-r.start<30))) return;
  rows.push({id:kind+'-'+start+'-'+key, kind, name, cause, start,
    due:start+threads[kind].days, status:'waiting', result:'', ended:0});
}

export function letter(r) {
  return r.status==='ready' ? r.name + threads[r.kind].letter : '';
}

export function options(r) {
  return r.status==='ready' ? threads[r.kind].choices.map(c=>({
    label:c.label, cost:Math.max(0,-(c.stones || 0)), effects:effects(c)
  })) : [];
}

function effects(c) {
  return Object.entries({灵石:c.stones,好感:c.affinity,声望:c.reputation,心魔:c.demon})
    .filter(([,n])=>n).map(([k,n])=>k+(n>0?'+':'')+n).join(' · ');
}

function finish(r, day, result) {
  r.status='done';
  r.ended=day;
  r.result=result;
}

const actor = (s,r) => r.name && s.npcs?.find(n=>n.name===r.name);

export function turnWheel(s) {
  if (!s.threads?.length) return [];
  const day=questDay(s);
  const news=[];
  for (const r of s.threads) {
    if (r.status==='done') continue;
    if (r.name && r.status!=='relay' && !living(actor(s,r))) {
      finish(r,day,'故人已不在，旧事随风。');
      news.push(r.cause+'：'+r.result);
      continue;
    }
    if (day<r.due) continue;
    if (r.status==='waiting') {
      r.status='ready';
      news.push('因果簿 · '+r.cause+'有了回音。');
    } else if (r.status==='relay') {
      const before=s.player.reputation || 0;
      s.player.reputation=Math.min(999,before+3);
      const text='受助者平安抵达，托人传来谢意。声望+'+(s.player.reputation-before);
      finish(r,r.due,r.result+'。'+text);
      addMemory(s,{kind:'event',text:r.cause+'：'+text,witnesses:[]});
      news.push(text);
    }
  }
  prune(s);
  return news;
}

export function answer(s,id,index) {
  const r=s.threads?.find(entry=>entry.id===id);
  const c=r?.status==='ready' && Number.isInteger(index) && threads[r.kind].choices[index];
  if (!c || questDay(s)<r.due || s.flags?.dead || s.flags?.ascended)
    return {ok:false,message:'此事已无法处理。'};
  const npc=actor(s,r);
  if (r.name && !living(npc)) return {ok:false,message:'故人已不在。'};
  const p=s.player;
  if ((p.stones || 0)+(c.stones || 0)<0) return {ok:false,message:'灵石不足，可稍后再回信。'};
  count(s,'reply');
  count(s,'letter_'+r.kind);
  if(c.relay) count(s,'relay');
  const before=npc ? npcAffinity(npc) : 0;
  const reputation=p.reputation || 0, demon=p.heartDemon || 0;
  p.stones=(p.stones || 0)+(c.stones || 0);
  p.reputation=Math.max(-999,Math.min(999,reputation+(c.reputation || 0)));
  p.heartDemon=p.traits?.includes('no_emotion')?0:Math.max(0,Math.min(100,demon+(c.demon || 0)));
  if (npc && c.affinity) {
    npc.affinity=normalizeAffinity(before+c.affinity);
    npc.relationship=relationForAffinity(npc.affinity,npc.relationship);
    limitBond(p,npc);
    if (npcRelationKind(npc.relationship)==='bad') npc.companion=false;
  }
  const delta=effects({stones:c.stones,reputation:p.reputation-reputation,
    demon:p.heartDemon-demon,affinity:npc ? npcAffinity(npc)-before : 0});
  const result=c.label+(delta?' · '+delta:'');
  const day=questDay(s);
  if (c.relay) {
    r.status='relay';
    r.result=result;
    r.due=day+10;
  } else finish(r,day,result);
  const message=r.cause+'：'+result;
  if (npc) {
    remember(npc,s.time,message,'karma',true);
    if (npc.destiny.pending===r.kind) npc.destiny.pending='';
    if (npc.battleAftermath===r.kind) delete npc.battleAftermath;
  }
  addMemory(s,{kind:'event',text:message,witnesses:npc?[npc.name]:[]});
  prune(s);
  return {ok:true,message};
}
