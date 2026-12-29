import { cultivation, normalizeDestiny } from './npc-destiny.js';
import { dailyStudy, recordRise } from './ensemble.js';
import { equipProfile } from './foundation.js';
import { autoNpcSkills, autoNpcTraits } from './npcs.js';
import { npcFactionBlock, syncFactions } from './faction-book.js';
import { roadRoute } from './journey.js';

export const kinRule='亲属有自己的生计和目标。结合上次打算、资质、勤勉、当地机会与实际经过的时间决定进展，不必每次变化，也不必围绕玩家。仅亲属可在该条近况中附加 "kinAction"，原样选取本人“可选行动”中的一个字符串。无合适行动就省略，不得与 unchanged 同用。修炼只积累功行，冲关时按根基和机缘判断成败。只在文字中写缘由与经过，不宣告结果或越权改档，实际变化由所选行动结算。';

function progress(n){
  return n.destiny?.realm===n.realm && Number.isSafeInteger(n.destiny.effort) ? n.destiny.effort : 0;
}

// 生成请求和落档共用清单。等候模型期间，宗门最后一个名额可能已被别人占用。
function options(s,n){
  const choices=[];
  const days=n.kin.elapsedDays;
  if(!Number.isInteger(days) || days<1 || days>365 || n.dreamDelay>0 ||
     /重伤|病重|卧病|昏迷/.test(n.status)) return choices;
  if(n.realm==='凡人' && n.kin.apprentice && n.age>=n.kin.entryAge){
    choices.push({label:'入道'});
  }
  const path=cultivation(n);
  if(path){
    if(progress(n)<path.need) choices.push({label:'修炼',path});
    else choices.push({label:'冲关成功',path},{label:'冲关受阻',path});
  }
  if(!(n.age>=16) || n.kin.secluded || n.companion || n.status==='闭关' || !n.location) return choices;
  const parts=n.location.split(' · ');
  const maps=[s.map,...Object.values(s.regions||{})];
  // 开局地点可能写作「地域 · 门派」，同行后也可能停在「门派 · 丹房」。
  const matches=p=>p.name===parts.at(-1) ||
    (p.name===parts[0] && p.places?.some(room=>room.name===parts.at(-1)));
  const map=maps.find(m=>m?.nodes?.some(matches));
  const from=map?.nodes.find(matches);
  const place=from?.name||parts.at(-1);
  if(!n.faction && path){
    for(const r of s.factionBook||[]){
      if(r.type==='sect' && r.status!=='ruined' && (r.seat||r.name)===place &&
         !npcFactionBlock(s,{name:n.name,realm:n.realm,faction:r.name})){
        choices.push({label:'拜入·'+r.name,sect:r.name});
      }
    }
  }
  if(s.quests?.some(q=>q.npc===n.name && ['active','ready'].includes(q.status))) return choices;
  for(const id of from?.links||[]){
    const to=map.nodes.find(p=>p.id===id);
    if(!to || to.status==='ruined' || to===from) continue;
    const route=roadRoute({...map,currentId:from.id},to,{travel:1});
    if(route && route.days<=days) choices.push({label:'前往·'+to.name,destination:to.name});
  }
  return choices;
}

export function kinContext(s,n){
  if(!n.kin) return;
  const path=cultivation(n);
  return {
    亲缘:s.biography?.family?.find?.(r=>r.name===n.name)?.relationship||n.relationship,
    年龄:n.age,隐修:n.kin.secluded,可用天数:n.kin.elapsedDays||0,
    勤勉:n.way?.diligence,资质:n.foundation?.aptitude,
    修行:path && {积累:progress(n),所需:path.need,下一境:path.target,冲关参考胜算:path.chance+'%'},
    可选行动:options(s,n).map(c=>c.label)
  };
}

export function applyKinAction(s,n,label){
  const action=n.kin && options(s,n).find(c=>c.label===label);
  if(!action) return '';
  const {path,sect,destination}=action;
  let result;
  if(label==='入道'){
    n.way=n.kin.apprentice;
    delete n.kin.apprentice;
    n.realm='炼气期一层';
    n.elements=n.kin.elements;
    equipProfile(n,n.kin.seed,true);
    delete n.elements;
    if(!n.skills?.length) n.skills=autoNpcSkills(n);
    if(!n.traits?.length) n.traits=autoNpcTraits(n);
    result='引气入体，初入炼气期一层。';
  }else if(label==='修炼'){
    let effort=progress(n);
    const before=effort;
    for(let day=0;day<n.kin.elapsedDays && effort<path.need;day++) effort+=dailyStudy(n);
    n.destiny??=normalizeDestiny();
    n.destiny.realm=n.realm;
    n.destiny.effort=Math.min(path.need,effort);
    result='修炼积累增加'+(n.destiny.effort-before)+'，现为'+n.destiny.effort+'/'+path.need+'。';
  }else if(path){
    const success=label==='冲关成功';
    n.destiny.effort=success?0:Math.floor(path.need/2);
    if(success){
      n.destiny.realm=n.realm=path.target;
      if(n.course) n.course.insight=0;
    }
    result=success?'突破至'+path.target+'。':'冲击'+path.target+'未果，重新巩固根基。';
    if(s.ensemble) recordRise(s,n,s.time,n.name+result,success);
  }else if(sect){
    n.faction=sect;
    result='拜入'+sect+'门下。';
  }else if(destination){
    n.location=s.map?.nodes?.some(p=>p.id===s.map.currentId && p.name===destination) &&
      s.location?.endsWith(' · '+destination) ? s.location : destination;
    delete n.sceneAbsentAt;
    if(n.inferred) delete n.inferred.location;
    result='抵达'+destination+'。';
  }
  n.kin.elapsedDays=0;
  if(n.faction) syncFactions(s);
  return result;
}
