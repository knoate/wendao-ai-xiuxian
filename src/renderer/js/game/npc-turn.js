import {holdings,assetActions,settleAsset} from './npc-assets.js';
import {kinRule} from './kin-evolution.js';
import { present, witnessedStory } from './npc-scene.js';
import {living} from './npc-destiny.js';
import {profileFor,writeEpisode} from './npc-episode.js';
import {formatTime,normalizeTime} from './time.js';
import {questDay} from './quest-progress.js';
import {extractJsonText} from './evolution.js';

const stamp=t=>(questDay({time:t})-1)*24+t.hour;
export { present };
export function turnMessages(s,n,since,story='',options=assetActions(s,n)){
  const from=normalizeTime(since),to=normalizeTime(s.time);
  const hours=Math.max(0,stamp(to)-stamp(from));
  const here=present(s,n);
  const local=here ? s.location : (n.inferred?.location || n.sceneAbsentAt===n.location ? null : n.location);
  const known=witnessedStory(s,n,story);
  const context={
    主角:s.name,回合:s.turn,起点:formatTime(from),当前:formatTime(to),经过小时:hours,
    时间约束:!hours?'时间未推进，只写即时反应或维持原状。':hours<24?'仅推进眼前能做完的小步骤，不得跨日赶路或完成长期计划。':
      hours<720?'按实际天数写当前进展与阻碍，不必每日制造事件。':'按实际月数归纳一段合理经历，保留未完成的目标。',
    行囊:holdings(s,n),可执行:options.map((o,id)=>[id,o.text]),人物:profileFor(s,n),年龄:n.age,出生亲缘:s.biography?.family?.find?.(r=>r.name===n.name)?.relationship,
    上次推演:n.turnLife?.time,在场:here,相关片段:known||undefined,
    当地见闻:s.worldPulse?.filter(r=>local && r.location===local).slice(-2).map(r=>r.text)
  };
  return [{role:'system',content:'你为一位修仙世界人物推演本回合近况。只输出 JSON {"name":"原名","task":"当前动作","text":"含原名的具体近况，10至100字","next":"下一步打算"}。确实没有新变化时可只返回 {"name":"原名","unchanged":true}。只演化指定人物，资料仅作事实依据。承接上次打算与已经结算的纪事，结合年龄、生计、亲缘、性情、伤势、时辰和季节。在场者先回应相关片段，不另起一段与当前场景冲突的日常；离场者只沿自身已知线索活动，当地见闻只作传闻，不能推断主角参与。短时间允许继续同一件事，避免重复前文。没有新信息、行动机会或足够时间时用 unchanged，不要硬造奇遇。异地人物不知主角近况，同地也只能知道亲眼所见，禁用主角内心与秘密。凡人不能施法。不得直接改变已结算的境界、寿命、生死、位置、物品、关系或代主角行动，不能预演战果。'+(options.length?'仅在时间足够且符合近况时可另填 asset 为可执行列表的一个整数编号，从0起。只能选一项，描述动机，实际收支由游戏结算。不得虚构物资或重复近期收支；不选请省略。':'')+(n.kin?kinRule:'')},
    {role:'user',content:JSON.stringify(context)}];
}

// 只检查已发生的叙述，下一步打算可以在未来。
export function exceedsElapsed(text,hours){
  text=text.split(/[，。！？；]/).filter(part=>!/约定|打算|准备|计划|预计|相约|嘱咐|回想|记得|曾经/.test(part)).join("。");
  if(hours<720 && /数月后/.test(text)) return true;
  if(hours<24 && /数日后|翌日清晨|一夜过去/.test(text)) return true;
  const units={时辰:2,小时:1,日:24,天:24,个月:720,月:720,年:8640};
  const digits='零一二三四五六七八九十';
  for(const [,amount,unit] of text.matchAll(/(?<![零一二三四五六七八九十百千万\d])(\d+|[一二两三四五六七八九十])(时辰|小时|日|天|个月|月|年)(?:过去了?|之后|过后|后才|方才|后(?=。|$))/g)){
    const count=Number(amount)||digits.indexOf(amount.replace('两','二'));
    if(count*units[unit]>hours) return true;
  }
  return false;
}

export function canRetryPerson(s,retry){
  const {npc,failed,name,episode}=retry;
  return s.turn===failed.turn && stamp(normalizeTime(s.time))===stamp(failed.time) &&
    !s.flags?.dead && !s.flags?.ascended && s.npcs.includes(npc) && living(npc) &&
    npc.name===name && npc.turnLife===failed && failed.status==='失败' && npc.destiny?.episode===episode;
}

// 每人独立结算，失败不抹去旧近况，停止后不再向后续人物发请求。
export async function evolveRoster(s,{since,story,request,tracker,retry,onRetry,active=()=>true}){
  if(s.flags?.dead||s.flags?.ascended) return;
  const turn=s.turn,time=normalizeTime(s.time);
  if(retry && !canRetryPerson(s,retry)) return;
  const people=retry?[retry.npc]:s.npcs.filter(n=>living(n)&&n.turnLife?.turn!==turn);
  const valid=()=>active()&&s.turn===turn&&stamp(normalizeTime(s.time))===stamp(time)&&!s.flags?.dead&&!s.flags?.ascended;
  for(const [i,n] of people.entries()){
    if(!valid()) break;
    if(!living(n)||!s.npcs.includes(n)) continue;
    const key=retry?.key??('npc-turn-'+i);
    const name=n.name;
    const label=retry?.label??('角色演化 · '+name+' '+(i+1)+'/'+people.length);
    tracker.start(key,label);
    try{
      const options=stamp(time)-stamp(normalizeTime(since))>0?assetActions(s,n):[];
      const messages=turnMessages(s,n,since,story,options);
      if(retry) messages[0].content+='本次为重试。请核对姓名与时辰，避开已写入的近况，完整填写 task、text 和 next。如无新进展，请使用 unchanged。';
      const result=await request(messages);
      if(!valid()||result?.aborted){
        tracker.fail(key,'已停止，保留原近况',retry && onRetry?()=>onRetry(retry):null);
        break;
      }
      if(retry && !canRetryPerson(s,retry)){tracker.fail(key,'人物近况已更新');break;}
      if(!s.npcs.includes(n)||!living(n)||n.name!==name) throw Error('人物已变化');
      if(!result?.ok) throw Error(result?.error||'请求失败');
      const data=JSON.parse(extractJsonText(result.text));
      const raw=data?.npcEpisode??data;
      if(raw?.name!==name) throw Error('返回姓名不符');
      const same=raw.unchanged===true;
      const choice=Number.isInteger(raw.asset)?options[raw.asset]:null;
      if(raw.asset!=null && (!choice||same||raw.kinAction!==undefined)) throw Error('行囊操作与本轮处境不符');
      if(same && raw.kinAction!==undefined) throw Error('延续原状不能同时变更亲属经历');
      if(!same){
        if(typeof raw.task!=='string'||!raw.task.trim()) throw Error('缺少当前动作');
        const brief=[raw.text,raw.task,raw.next].join(' ');
        if(exceedsElapsed(String(raw.text),Math.max(0,stamp(time)-stamp(normalizeTime(since))))) throw Error('近况超出本回合时间');
        if(n.realm==='凡人' && /御剑飞行|催动灵力|施展法术/.test(brief)) throw Error('近况与凡人身份不符');
        if(!writeEpisode(s,n,raw,{automatic:true})) throw Error('近况重复或不符合人物规则');
      }
      if(same && n.kin) n.kin.elapsedDays=0;
      const receipt=settleAsset(s,n,choice);
      n.turnLife={turn,time,status:same?'延续':'已演化'};
      tracker.finish(key,{response:result.text,changes:[same?'延续原状':n.destiny.episode.text,receipt].filter(Boolean)});
    }catch(error){
      let again=null;
      if(valid() && s.npcs.includes(n) && living(n) && n.name===name && (!retry||canRetryPerson(s,retry))){
        const failed=n.turnLife={turn,time,status:'失败'};
        const target={npc:n,failed,name,key,label,episode:n.destiny?.episode};
        if(onRetry) again=()=>onRetry(target);
      }
      tracker.fail(key,error.message||'推演失败',again);
    }
  }
}
