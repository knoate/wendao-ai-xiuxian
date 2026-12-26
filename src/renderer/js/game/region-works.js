import { period } from './regional-events.js';
import { addTimeline, upsertFaction } from './state.js';

const projects = {
  ward: {name:'巡道阵', effect:'此地危险降低两级'},
  post: {name:'灵驿', effect:'从此地启程节省四点精力'}
};

export function alliance(state) {
  const map=state.map;
  const sect=map.nodes.find(n=>n.id===map.allyId && n.type==='sect' && n.status!=='ruined' && n.discovered!==false);
  if (!sect) return null;
  const name=sect.name.trim().slice(0,24);
  const reputation=state.factions?.find(f=>f.name===name)?.reputation || 0;
  return {name,reputation};
}

export function worksSummary(state,node) {
  const ally=alliance(state);
  return ['本区功绩 '+(state.map.merit || 0),
    ally && '协守宗门 '+ally.name+'（声望 '+ally.reputation+'）',
    ...Object.entries(projects).filter(([id])=>node.exploration?.[id])
      .map(([,p])=>p.name+'已建 · '+(node.status==='ruined'?'暂时失效':p.effect))
  ].filter(Boolean).join(' · ');
}

export function rewardService(state,amount) {
  const ally=alliance(state);
  const map=state.map;
  map.merit=(map.merit || 0)+amount;
  let note='本区功绩 +'+amount+'。';
  if (ally) {
    const result=upsertFaction(state,{name:ally.name,type:'sect',reputation:amount});
    if (result?.delta) note+=ally.name+'声望 +'+result.delta+'。';
  }
  return note;
}

export function worksOptions(state,node) {
  if (node.status==='ruined') return [];
  const map=state.map;
  const ally=alliance(state);
  const choices=[];
  if (node.type==='sect' && map.allyId!==node.id) {
    const locked=!!ally && map.allyPeriod===period(state.time);
    choices.push({id:'ally',label:locked?'下旬可更换协守宗门':(ally?'改与':'与')+node.name+'协守本区',disabled:locked});
  }
  const price=ally?.reputation>=10?8:12;
  for (const [id,p] of Object.entries(projects)) {
    if (node.exploration?.[id]) continue;
    choices.push({id,price,label:'建'+p.name+' · 2功绩 '+price+'灵石',
      disabled:(map.merit || 0)<2 || state.player.stones<price});
  }
  return choices;
}

// 仅由 exploreSite 在按当前地点和资源复核操作之后调用。
export function applyWorks(state,node,action) {
  const map=state.map;
  let text;
  if (action.id==='ally') {
    map.allyId=node.id;
    map.allyPeriod=period(state.time);
    text='与'+node.name+'协守本区，今后平患可增进该宗声望。';
  } else {
    const project=projects[action.id];
    map.merit-=2;
    state.player.stones-=action.price;
    node.exploration[action.id]=true;
    text=node.name+'建成'+project.name+'，'+project.effect+'。耗费二点功绩、'+action.price+'灵石。';
  }
  addTimeline(state,{kind:'world',title:action.id==='ally'?'宗门协守':'地方营建',text});
  return text;
}

