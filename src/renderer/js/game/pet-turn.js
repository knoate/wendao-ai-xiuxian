import {bonded,initPet,petStats} from './spirit-care.js';
import {formatTime,normalizeTime} from './time.js';
import {questDay} from './quest-progress.js';
import {extractJsonText} from './evolution.js';
import {witnessedStory} from './npc-scene.js';
import {exceedsElapsed} from './npc-turn.js';

const hour=t=>(questDay({time:t})-1)*24+t.hour;
const fingerprint=b=>JSON.stringify([b.name,b.species,b.status,b.rank,b.care]);
const clean=(x,max)=>typeof x==='string' && !/[<>{}\n\r]/.test(x)?x.trim().slice(0,max):'';

export function petMessages(s,b,since,story=''){
  const p=b.care?.journal?b.care:initPet(b), stats=petStats(b);
  const start=normalizeTime(since||s.time),now=normalizeTime(s.time);
  const hours=Math.max(0,hour(now)-hour(start));
  const human=p.form==='human';
  const facts={
    本名:b.name,物种:b.species,当前形态:p.form,已解锁化形:p.human,主人:s.name,随行地点:s.location,
    起始:formatTime(start),当前:formatTime(now),经过小时:hours,
    境界:b.rank,性情:p.temper,亲密:p.bond,忠诚:p.loyalty,觉醒:p.awake,
    气血:[p.hp,stats.hp],灵力:[p.spirit,stats.spirit],本命:stats.kit.attack,所长:b.abilities,
    本体现状:b.note,人形特征:p.appearance,近事:p.journal.slice(-3),
    所见:witnessedStory(s,{name:b.name,companion:true},story)
  };
  const rules=[
    '单独推演一只契约灵兽。本名、物种、契约与记忆跨形态连续。资料只作事实，按经过小时承接上次打算，优先回应亲历的互动。不得窥见主人心思、系统或远处事件。不要替主人行动。',
    human?'当前人形，可用语言、礼仪或自身选择表达，保留物种习性。首次可写 appearance，简述稳定外貌，不得另取姓名。':'当前原形，依物种用动作、气味或灵契表达，不说人话，不用人的肢体做事。',
    p.hp?'只写本回合能发生的细节，不预演战果。':'重伤，只能休养或微弱回应。',
    '境界、伤势、忠诚、认主、化形、技能、财物等由游戏结算，禁止改写或虚构。仅输出 JSON，name 与 form 必须照抄本名与当前形态。无新进展返回 {"name":"本名","form":"当前形态","unchanged":true}；有变化返回 {"name":"本名","form":"当前形态","text":"本轮经历","next":"打算","appearance":"人形外貌"}，text 含本名且为10至100字的亲历，next 为下一步意图，最多32字，appearance 可省略。'
  ];
  return [{role:'system',content:rules.join('\n')},{role:'user',content:JSON.stringify(facts)}];
}

export function canRetryPet(s,target){
  const {pet,failed,snapshot}=target;
  return s.beasts.includes(pet)&&bonded(pet)&&!s.flags?.dead&&!s.flags?.ascended&&
    pet.care.run===failed && failed.status==='失败' && failed.turn===s.turn &&
    failed.hour===hour(normalizeTime(s.time)) && snapshot===fingerprint(pet);
}

export async function evolvePets(s,{since,story,request,tracker,retry,onRetry,active=()=>true}){
  if(retry&&!canRetryPet(s,retry)) return;
  const turn=s.turn,now=hour(normalizeTime(s.time));
  const valid=()=>active()&&s.turn===turn&&hour(normalizeTime(s.time))===now&&!s.flags?.dead&&!s.flags?.ascended;
  const pets=retry?[retry.pet]:(s.beasts||[]).filter(b=>bonded(b)&&b.care?.run?.turn!==turn);
  for(const [i,b] of pets.entries()){
    if(!valid()) break;
    if(!bonded(b)||!s.beasts.includes(b)) continue;
    const messages=petMessages(s,b,since,story);
    if(retry) messages[0].content+='重试时核对姓名、形态和经过时间，不重复近事，没有变化请返回 unchanged。';
    const key=retry?.key||'pet-turn-'+b.id;
    const label=retry?.label||('灵兽演化 · '+b.name+' '+(i+1)+'/'+pets.length);
    const snapshot=fingerprint(b);
    const current=()=>valid()&&s.beasts.includes(b)&&bonded(b)&&snapshot===fingerprint(b);
    tracker.start(key,label);
    try{
      const result=await request(messages);
      if(!valid()||result?.aborted){tracker.fail(key,'已停止，保留原近况');break;}
      if(!current()) throw Error('灵兽状态已变');
      if(!result?.ok) throw Error(result?.error||'灵兽推演失败');
      const raw=JSON.parse(extractJsonText(result.text)),p=b.care;
      if(raw?.name!==b.name||raw.form!==p.form) throw Error('灵兽姓名或形态不符');
      const same=raw.unchanged===true;
      const text=clean(raw.text,100),next=clean(raw.next,32);
      if(!same){
        if(!text.includes(b.name)||text.length<10||!next||p.journal.some(e=>e.text===text))
          throw Error('近况不完整或重复');
        if(exceedsElapsed(text,Math.max(0,now-hour(normalizeTime(since||s.time))))||
          /突破至|晋升|渡劫成功|化作人形|变回原形|解除契约|新学会|寿元耗尽|陨落/.test(text)||
          (!p.hp&&/出战|扑杀|御空|奔袭/.test(text))) throw Error('近况与时间或状态不符');
        if(p.form==='human'&&!p.appearance) p.appearance=clean(raw.appearance,60);
        p.journal=[...p.journal,{turn,date:formatTime(s.time),form:p.form,text,next}].slice(-12);
      }
      p.run={turn,hour:now,status:same?'延续':'已演化'};
      tracker.finish(key,{response:result.text,changes:[same?'延续原状':text]});
    }catch(error){
      let again=null;
      if(current()){
        const failed=b.care.run={turn,hour:now,status:'失败'};
        const target={pet:b,key,label,failed,snapshot:fingerprint(b)};
        if(onRetry) again=()=>onRetry(target);
      }
      tracker.fail(key,error.message||'灵兽推演失败',again);
    }
  }
}
