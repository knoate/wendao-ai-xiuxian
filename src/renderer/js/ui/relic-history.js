import { recoverVolume } from '../game/learning.js';
import { el } from '../util/dom.js';
import { toast } from './modal.js';
import { getItemDef } from '../game/stats.js';
import { addLog, touch } from '../game/state.js';
import { appraise, canShow, hostile, recognize, conceal, possessions, notable,
  anomalies, repair, lineageTree } from '../game/relic-history.js';

const selection = new WeakMap();

export function evolutionJournal(state, changed) {
  const box = el('div',{class:'relic-journal'});
  const finish = msg => {
    if (!msg) return;
    addLog(state,'story',msg);
    touch(state);
    toast(msg,'info',4000);
    changed();
  };
  const button = (label,run) => el('button',{class:'ghost small',onclick:run},label);
  const panel = (title,...children) => el('section',{class:'heritage-panel'},el('strong',{},title),...children);
  const note = s => el('div',{class:'item-desc'},s);
  const hunt = state.relicHunt;
  if (hunt) box.append(panel('暗流 · 有人尾随',
    note(hunt.npc+'盯上了「'+hunt.name+'」。第 '+(hunt.turn+2)+' 回合起，在'+hunt.location+'以外推进剧情可能遭到截杀。'),
    button('隐匿行踪',()=>finish(conceal(state)))));

  const lead=state.lostVolume;
  if (lead) box.append(panel('藏卷线索 · '+lead.skill,
    note(lead.npc+'指引你携原卷前往'+lead.place+'。'),
    button('查找佚卷',()=>{
      const result=recoverVolume(state);
      if (result.ok) finish(result.message);
      else toast(result.message,'warn');
    }),
    button('放下线索',()=>{ delete state.lostVolume; finish('暂且放下「'+lead.skill+'」的寻卷线索。'); })));
  const held = possessions(state);
  const treasures = held.filter(id=>state.customItems?.[id] || notable(state,id));
  if (treasures.length) {
    const pick = el('select',{'aria-label':'选择宝物'},...treasures.map(id=>{
      const def=getItemDef(state,id);
      return el('option',{value:id},def.name+(state.customItems?.[id] && !def.appraisal?' · 未鉴定':''));
    }));
    const detail = el('div');
    const show = () => {
      const id = pick.value;
      selection.set(state,id);
      const d = getItemDef(state,id);
      detail.replaceChildren(note(d.desc || '来历未详'));
      if (d.source) detail.append(note('来历 · '+d.source));
      if (d.acquired) detail.append(note('初得 · 第 '+d.acquired.turn+' 回 '+d.acquired.location));
      if (d.appraisal) detail.append(note('鉴定 · '+d.appraisal.finding));
      else if (state.customItems?.[id]) detail.append(button('鉴定隐藏属性',()=>{
        const result=appraise(state,id);
        if (result.ok) finish(result.message);
        else toast(result.message,'warn');
      }));
      if (d.volume) detail.append(note('向好感达到 30 的在场人物展示未集齐的残卷，有机会打听佚卷下落。'));
      const witnesses = (state.relicWitnesses || []).filter(e=>e.id===id);
      if (witnesses.length) detail.append(note('识得此宝 · '+witnesses.map(e=>e.npc).join('、')));
      const locals = (state.npcs || []).filter(n=>canShow(state,n,id));
      if (notable(state,id) && !hunt) {
        if (locals.length) {
          const npcPick = el('select',{'aria-label':'示宝对象'},...locals.map((n,i)=>
            el('option',{value:String(i)},n.name+(hostile(n)?' · 有夺宝风险':''))));
          const action = button('',()=>finish(recognize(state,locals[Number(npcPick.value)],id,true)));
          const warn = ()=>{action.textContent=hostile(locals[Number(npcPick.value)])?'冒险示宝 · 将引来追踪':'向此人示宝';};
          npcPick.onchange=warn;
          warn();
          detail.append(npcPick,action);
        } else detail.append(note('附近暂无可示宝的人物。'));
      }
      const entries=(state.relicRecords || []).filter(e=>e.id===id);
      if (entries.length) detail.append(el('details',{},el('summary',{},'查看此物履历 · '+entries.length),...entries.reverse().map(renderEntry)));
    };
    if (treasures.includes(selection.get(state))) pick.value=selection.get(state);
    pick.onchange=show;
    box.append(panel('鉴宝与示宝',pick,detail));
    show();
  } else box.append(panel('鉴宝与示宝',note('获得剧情物品或稀有宝物后，可在这里鉴定、查阅来历和示宝。')));

  const issues=anomalies(state);
  box.append(panel('存档核对 · '+(issues.length?issues.length+' 项待查':'未发现可识别异常'),
    ...issues.map(e=>note(e.label)),
    issues.some(e=>e.fix) ? button('按现有记录修复 '+issues.filter(e=>e.fix).length+' 项',()=>{
      const fixed=repair(state);
      if (fixed.length) finish('已修复 '+fixed.length+' 项。');
    }) : null));

  const family=state.player.skills.map(n=>lineageTree(state,n));
  const inheritances=Object.entries(state.player.transmissions || {});
  box.append(el('details',{class:'heritage-panel'},el('summary',{},'传承谱 · '+family.length+' 门'),
    ...inheritances.map(([legacy,n])=>note(legacy+' · '+n)),
    ...family.map(note)));
  const rows=[...(state.relicRecords || []),...(state.skillHistory || []).map(h=>({
    turn:h.turn,name:h.name,action:({learn:'习得',save:'存谱',grant:'传授',define:'定法',update:'调整'})[h.action] || '技能变更'
  }))].reverse().sort((a,b)=>b.turn-a.turn);
  box.append(panel('演化履历',note('保留最近 180 条物品记录与 60 条功法记录。'),
    el('div',{class:'journal-log'},...rows.map(renderEntry))));
  return box;
}

function renderEntry(row) {
  const qty=row.qty ? ' '+(row.qty>0?'+':'')+row.qty : '';
  return el('div',{class:'journal-entry'},
    el('span',{class:'muted'},'第 '+row.turn+' 回 · '+row.action+qty),
    el('span',{},row.name+(row.location?' · '+row.location:'')),
    row.detail ? el('span',{class:'item-desc'},row.detail) : null);
}
