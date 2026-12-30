import {namingRule} from './npc-details.js';
import { ROOTS,ROOT_ELEMENTS,normalizeRootElements,realmTitle,REALMS } from './stats.js';
import { createRng } from '../util/rng.js';

export function identityName(list,raw) {
  const base=String(raw.name||'').trim().slice(0,40);
  if (raw.faction) {
    const match=list.find(n=>n.name.startsWith(base+'·') && n.faction===raw.faction);
    if (match && !raw.distinct) return match.name;
  }
  const original=list.find(n=>n.name===base);
  if (!original) return base;
  const tag=String(raw.distinct || (raw.faction && original.faction && raw.faction!==original.faction &&
    raw.identity && original.identity && raw.identity!==original.identity ? raw.faction : '')).trim().slice(0,14);
  if (!tag || base.endsWith('·'+tag)) return base;
  return base.slice(0,39-tag.length)+'·'+tag;
}

// A private seed keeps character creation independent of battle and world rolls.
export function equipProfile(n,world='',fresh=false) {
  const role=n.identity||'';
  if (/凡人|凡俗|普通人|未曾修行/.test(n.realm||'') ||
      (!n.realm && !/修士|弟子|长老|真人|散修|掌门|宗主|剑修|魔修|天骄|执事|道友|丹师/.test(role))) return n;
  if (n.foundation?.version===1 && ROOTS.some(r=>r.id===n.foundation.root) && !fresh) return n;
  let seed=2166136261;
  for (const c of world+'|'+n.name) seed=Math.imul(seed^c.charCodeAt(0),16777619);
  const rng=createRng(seed>>>0);
  const elder=/长老|掌门|宗主|真人/.test(role);
  const elite=/天骄|亲传|圣子|圣女/.test(role);
  const poor=/散修|外门/.test(role);
  const roll=rng.int(0,99);
  const root=ROOTS.find(r=>r.id===(n.way?.root||n.root)||r.name===n.root) ||
    ROOTS[elite?(roll<45?0:roll<80?1:2):roll<6?0:roll<17?1:roll<45?2:3];
  const pool=root.allowedElements;
  const start=rng.int(0,pool.length-1);
  const elements=normalizeRootElements(root,[...(Array.isArray(n.elements)?n.elements:[]),pool[start],pool[(start+1)%pool.length]]);
  const aptitude=Math.min(100,[86,76,54,28][ROOTS.indexOf(root)]+rng.int(0,14)+(elite?5:0));
  const funding=elder?5:elite?4:poor?1:n.faction?3:2;
  if (fresh && !n.realm) {
    const years=Math.max(0,(n.age??(elder?86:elite?23:20))-12);
    const progress=years*(aptitude+10*funding)/100;
    const realm=progress>=180?3:progress>=58?2:progress>=16?1:0;
    const stage=realm===0?Math.min(12,Math.floor(progress*.8)):Math.floor(progress)%3;
    n.realm=realmTitle({realm,stage});
  }
  const realm=Math.max(0,REALMS.findIndex(r=>String(n.realm).replace('金丹','结丹').includes(r.name)));
  const grade=Math.max(1,Math.min(5,Math.floor((funding+realm+1)/2)));
  const element=elements[0];
  const art={metal:'太白剑经',wood:'青木长生诀',water:'沧浪心法',fire:'离火真诀',earth:'厚土经',thunder:'紫霄引雷诀',wind:'御风诀',ice:'凝霜心经'}[element];
  const weapon=/丹师/.test(role)?'鼎':/剑/.test(role)?'剑':['刀','剑','印','扇'][rng.int(0,3)];
  const stones=rng.int(5,16)*funding*(realm+1);
  n.foundation={version:1,root:root.id,elements,aptitude,art,grade,stones,
    weapon:['','青铜','玄铁','精金','灵玉','星陨'][grade]+weapon,
    armor:['','布衣','青罗衣','银丝袍','玄鳞甲','云霞法衣'][grade]};
  return n;
}

export function foundationText(n) {
  const f=n.foundation;
  if (!f) return '';
  return [ROOTS.find(r=>r.id===f.root)?.name,(f.elements||[]).map(e=>ROOT_ELEMENTS[e]?.name).join('、'),
    '资质 '+f.aptitude+' / 100',f.art,!n.assets?.worn?.weapon&&f.weapon,!n.assets?.worn?.armor&&f.armor,'灵石 '+f.stones].filter(Boolean).join(' · ');
}

export const foundationRule=namingRule+'首次登场的重要人物包括父母、长辈、凡人均要给出具体姓名，称呼只放在 identity，禁止用萧父、萧母、某长老等建档。正文自然交代姓名，旁白和对白标签沿用档案本名。结合剧情补全 gender、age、identity、realm（未修行填凡人）、faction、location、appearance、personality、mood、life 的 origin/past/goal，勿用不详占位，已有姓名和资料优先。正文有依据时给 root（heaven、variant、dual、false）与 elements（如 ["fire"]），无需编造战力或财物。确认不同的同名人物才用 distinct 填短称，如青云门，后续和 encounter 均使用姓名·短称。';
