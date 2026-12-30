import {addLog,addSkill,recordSkillHistory,countItem,removeItem,upsertBeast,touch} from './state.js';
import {addProficiency} from './proficiency.js';
import {createSkillDef,getSkillDef} from './skills.js';
import {studyBan} from './legend.js';

export const cloneName='流影分身术';
export const puppetStyles={
  fang:{name:'裂锋',move:'破阵突袭',desc:'召出后连续四轮攻击当前目标'},
  guard:{name:'磐甲',move:'玄甲护身',desc:'召出后连续四轮为主人结盾'}
};

export function workshop(s){
  const p=s.player;
  const locked=s.flags?.dead||s.flags?.ascended||s.ending||s.battle?.active?'当前无法修习':p.mortal?'需先引气入体':'';
  const rows=[];
  if(!p.skills.includes(cloneName)&&!getSkillDef(s,cloneName)){
    rows.push({key:'clone',name:'参悟「'+cloneName+'」',cost:30,desc:'消耗 30 灵石。斗法时分身随你攻击三轮，同时只能维持一道。回合从施术当轮算起。',
      blocked:locked||studyBan(p,cloneName,cloneDef())||(p.stones<30?'灵石不足':'')});
  }
  for(const body of p.husks||[]){
    for(const [style,info] of Object.entries(puppetStyles)){
      const cost=20+body.realm*10;
      const name=body.species.slice(0,22)+'·'+info.name+'尸傀';
      const blocked=locked||(s.beasts.length>=40?'灵兽记录已满':s.beasts.some(b=>b.name===name)?'已有同型尸傀':
        !countItem(s,'beast_core')?'缺少一阶妖丹':p.stones<cost?'灵石不足':'');
      rows.push({key:style+':'+body.id,style,body,cost,name,blocked,desc:'消耗「'+body.name+'」遗骸、一阶妖丹 1 枚和 '+cost+' 灵石。'+info.desc+'，每场限召一具。'});
    }
  }
  return rows;
}
function cloneDef(){
  return createSkillDef({name:cloneName,kind:'active',mechanic:'summonClone',element:'wind',cost:12,power:20,
    desc:'以灵力凝出一道流影，从施术当轮起协攻三轮。'});
}
export function craftSummon(s,key){
  const row=workshop(s).find(r=>r.key===key);
  if(!row||row.blocked) return {ok:false,message:row?.blocked||'所需材料或状态已变化'};
  let message;
  if(key==='clone'){
    const def=cloneDef();
    if(!addSkill(s,cloneName)) return {ok:false,message:'当前无法参悟'};
    s.customSkills[cloneName]=def;
    recordSkillHistory(s,'learn',cloneName,def);
    message='习得「'+cloneName+'」';
  }else{
    const info=puppetStyles[row.style];
    const made=upsertBeast(s,{name:row.name,kind:'puppet',status:'bonded',species:row.body.species,
      location:s.location,abilities:[info.move],note:'以'+row.body.name+'的遗骸炼成。'+info.desc+'，在斗法的法宝召唤栏召出。'});
    if(!made?.created) return {ok:false,message:'未能收录尸傀'};
    if(!removeItem(s,'beast_core',1,'炼制尸傀',row.name)){
      s.beasts.splice(s.beasts.indexOf(made.beast),1);
      return {ok:false,message:'妖丹不足'};
    }
    made.beast.construct={style:row.style,realm:row.body.realm,source:row.body.id};
    s.player.husks.splice(s.player.husks.indexOf(row.body),1);
    addProficiency(s,'puppet',3);
    message='炼成「'+row.name+'」，傀儡熟练度 +3';
  }
  s.player.stones-=row.cost;
  message+='，灵石 −'+row.cost+'。';
  addLog(s,'story',message);
  touch(s);
  return {ok:true,message};
}
