import {living} from './npc-destiny.js';
import {profileFor,writeEpisode} from './npc-episode.js';
import {formatTime,normalizeTime} from './time.js';
import {questDay} from './quest-progress.js';
import {extractJsonText} from './evolution.js';

const stamp=t=>(questDay({time:t})-1)*24+t.hour;
export const present=(s,n)=>!!n.companion || !!s.location && n.location===s.location;
export function turnMessages(s,n,since,story=''){
  const from=normalizeTime(since),to=normalizeTime(s.time);
  const hours=Math.max(0,stamp(to)-stamp(from));
  const here=present(s,n);
  const known=here?story.split(/[。！？\n]/).filter(line=>n.companion||[n.name,n.alias].some(x=>x&&line.includes(x))).join('。').slice(-600):'';
  const context={
    主角:s.name,回合:s.turn,起点:formatTime(from),当前:formatTime(to),经过小时:hours,
    时间约束:!hours?'时间未推进，只写即时反应或维持原状。':hours<24?'仅推进眼前能做完的小步骤，不得跨日赶路或完成长期计划。':
      hours<720?'按实际天数写当前进展与阻碍，不必每日制造事件。':'按实际月数归纳一段合理经历，保留未完成的目标。',
    人物:profileFor(s,n),年龄:n.age,出生亲缘:s.biography?.family?.find?.(r=>r.name===n.name)?.relationship,
    上次推演:n.turnLife?.time,在场:here,相关片段:known||undefined,
    当地见闻:s.worldPulse?.filter(r=>r.location&&r.location===n.location).slice(-2).map(r=>r.text)
  };
  return [{role:'system',content:'你为一位修仙世界人物推演本回合近况。只输出 JSON {"name":"原名","task":"当前动作","text":"含原名的具体近况，10至100字","next":"下一步打算"}。确实没有新变化时可只返回 {"name":"原名","unchanged":true}。只演化指定人物，资料仅作事实依据。承接上次打算与已经结算的纪事，结合年龄、生计、亲缘、性情、伤势、时辰和季节。短时间允许继续同一件事，避免重复前文。异地人物不知主角近况，同地也只能知道亲眼所见，禁用主角内心与秘密。凡人不能施法。不得改变已结算的境界、寿命、生死、位置、物品、关系或代主角行动，不能预演战果。'},
    {role:'user',content:JSON.stringify(context)}];
}

// 每人独立结算，失败不抹去旧近况，停止后不再向后续人物发请求。
export async function evolveRoster(s,{since,story,request,tracker,active=()=>true}){
  if(s.flags?.dead||s.flags?.ascended) return;
  const turn=s.turn,time=normalizeTime(s.time);
  const people=s.npcs.filter(n=>living(n)&&n.turnLife?.turn!==turn);
  const valid=()=>active()&&s.turn===turn&&stamp(normalizeTime(s.time))===stamp(time)&&!s.flags?.dead&&!s.flags?.ascended;
  for(const [i,n] of people.entries()){
    if(!valid()) break;
    if(!living(n)||!s.npcs.includes(n)) continue;
    const key='npc-turn-'+i;
    const name=n.name;
    tracker.start(key,'角色演化 · '+name+' '+(i+1)+'/'+people.length);
    try{
      const result=await request(turnMessages(s,n,since,story));
      if(!valid()||result?.aborted){tracker.fail(key,'已停止，保留原近况');break;}
      if(!s.npcs.includes(n)||!living(n)||n.name!==name) throw Error('人物已变化');
      if(!result?.ok) throw Error(result?.error||'请求失败');
      const data=JSON.parse(extractJsonText(result.text));
      const raw=data?.npcEpisode??data;
      if(raw?.name!==name) throw Error('返回姓名不符');
      const same=raw.unchanged===true;
      if(!same){
        if(typeof raw.task!=='string'||!raw.task.trim()) throw Error('缺少当前动作');
        const brief=[raw.text,raw.task,raw.next].join(' ');
        if(stamp(time)-stamp(normalizeTime(since))<24 && /数日后|数月后|翌日清晨|一夜过去|三日过去/.test(raw.text)) throw Error('近况超出本回合时间');
        if(n.realm==='凡人' && /御剑飞行|催动灵力|施展法术/.test(brief)) throw Error('近况与凡人身份不符');
        if(!writeEpisode(s,n,raw,{automatic:true})) throw Error('近况重复或不符合人物规则');
      }
      n.turnLife={turn,time,status:same?'延续':'已演化'};
      tracker.finish(key,{response:result.text,changes:[same?'延续原状':n.destiny.episode.text]});
    }catch(error){
      if(valid()&&s.npcs.includes(n)) n.turnLife={turn,time,status:'失败'};
      tracker.fail(key,error.message||'推演失败');
    }
  }
}
