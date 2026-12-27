import { collection } from './marks.js';
import {runSummary} from './achievements.js';
import {addItem,addLog} from './state.js';

const seals = [
  ['dust','尘缘','历经一世','stones',20],
  ['blade','剑胆','斗法胜三场','heal_pill',3],
  ['promise','守诺','完成两项任务','stones',60],
  ['wild','洞玄','通关一次秘境','qi_pill',4],
  ['friend','同心','结交一位同伴','heal_pill',2,2],
  ['dao','问道','踏入第二个大境界','break_pill',1],
  ['sky','天门','飞升','break_pill',2]
];
const labels={stones:'灵石',heal_pill:'疗伤丹',qi_pill:'聚气丹',break_pill:'破境丹'};

export function lives(state){
  const last=state.lineage || {};
  const count=Math.max(0,Math.floor(Number(last.count)||0));
  const s=runSummary(state);
  const earned=[!!state.ending,s.battlesWon>=3,s.questsDone>=2,s.dungeonClears>=1,
    s.companions>=1,s.realmIndex>=1,!!state.flags?.ascended];
  const options=seals.map(([id,name,goal,item,qty,extra],i)=>({
    id,name,goal,item,qty,extra,old:last.unlocked?.includes(id)===true,met:earned[i],
    effect:labels[item]+' +'+qty+(extra?'、聚气丹 +'+extra:'')
  }));
  if(collection(state).size>=100 && !state.daoSkipped?.includes('m100')) options.push({id:'great',name:'大道',goal:'收集 100 项成就',item:'break_pill',qty:2,extra:2,old:true,effect:'破境丹 +2、聚气丹 +2'});
  return {count,options,history:Array.isArray(last.history)?last.history:[],chosen:options.find(o=>o.id===last.chosen),
    record:{name:s.name,realm:s.realm,age:s.age,ending:state.ending?.title,wins:s.battlesWon,life:count+1}};
}

// 只沿结局生成新分支，重读旧档不会给原档叠加奖励。
export function inheritLife(previous,next,id){
  if(!previous?.ending || next.lineage || previous===next || next.turn!==0) return false;
  const {options,record,history}=lives(previous);
  const unlocked=options.filter(o=>o.old || o.met).map(o=>o.id);
  const seal=options.find(o=>o.id===id && unlocked.includes(id));
  if(!seal) return false;
  const marks=[...collection(previous)];
  next.daoRank=previous.daoRank||0;
  next.daoSkipped=[...(previous.daoSkipped||[])];
  next.daoQuiet=!!previous.daoQuiet;
  next.player.daoFate=marks.length>=80 && !next.daoSkipped.includes('m80');
  next.lineage={marks,count:record.life,unlocked,chosen:id,history:[record,...history].slice(0,100)};
  if(seal.item==='stones') next.player.stones+=seal.qty;
  else addItem(next,seal.item,seal.qty,'前世遗泽');
  if(seal.extra) addItem(next,'qi_pill',seal.extra,'前世遗泽');
  const bonus=[3,10,30,60,100].filter(n=>record.life>=n).length*10+(marks.length>=130 && !next.daoSkipped.includes('m130')?100:0);
  next.player.stones+=bonus;
  const text=`第 ${record.life+1} 世 · 前尘犹记，${record.name}于${record.realm}迎来「${record.ending}」。承「${seal.name}」印，${seal.effect}${bonus?'，百世谱另赠灵石 +'+bonus:''}。`;
  addLog(next,'system',text);
  return text;
}
