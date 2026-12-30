import { formatDate } from './time.js';
import { weatherOf } from './weather.js';

export const localSceneRule = [
  '可选 localScene 只记录主角本轮结束时亲见的周边和实际天候变化。无依据省略，不为填表编造。',
  '"localScene":{"location":"结算后所在原名","sky":"雨势渐停，天空放晴","spots":[{"dir":"东","name":"石桥","quote":"东边石桥下传来水声"}]}',
  'sky 和 quote 必须逐字摘录本轮正文，限48字。sky 只摘最终天况，须明确晴、阴、雨、雷雨、大风、雪或雾。禁止用预报、旧事、异地传闻、术法异象。spots 为当前可见地标全表，最多8处，方位用东南西北、四隅或近处，名称须在摘录内。离开原场景且无可见地标可传空数组。局部地标不用 mapAdd。'
].join('\n');

const directions=['北','东北','东','东南','南','西南','西','西北','近处'];
const valid=(v,n)=>typeof v==='string' && v.trim() && v.length<=n && !/[<>\r\n]/.test(v);
function spotsOf(rows){
  const spots=[];
  if(Array.isArray(rows)) for(const r of rows.slice(0,8)){
    if(!directions.includes(r?.dir)||!valid(r.name,12)||!valid(r.quote,48)||
      !r.quote.includes(r.name)||spots.some(x=>x.name===r.name)) continue;
    spots.push({dir:r.dir,name:r.name,quote:r.quote});
  }
  return spots.sort((a,b)=>directions.indexOf(a.dir)-directions.indexOf(b.dir));
}

export function readScene(raw){
  if(!valid(raw?.location,40)) return null;
  const out={location:raw.location};
  if(valid(raw.sky,48)) out.sky=raw.sky;
  const spots=spotsOf(raw.spots);
  if(spots.length || raw.spots?.length===0 && Array.isArray(raw.spots)) out.spots=spots;
  return out.sky || out.spots ? out : null;
}

export function nearby(s){
  const scene=s.localScene;
  return scene && scene.location===s.location && scene.date===formatDate(s.time) ? spotsOf(scene.spots) : [];
}

// Check the surrounding sentence too, so a quote cut out of a forecast is insufficient.
function witnessed(sentences,quote){
  return sentences.some(line=>line.includes(quote) &&
    !/听说|据说|传闻|听闻|预报|明日|明天|将要|即将|或许|可能|似乎要|若是|回忆|当年|昨日|梦中|幻象|雷劫|施展|术法|阵法|并未|没有|不曾|尚未/.test(line));
}

const skies=[
  ['clear',/放晴|转晴|晴空|晴朗|晴天|天晴/],['cloudy',/转阴|阴云密布|阴沉下来|阴天/],
  ['storm',/雷雨|电闪雷鸣|雷电交加/],['snow',/下起.*雪|飘雪|大雪纷飞|雪花飘/],
  ['wind',/刮起大风|狂风大作|大风骤起/],['fog',/起雾|浓雾弥漫|雾气升腾/],
  ['rain',/下起.*雨|细雨绵绵|大雨倾盆|雨水落下|暴雨如注/]
];

export function settleLocalScene(s,raw,story){
  const scene=readScene(raw), changes=[];
  if(!scene || scene.location!==s.location || !story) return changes;
  const lines=String(story).split(/[。！？\n]/);
  if(scene.sky && witnessed(lines,scene.sky)){
    const id=skies.find(([,re])=>re.test(scene.sky))?.[0];
    if(id && id!==s.weather?.id){
      s.weather={id,daysLeft:1};
      changes.push('天色转'+weatherOf(s).name);
    }
  }
  if(scene.spots){
    const spots=scene.spots.filter(p=>witnessed(lines,p.quote) &&
      (p.dir==='近处'||p.quote.includes(p.dir)));
    if(spots.length || !scene.spots.length){
      s.localScene={location:s.location,date:formatDate(s.time),spots};
      if(spots.length) changes.push('周边见闻 · '+spots.map(p=>p.name).join('、'));
    }
  }
  return changes;
}
