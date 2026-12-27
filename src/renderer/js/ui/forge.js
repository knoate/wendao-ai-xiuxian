import { el } from '../util/dom.js';
import { uid } from '../util/id.js';
import { getApi } from '../core/api.js';
import { defaults, designPlan, shapes, runes, elements, ranks, rankPlan } from '../game/forge.js';
import { CRAFT_RECIPES, craftItem, maxCraftTimes } from '../game/economy.js';
import { equipItem, inventoryList, countItem } from '../game/state.js';
import { cultivateRelic, spiritTalk } from '../game/learning.js';
import { relicBond } from '../game/heritage.js';
import { natalLevel } from '../game/battle-paths.js';
import { EQUIP_QUALITIES, itemStatText, getItemDef } from '../game/stats.js';

const row=(...children)=>el('div',{class:'atelier-row'},...children);
const note=text=>el('div',{class:'atelier-note'},text);
const btn=(text,onclick,style='ghost')=>el('button',{class:style,onclick},text);
const input=(placeholder,value,max,update)=>el('input',{class:'input',placeholder,value,maxlength:max,
  'aria-label':placeholder,oninput:e=>update(e.target.value)});
const names=obj=>Object.fromEntries(Object.keys(obj).map(k=>[k,k]));

function blueprint(state,selection,show,run) {
  const d=selection.design??={...defaults};
  const base=CRAFT_RECIPES.find(r=>r.id==='craft_natal');
  const plan=designPlan(base,{...d,name:'',spirit:''});
  const select=(key,label,options)=>row(el('span',{},label),el('select',{class:'input','aria-label':label,
    onchange:e=>{d[key]=e.target.value;show();}},
    Object.entries(options).map(([value,title])=>el('option',{value,selected:d[key]===value},title))));
  const action=btn('铸造本命法宝',()=>{
    const result=craftItem(state,base.id,1,d);
    if (result.ok) {
      selection.forgePage=2;
      selection.relic=result.item.id;
      result.message+='品质 · '+EQUIP_QUALITIES[result.item.quality].name;
    }
    run(result);
  },'primary');
  action.disabled=!maxCraftTimes(state,plan);
  const guard=['鼎','钟','镜'].includes(d.shape);
  return el('div',{class:'dan-room'},
    row(el('strong',{},'铸器图谱'),note('本命 · 单件')),
    select('shape','器型',names(shapes)),
    select('main','主材',{beast_core:'妖丹 · 攻击 +3',spirit_herb:'凝露草 · 气血 +22'}),
    select('element','辅材',{thunder:'雷 · 妖丹引雷',fire:'火 · 妖丹催焰',ice:'冰 · 凝露化霜',metal:'金 · 凝露淬锋'}),
    select('rune','铭文',names(runes)),
    note(shapes[d.shape]+' · '+(guard?'护盾':d.shape==='葫芦'?'恢复气血':elements[d.element]+'系攻击')+'。'+runes[d.rune]+'。'),
    input('器名（可选）',d.name,12,v=>d.name=v),
    input('灵名（可选）',d.spirit,8,v=>d.spirit=v),
    el('div',{class:'atelier-cost'},...plan.inputs.map(i=>el('span',{class:countItem(state,i.id)<i.qty?'short':''},
      (i.id==='beast_core'?'妖丹 ':'凝露草 ')+countItem(state,i.id)+'/'+i.qty)),
      el('span',{class:state.player.stones<plan.stones?'short':''},plan.stones+' 灵石')),
    action);
}

function spirit(state,b,run) {
  const question=input('向器灵传念','',40,()=>{});
  const status=note('每回首次交谈信赖 +3，实战同胜 +5。信赖 70 后，护主盾额外 +4% 气血上限。');
  const chat=btn('传念',async()=>{
    const text=question.value.trim();
    if (!text) {status.textContent='请先写下想说的话。';return;}
    chat.disabled=true;
    status.textContent='灵识相接…';
    try {
      const context='你是修仙游戏中'+b.def.name+'的器灵'+b.spirit+'，性情'+b.trait+'，信赖'+b.trust+
        '。只用器灵口吻回复主人，限80字，不给奖励，不改变游戏状态。旧忆：'+b.memory.join('；');
      const result=await getApi().llm.chat(uid('spirit'),[{role:'system',content:context},{role:'user',content:text}],
        {route:'spirit',maxTokens:300,temperature:.75});
      if (!chat.isConnected) return;
      if (!result.ok || !result.text?.trim()) throw Error();
      run(spiritTalk(state,b.id,text,result.text));
    } catch {status.textContent='未收到回应，请检查模型设置后重试。';}
    finally {chat.disabled=false;}
  });
  return el('div',{class:'atelier-card'},row(el('strong',{},b.spirit),note(b.trait+' · 信赖 '+b.trust)),
    status,question,chat,el('details',{},el('summary',{},'器灵旧忆 · '+b.memory.length),
      ...b.memory.slice().reverse().map(note)));
}

function manage(state,selection,show,run) {
  const equipped=state.player.equipment.natal;
  const def=getItemDef(state,equipped);
  const list=inventoryList(state).filter(i=>i.slot==='natal');
  if (def) list.unshift({id:equipped,name:def.name,desc:def.desc,def});
  if (!list.length) return note('还没有本命法宝，可在「自由炼器」中铸造。');
  const item=list.find(i=>i.id===selection.relic)||list.find(i=>i.id===equipped)||list[0];
  const id=item.id;
  const b=relicBond(state,id);
  const plan=rankPlan(state,id);
  const mastery=natalLevel(state,id);
  const panel=el('div',{class:'dan-room'},
    el('select',{class:'input','aria-label':'选择法宝',onchange:e=>{selection.relic=e.target.value;selection.result='';show();}},
      list.map((i,n)=>el('option',{value:i.id,selected:i.id===id},(n+1)+' · '+i.name+(equipped===i.id?'（装备中）':'')))),
    row(el('strong',{},ranks[plan.rank]+' · '+item.name),note(EQUIP_QUALITIES[item.def.quality]?.name||'')),
    note(item.desc),note(itemStatText(item.def)),note('神通 · '+b.art+' ｜ 灵契 '+b.level+'/5 · 实战温养 '+mastery+'/10'));
  if (equipped!==id) {
    panel.append(btn('装备此宝',()=>run(equipItem(state,id)),'primary'));
    return panel;
  }
  const act=action=>()=>run(cultivateRelic(state,id,action));
  if (!b.bound) panel.append(btn('结契认主',act('bind'),'primary'));
  else {
    panel.append(note('实战催动获胜提升温养和灵契。灵契三层唤醒器灵，首次催动护主，调息缩短一回合。'));
    if (b.level<5) panel.append(btn('温养 · 妖丹 ×1',act('feed')));
    if (plan.next) {
      const advance=btn('进阶 · '+plan.next,act('advance'),'primary');
      advance.disabled=b.level<plan.level || mastery<plan.mastery || countItem(state,'beast_core')<plan.cores || state.player.stones<plan.stones;
      panel.append(note('每阶催动威力 +9 或护盾、回复比例 +1.5%。'),
        note('需灵契 '+plan.level+' · 实战 '+plan.mastery+' · 妖丹 '+countItem(state,'beast_core')+'/'+plan.cores+' · '+plan.stones+' 灵石'),advance);
    }
    if (b.awake) panel.append(spirit(state,b,run));
  }
  return panel;
}

export function forgeRoom(state,selection,show,changed) {
  const page=selection.forgePage||0;
  const run=result=>{
    selection.result=result.message;
    if (result.ok) changed();
    else show();
  };
  return el('section',{class:'atelier'},
    row(el('strong',{},'万器有灵'),note('器坊')),
    row(...['常规炼器','自由炼器','本命法宝'].map((name,i)=>btn(name,()=>{
      selection.forgePage=i;selection.result='';show();
    },page===i?'ghost selected':'ghost'))),
    page>0 && selection.result && el('div',{class:'atelier-result',role:'status'},selection.result),
    page===1 && blueprint(state,selection,show,run),
    page===2 && manage(state,selection,show,run));
}
