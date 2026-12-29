import {boundItem, inferItemType, storyItem} from './story-items.js';
import {createItemDef, equipmentQuality, ITEMS} from './stats.js';

function amount(raw){
  if(/^\d+$/.test(raw)) return Number(raw);
  const digits='零一二三四五六七八九';
  let total=0,part=0,digit=0,last=10000;
  for(const c of raw.replaceAll('两','二').replaceAll('〇','零')){
    if(digits.includes(c)){
      if(digit) return 0;
      digit=digits.indexOf(c);
    }else if(c==='万'){
      if(total || !(part+digit)) return 0;
      total=(part+digit)*10000;
      part=digit=0;
      last=10000;
    }else{
      const unit={十:10,百:100,千:1000}[c];
      if(!unit || unit>=last || (!digit && (unit!==10 || part))) return 0;
      part+=(digit||1)*unit;
      digit=0;
      last=unit;
    }
  }
  return total+part+digit;
}

const number='([0-9零〇一二两三四五六七八九十百千万]+)';
const quote=new RegExp('^(?:售价|标价|价格|单价|售卖价|兑换价)\\s*[:：]?\\s*(?:(?:下品)?灵石\\s*'+number+'\\s*[枚块颗]?|'+number+'\\s*[枚块颗]?\\s*(?:下品)?灵石)(?=$|[\\s，。；、,;！）])');
const shop=/万界(?:商铺|商店|商城|之商|交易所)/;

// 只读最近三次正文。玩家输入只用于确认商铺场景，不能自行指定商品或价格。
export function recentStories(history){
  const rows=[];
  let request='';
  for(const m of history.slice(-24)){
    if(m.role==='user') request=String(m.content||'');
    if(m.role!=='assistant') continue;
    const story=String(m.content||'').split('【抉择】')[0];
    const context=shop.test(request)||shop.test(story);
    rows.push({story,context});
    request='';
  }
  return rows.slice(-3).reverse();
}

function makeGoods(state,name,desc,price){
  let kind=inferItemType(name);
  if(/内丹$|妖丹$|兽丹$/.test(name)) kind='material';
  if(kind==='misc'){
    if(/诀$|心法$|功法$|经$|剑谱$|功法玉简/.test(name)||/功法秘籍/.test(desc)) kind='jade';
    else if(/药液$|药膏$|散$/.test(name)) kind='pill';
    else kind='material';
  }
  const raw={name,kind,desc:desc||'万界商铺陈列的货物。',source:'万界商铺',value:Math.max(1,Math.floor(price/2))};
  const item=storyItem(raw,createItemDef,equipmentQuality);
  if(!item) return null;
  const def=boundItem(item,state);
  if(kind==='pill' && !def.insight && !def.effect?.breakthrough &&
    /培元|增进修为|提升修为|增长修为|抵.{0,6}苦修/.test(name+desc)){
    delete def.effect;
    def.type='cultivation';
    def.training=Math.min(20,Math.ceil(price/6));
  }
  return def;
}

export function listedGoods(state,stories){
  const byName=new Map(Object.entries({...ITEMS,...state.customItems}).map(([id,d])=>[d.name,{id,def:d}]));
  const offers=new Map();
  for(const {story,context} of stories){
    const text=story.replace(/\*\*/g,'').replace(/\r/g,'');
    if(!shop.test(text) && /坊市|拍卖|当铺|商行|杂货铺/.test(text)) continue;
    const headings=[...text.matchAll(/【(《?[^\n】《》]{1,16}》?)】|[「《『]([^\n」》』]{1,16})[」》』]/g)];
    for(const [i,h] of headings.entries()){
      const name=(h[1]||h[2]).trim().replace(/^《(.+)》$/,'$1');
      if(!name || offers.has(name) || /[<>{}：:]/.test(name)) continue;
      const body=text.slice(h.index+h[0].length,Math.min(headings[i+1]?.index??Infinity,h.index+500))
        .replace(/^[\s，,、：:·—-]*(?:[（(][^）)\n]{1,16}[）)])?[\s，,、：:·—-]*/,'');
      const match=quote.exec(body);
      if(!match) continue;
      const rest=body.slice(match[0].length).replace(/^[。；，、,;\s]+/,'');
      const labeled=/^(?:说明|介绍|描述|功效)\s*[:：]/.test(rest);
      if(!context && !labeled) continue;
      const price=amount(match[1]||match[2]);
      if(!Number.isSafeInteger(price)||price<1||price>99999999) continue;
      const desc=labeled?rest.replace(/^[^：:]+[：:]\s*/,'').split(/\n/)[0].trim().slice(0,120):'';
      const known=byName.get(name);
      const def=known?.def||makeGoods(state,name,desc,price);
      if(!def||def.bound||def.unique||def.quest||def.manual||!['material','consumable','equipment','misc','manual'].includes(def.kind)) continue;
      const id=known?.id||def.id;
      if(!known && state.customItems?.[id]) continue;
      offers.set(name,{id,def,price:Math.max(price,def.value||0),reason:'万界商铺 · 剧情上架'});
    }
  }
  return [...offers.values()];
}
