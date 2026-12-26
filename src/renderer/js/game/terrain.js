import { currentMapNode } from './map.js';

const beasts=['青瞳妖狼','赤鳞蟒','玄甲岩熊','噬魂蛛'];
const siteSeed=(map,node)=>Array.from(map.zone+'|'+node.id).reduce((n,c)=>(31*n+c.codePointAt(0))>>>0,0);

export function terrain(state,node=currentMapNode(state.map)) {
  const seed = siteSeed(state.map,node);
  const grade = node.exploration?.cave ? 5 : 1+seed%5;
  const wild = ['wilds','secret','ruin'].includes(node.type);
  const beast = wild ? beasts[seed%4] : '';
  const tracks = (node.links || []).map(id=>state.map.nodes.find(n=>n.id===id))
    .filter(n=>n?.discovered!==false && n?.type==='wilds' && n.danger>=3)
    .map(n=>({from:n.name,name:beasts[siteSeed(state.map,n)%4]}));
  return {grade,beast,tracks,bonus:grade*10};
}
