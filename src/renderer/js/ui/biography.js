import {el} from '../util/dom.js';
import {vowDetail,familyToday} from '../game/biography.js';

export function lifeRecord(state,preview=false){
  const b=state.biography;
  if(!b) return null;
  const past=state.chronicles?.oldDebt;
  const family=familyToday(state);
  const rows=b.bonds.filter(person=>!family.some(r=>r.name===person.name)).map(person=>{
    const n=state.npcs.find(n=>n.name===person.name) || person;
    return el('div',{class:'bio-person'},el('b',{},n.name+' · '+n.relationship),
      el('span',{},[n.identity,n.age && n.age+'岁',n.realm,n.location,'好感 '+(n.affinity??0)].filter(Boolean).join(' · ')));
  });
  if(b.source==='ai') return el('section',{class:'bio-record'},
    b.tone?el('div',{class:'field-hint'},'人生底色 · '+b.tone):null,
    el('b',{},[b.clan,b.household,b.temper].filter(Boolean).join(' · ')),
    b.prose?el('p',{style:'white-space:pre-line'},b.prose):el('p',{},'本局未撰写身世。'),
    family.length?el('details',{open:preview},el('summary',{},(preview?'开局亲族':'亲族近况')+' · '+family.length+' 人'),
      ...family.map(r=>el('div',{class:'bio-person'},el('b',{},[r.relationship,r.name].filter(Boolean).join(' · ')),
        el('span',{},[r.status,r.location,r.age&&r.age+'岁',r.realm,r.rootLabel,r.faction,r.secluded?'隐修':'',r.note].filter(Boolean).join(' · ')),
        !preview && r.episode?el('span',{},r.episode.date+' · '+r.episode.text):null))):null,
    b.wish?el('p',{},'心愿 · '+b.wish):null,
    b.timeline.length?el('details',{},el('summary',{},'前尘年谱'),
      ...b.timeline.map(e=>el('div',{class:'bio-year'},el('b',{},e.age+'岁'),el('span',{},e.text)))):null,
    rows.length?el('details',{},el('summary',{},'故人 · '+rows.length+' 人'),...rows):null,
    b.quest?el('p',{},'「'+b.quest+'」'+(past?.ending||b.story)):null,
    !preview && b.quest && !past?el('small',{},'可在出生地的九州榜查看旧事委托。'):null);
  return el('section',{class:'bio-record'},
    el('b',{},b.clan+' · '+b.temper+' · '+vowDetail(b.vow)),
    el('p',{},'立志时 · '+b.effect),
    el('details',{open:preview},el('summary',{},'前尘年谱 · 修行 '+b.elapsed+' 年'),
      ...b.timeline.map(e=>el('div',{class:'bio-year'},el('b',{},e.age+'岁'),el('span',{},e.text)))),
    el('details',{},el('summary',{},'故人与家门 · '+rows.length+' 人'),...rows,
      b.departed.length?el('p',{},'故去 · '+b.departed.join('、')):null),
    el('p',{},'「'+b.quest+'」'+(past?past.ending:b.story)),
    el('small',{},state.chronicles?.heirloom?'家门旧事已了。':'在'+b.zone+'的任务簿 → 九州榜查看'+(past?'「经年故物」':'旧事委托'))
  );
}

