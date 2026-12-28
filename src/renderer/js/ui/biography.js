import {worldOriginText} from '../game/birth-world.js';
import {el} from '../util/dom.js';
import {lifeSettings} from '../game/biography.js';

export function lifeRecord(state,preview=false){
  const b=state.biography;
  if(!b) return null;
  const past=state.chronicles?.oldDebt;
  const rows=b.bonds.map(person=>{
    const n=state.npcs.find(n=>n.name===person.name) || person;
    return el('div',{class:'bio-person'},el('b',{},n.name+' · '+n.relationship),
      el('span',{},[n.identity,n.age && n.age+'岁',n.realm,n.location,'好感 '+(n.affinity??0)].filter(Boolean).join(' · ')));
  });
  if(b.source==='ai') return el('section',{class:'bio-record'},
    el('b',{},[b.clan,b.temper].filter(Boolean).join(' · ')),
    b.prose?el('p',{style:'white-space:pre-line'},b.prose):el('p',{},'本局未撰写身世。'),
    b.wish?el('p',{},'心愿 · '+b.wish):null,
    b.timeline.length?el('details',{},el('summary',{},'前尘年谱'),
      ...b.timeline.map(e=>el('div',{class:'bio-year'},el('b',{},e.age+'岁'),el('span',{},e.text)))):null,
    rows.length?el('details',{},el('summary',{},'故人 · '+rows.length+' 人'),...rows):null,
    b.quest?el('p',{},'「'+b.quest+'」'+(past?.ending||b.story)):null,
    !preview && state.birthWorld?el('p',{},worldOriginText(state)):null);
  return el('section',{class:'bio-record'},
    el('b',{},b.clan+' · '+b.temper+' · '+lifeSettings.vow[1][b.vow]),
    !preview && state.birthWorld?el('p',{},worldOriginText(state)):null,
    el('p',{},'立志时 · '+b.effect),
    el('details',{open:preview},el('summary',{},'前尘年谱 · 修行 '+b.elapsed+' 年'),
      ...b.timeline.map(e=>el('div',{class:'bio-year'},el('b',{},e.age+'岁'),el('span',{},e.text)))),
    el('details',{},el('summary',{},'故人与家门 · '+rows.length+' 人'),...rows,
      b.departed.length?el('p',{},'故去 · '+b.departed.join('、')):null),
    el('p',{},'「'+b.quest+'」'+(past?past.ending:b.story)),
    el('small',{},state.chronicles?.heirloom?'家门旧事已了。':'在'+b.zone+'的任务簿 → 九州榜查看'+(past?'「经年故物」':'旧事委托'))
  );
}

