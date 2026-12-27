import { rankPlan, ranks, traits } from './forge.js';
import { getItemDef } from './stats.js';

export function manualSet(state,def) {
  if (!def?.volume) return null;
  const parts = new Map();
  for (const {id,qty} of state.inventory || []) {
    const other = getItemDef(state,id);
    if (qty>0 && other?.volume && other.skill?.name===def.skill.name &&
        other.volumes===def.volumes && other.legacy===def.legacy && !parts.has(other.volume)) {
      parts.set(other.volume,id);
    }
  }
  const missing = [];
  for (let i=1;i<=def.volumes;i++) if (!parts.has(i)) missing.push(i);
  return {ids:[...parts.values()],missing,text:'已集 '+parts.size+'/'+def.volumes+
    (missing.length?' · 缺第 '+missing.join('、')+' 卷':' · 可合卷研习')};
}

export function relicBond(state,id) {
  const def = getItemDef(state,id);
  if (!['treasure','natal'].includes(def?.slot)) return null;
  const bond = state.player.relicBonds?.[id];
  const level = Math.min(5,bond?.level || 0);
  const skill = def.legacy && state.player.transmissions?.[def.legacy];
  const resonating = !!(level>=3 && skill && state.player.skills.includes(skill));
  const {rank}=rankPlan(state,id);
  return {id,def,level,rank,trait:def.smith?.trait || traits[id.length%traits.length],
    trust:Math.min(100,(bond?.trust||0)+level*10),memory:bond?.memory||[],bound:!!bond,awake:level>=3,skill,resonating,
    art:def.divineArt || (/镜|盾|鼎|塔/.test(def.name)?'玄光护身':/葫芦|宝珠/.test(def.name)?'灵泉回生':'破虚一击'),
    spirit:def.spiritName || def.name+'器灵'};
}

export function bondText(b) {
  if (!b) return '';
  const legacy = b.def.legacy ? ' · '+b.def.legacy+(b.resonating?'传承共鸣':'传承') : '';
  if (!b.bound) return b.def.name+' · 未认主'+legacy;
  return b.def.name+' · '+b.art+' · 灵契 '+b.level+'/5 · '+
    (b.awake ? b.spirit+'已苏醒' : '再温养 '+(3-b.level)+' 次唤醒器灵')+legacy;
}

export function nourishRelic(state,id) {
  const b = relicBond(state,id);
  if (!b?.bound || b.level>=5) return '';
  state.player.relicBonds[id].level++;
  if(id==='heart_mirror' && state.player.traits?.includes('spirit_link')){
    state.player.lifespan+=5;
    state.player.desire=(state.player.desire??10)+1;
  }
  const after = relicBond(state,id);
  return after.def.name+'灵契升至 '+after.level+' 层。'+
    (after.level===3?'器灵「'+after.spirit+'」苏醒，催动调息缩短一回合。':'')+
    (!b.resonating && after.resonating?'上古传承「'+after.def.legacy+'」共鸣。':'');
}

export function heritageText(state) {
  const p = state.player;
  const notes = [];
  if (p.insightBonus) notes.push('悟道药力尚存，下次有效参悟额外增加 '+p.insightBonus+' 点');
  for (const slot of ['treasure','natal']) {
    const bond = relicBond(state,p.equipment?.[slot]);
    if (bond) {
      notes.push(bondText(bond));
      if (slot==='natal') notes.push(ranks[bond.rank]+(bond.def.smith?' · '+bond.def.desc:''));
      if (bond.awake) notes.push('器灵'+bond.spirit+'性情'+bond.trait+'，信赖'+bond.trust+
        '，可以主动与主人交谈。记忆：'+bond.memory.slice(-3).join('；'));
    }
  }
  const seen = new Set();
  for (const {id} of state.inventory || []) {
    const d = getItemDef(state,id);
    if (!d?.volume || seen.has(d.skill.name) || notes.length>=10) continue;
    seen.add(d.skill.name);
    notes.push(d.skill.name+(d.legacy?'（'+d.legacy+'）':'')+' '+manualSet(state,d).text);
  }
  for (const [legacy,skill] of Object.entries(p.transmissions || {}).slice(-6)) notes.push(legacy+'传承已得「'+skill+'」');
  return notes.join('；') || '暂无';
}

export function rememberSpirit(state,id,line,gain=0) {
  const bond = relicBond(state,id);
  if (!bond?.awake) return;
  const data = state.player.relicBonds[id];
  data.trust = Math.min(50,(data.trust||0)+gain);
  data.memory = [...bond.memory, String(line).slice(0,160)].slice(-6);
}
