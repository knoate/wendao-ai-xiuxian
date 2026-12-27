import { ACHIEVEMENT_MAP,evaluateAchievements } from './achievements.js';
import { collection,milestones } from './marks.js';
import { storyItem,boundItem } from './story-items.js';
import { createItemDef,equipmentQuality } from './stats.js';
import { addItem,addLog } from './state.js';

export const gifts=[['灵石 ×5','stones',5],['聚气丹','qi_pill'],['功法残篇','manual'],['法宝','artifact'],['破境丹','break_pill'],['破境丹 ×2','break_pill',2]];
export function settleDao(s){
  if(!s?.player || s.ending) return [];
  const newly=evaluateAchievements(s);
  for(const a of newly){
    if(s.daoQuiet) continue;
    const [,id,n=1]=gifts[ACHIEVEMENT_MAP[a.id].grade];
    if(id==='stones') s.player.stones+=n;
    else if(id==='manual'||id==='artifact'){
      const gift=id==='manual'
        ? {kind:'jade',name:a.name+'残篇',skillName:a.name+'诀',quality:'fine'}
        : {kind:'artifact',name:a.name+'印',bonus:{def:3,spirit:10},quality:'superior'};
      const def=storyItem({...gift,source:'大道留痕',desc:'达成「'+a.name+'」所得。'},createItemDef,equipmentQuality);
      if(!def || s.customItems[def.id] || Object.keys(s.customItems).length>=400){
        s.player.stones+=30;
        addLog(s,'system','道途奖励重名或图鉴已满，折为灵石 +30。');
      }else{
        s.customItems[def.id]=boundItem(def,s);
        addItem(s,def.id,1,'道途成就');
      }
    }else addItem(s,id,n,'道途成就');
  }
  const size=collection(s).size;
  for(const [n,name,desc] of milestones){
    if(n>size || (s.daoRank||0)>=n) continue;
    s.daoRank=n;
    if(s.daoSkipped?.includes('m'+n)) continue;
    if(n===10) s.player.stones+=100;
    if(n===30) addItem(s,'break_pill',3,'道途里程碑');
    addLog(s,'system','大道留痕 · '+name+' · '+desc);
  }
  return newly;
}
