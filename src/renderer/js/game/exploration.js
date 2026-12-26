import { terrain } from './terrain.js';
export { terrain } from './terrain.js';
import { worksOptions, worksSummary, rewardService, applyWorks } from './region-works.js';
import { activeEvent, regionalEvent } from './regional-events.js';
import { currentMapNode, currentMapPlace } from './map.js';
import { getItemDef, staminaOf } from './stats.js';
import { addItem, removeItem, addLog, advanceHours, spendStamina, touch, gainExp, addMapNodes } from './state.js';
import { dayNumber, gatherAtNode, searchRuin } from './location-actions.js';
import { addProficiency } from './proficiency.js';

const lessons = {
  library: ['研读符经','talisman'], alchemy: ['观摩炼丹','alchemy'],
  training: ['演武凝气'], courtyard: ['静室入定']
};

function roads(map, start, range, secrets=false, target=null) {
  const nodes = new Map(map.nodes.map(n=>[n.id,n]));
  const seen = new Set([start.id]);
  const parents=new Map();
  const queue = [[start,0]];
  for (const [node,d] of queue) {
    if (d >= range) continue;
    for (const id of node.links || []) {
      const next=nodes.get(id);
      if (!next?.links?.includes(node.id) || seen.has(id) || (!secrets && next.status==='secret' && next.discovered===false)) continue;
      parents.set(next,node);
      if (next===target) {
        const path=[];
        for (let cursor=next;cursor!==start;cursor=parents.get(cursor)) path.unshift(cursor);
        return path;
      }
      seen.add(id);
      queue.push([next,d+1]);
    }
  }
  return queue.slice(1).map(([n])=>n);
}

const perception=player=>Math.min(5,2+Math.floor(player.realm/2));

export function siteInfo(state,node=state.map && currentMapNode(state.map)) {
  if (!node) return '';
  const {grade,bonus,beast,tracks}=terrain(state,node);
  const event=regionalEvent(state,node);
  const target=state.map.nodes.find(n=>n.id===state.map.treasureId);
  return ['灵脉'+['','凡','下','中','上','极品'][grade]+' · 吐纳 +'+bonus+'%',
    worksSummary(state,node),
    event && event.title+(event.resolved?'（已平息）':' · 余'+event.remaining+'日 · '+event.effect),
    beast && beast+'出没'+(node.type==='wilds' && node.danger>=3?'（游荡至邻地）':''),
    tracks.length ? '游荡兽踪：'+tracks.map(t=>t.from+'的'+t.name).join('、'):'',
    node.exploration?.chance==='open' && '残阵中留有一缕灵光，可取其一',
    node.exploration?.cleared && '除妖已结',
    target && '藏宝图指向「'+target.name+'」'].filter(Boolean).join(' · ');
}

export function fieldOptions(state) {
  const {map,player}=state;
  const node=currentMapNode(map);
  if (!node || state.flags.dead || state.flags.ascended) return [];
  const data=node.exploration || {};
  const today=dayNumber(state.time);
  const {beast,tracks}=terrain(state,node);
  const range=perception(player);
  const nearby=roads(map,node,range,true).filter(n=>n.discovered===false);
  const region=roads(map,node,Infinity);
  const options=[];
  const offer=(id,label,days=0)=>options.push({id,label:label+(days>0?' · '+days+'日后':''),disabled:days>0});
  const event=activeEvent(state,node);
  if (event?.action) offer(event.key,event.action);
  const place=currentMapPlace(map);
  if (!data.scanned || nearby.length || (place && !data.scannedPlaces?.includes(place.id))) offer('scan','神识探查 '+range+' 重山路 · 5精力');
  offer('breath','灵脉吐纳 · 6精力',data.breath===today?1:0);
  for (const [key,period,label] of [['gather',2,/矿/.test(node.name)?'采矿':'采药'],['ruinSearch',3,'搜寻遗迹']]) {
    if (key==='gather' ? !['wilds','secret'].includes(node.type) : node.type!=='ruin') continue;
    const last=data[key] || state.flags[key];
    offer(key,label+' · 8精力',last?.nodeId===node.id?period+last.day-today:0);
  }
  if (data.chance==='open') {
    offer('insight','参悟残阵 · 阵法 +3');
    offer('salvage','取走阵心 · 地图玉简');
  }
  if ((beast || tracks.length) && !data.cleared) offer('hunt','除妖悬赏 · 胜得灵石');
  if (['secret','ruin'].includes(node.type)) offer('dungeon',state.dungeon?.status==='active'?'续探已有秘境':'深入探境');
  if (node.type==='sect' && lessons[currentMapPlace(map)?.type]) offer('lesson',lessons[currentMapPlace(map).type][0]+' · 6精力',data.lesson===today?1:0);
  if (['town','market'].includes(node.type)) {
    offer('buyChart','购藏宝图 · 12灵石');
    offer('buyJade','购地图玉简 · 18灵石');
  }
  const item=re=>state.inventory.find(i=>i.qty>0 && re.test(getItemDef(state,i.id)?.name))?.id;
  const jade=item(/地图玉简|舆图玉简/);
  const chart=item(/藏宝图/);
  const targets=region.filter(n=>!n.exploration?.dug);
  if (jade && region.some(n=>n.discovered===false)) options.push({id:'jade',label:'参阅地图玉简',item:jade,region});
  if (chart && !map.treasureId && targets.length) options.push({id:'chart',label:'解读藏宝图',item:chart,target:targets.at(-1)});
  if (map.treasureId===node.id && !data.dug) offer('dig','掘取遗藏');
  return [...options,...worksOptions(state,node)];
}

export function exploreSite(state,id) {
  const action=fieldOptions(state).find(a=>a.id===id && !a.disabled);
  const fail=message=>({ok:false,message});
  if (!action) return fail('此刻无法进行该行动。');
  if (id==='gather') return gatherAtNode(state);
  if (id==='ruinSearch') return searchRuin(state);
  if (id==='dungeon') return {ok:true,dungeon:true};
  const {map,player}=state;
  const node=currentMapNode(map);
  const data=node.exploration ??= {};
  const {grade,beast,tracks,bonus}=terrain(state,node);
  const cost=id==='scan'?5:['breath','lesson'].includes(id)?6:0;
  if (staminaOf(player)<cost) return fail('精力不足，请先调息。');
  let message;
  const event=activeEvent(state,node);
  if (id===event?.key && event.kind==='wave') {
    if (player.hp<=1) return fail('气血不足，请先休整。');
    return {ok:true,encounter:{name:(beast || '赤瞳妖狼')+'王',tier:Math.max(1,node.danger || 1),
      siteId:node.id,zone:map.zone,regionalKey:event.key,desc:'群兽自山谷涌来，唯有击退兽王才能保住山道。'}};
  }
  if (id==='hunt') {
    if (player.hp<=1) return fail('气血不足，请先休整。');
    return {ok:true,encounter:{name:beast || tracks[0].name,tier:Math.max(0,node.danger-1),
      siteId:node.id,zone:map.zone,desc:node.name+'附近妖患未平，乡民悬赏求援。'}};
  }
  if (['ally','ward','post'].includes(id)) {
    message=applyWorks(state,node,action);
  } else if (id===event?.key && event.kind==='shortage') {
    if (!removeItem(state,'spirit_herb',3,'捐药',node.name)) return fail('需携带三株凝露草。');
    data.resolvedEvent=event.key;
    player.stones+=30;
    message='送去三株凝露草，药荒缓解，乡民回赠三十灵石。'+rewardService(state,2);
  } else if (id==='insight' || id==='salvage') {
    data.chance=id;
    if (id==='insight') {
      const art=addProficiency(state,'formation',3);
      message='阵纹随灵光消散，阵法熟练度 +'+art.gained+'。';
    } else {
      addItem(state,'map_jade',1);
      message='阵眼下埋着一枚地图玉简，取出后残阵散去。';
    }
  } else if (id==='buyChart' || id==='buyJade') {
    const chart=id==='buyChart';
    const price=chart?12:18;
    if (player.stones<price) return fail('灵石不足。');
    player.stones-=price;
    addItem(state,chart?'treasure_chart':'map_jade',1);
    message='花费'+price+'灵石购得'+(chart?'藏宝图':'地图玉简')+'。';
  } else if (id==='chart' || id==='jade' || id==='scan') {
    const reveal=id==='scan'?roads(map,node,perception(player),true)
      :action.region || roads(map,node,Infinity,false,action.target);
    if (action.item) removeItem(state,action.item,1);
    map.surveyed=true;
    const names=reveal.filter(n=>n.discovered===false).map(n=>n.name);
    for (const n of reveal) n.discovered=true;
    if (id==='chart') {
      map.treasureId=action.target.id;
      message='循图寻宝，遗藏位于'+action.target.name+'。';
    } else {
      if (id==='scan' && !data.scanned && node.type==='wilds') {
        const name=node.name.slice(0,30)+'·藏月洞府';
        if (addMapNodes(state,[{name,type:'secret',danger:Math.min(5,node.danger+1),desc:'石壁水幕之后，隐约可见前人留下的聚灵阵。'}]).length) {
          map.nodes.at(-1).exploration={cave:true};
          names.push(name);
        }
      }
      message=names.length?'探明'+names.join('、')+'。':'神识扫过四野，未见新路。';
      if (id==='scan') {
        if (!data.scanned && ['secret','ruin'].includes(node.type)) {
          data.chance='open';
          message+='石缝间浮现残阵，可参悟阵纹或取走阵心。';
        }
        data.scanned=true;
        const place=currentMapPlace(map);
        if(place && !data.scannedPlaces?.includes(place.id)){
          (data.scannedPlaces??=[]).push(place.id);
          message+='已查探'+place.name+'。';
        }
      }
    }
  } else if (id==='dig') {
    data.dug=true;
    delete map.treasureId;
    player.stones+=15+grade*3;
    addItem(state,'heal_pill',1);
    message='挖出古修石匣，得灵石'+(15+grade*3)+'枚、疗伤丹一枚。';
  } else {
    data[id]=dayNumber(state.time);
    const lesson=id==='lesson' && lessons[currentMapPlace(map).type];
    if (lesson?.[1]) {
      const art=addProficiency(state,lesson[1],2);
      message=lesson[0]+'，熟练度 +'+art.gained+'。';
    } else {

      const events=gainExp(state,lesson?12:(10+bonus/10)*(event?.kind==='surge'?2:1));
      message=(lesson?lesson[0]:'引灵入体')+'，'+events.join(' ');
    }
  }
  if (cost) {
    spendStamina(state,cost);
    advanceHours(state,id==='scan'?1:4);
  }
  addLog(state,'map',node.name+' · '+message);
  touch(state);
  return {ok:true,message};
}

export function settleSiteHunt(state,encounter,winner) {
  const node=currentMapNode(state.map);
  if (!node || !encounter.siteId || encounter.siteId!==node.id || encounter.zone!==state.map.zone || winner!=='player') return;
  if (encounter.regionalKey) {
    const event=activeEvent(state,node);
    if (event?.kind!=='wave' || event.key!==encounter.regionalKey) return;
    (node.exploration ??= {}).resolvedEvent=event.key;
    state.player.stones+=24;
    const note=node.name+'兽潮退去，山道恢复，获二十四灵石。'+rewardService(state,2);
    addLog(state,'map',note);
    touch(state);
    return note;
  }
  if (node.exploration?.cleared) return;
  (node.exploration ??= {}).cleared=true;
  const stones=8+4*node.danger;
  state.player.stones+=stones;
  const note=node.name+'妖患已平，领取悬赏'+stones+'灵石。'+rewardService(state,1);
  addLog(state,'map',note);
  touch(state);
  return note;
}

