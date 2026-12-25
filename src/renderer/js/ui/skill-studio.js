import { lineageText } from '../game/skill-practice.js';
import { el } from '../util/dom.js';
import { effectForSkill, getSkillDef, skillRole, skillTarget } from '../game/skills.js';
import { mechanismText } from '../game/skill-design.js';
import { skillGrade, draftNameError } from '../game/skill-workshop.js';
import { SKILL_VISUALS } from '../game/skill-visuals.js';
import { animateSkill } from './battle.js';

export const elements = { metal:'金', fire:'火', water:'水', wood:'木', thunder:'雷', ice:'冰', wind:'风', earth:'土', dark:'暗', light:'光' };
const circles = { rune:'符阵', lotus:'莲华阵', sword:'剑阵' };
const paths = { straight:'直射', arc:'弧线', rain:'天降' };
const residues = { mist:'寒雾', embers:'星火', ring:'余波' };
const field = (label, input) => el('label', { class:'dao-field' }, el('span', {}, label), input);
function select(options, value) {
  const node = el('select', { class:'input' }, ...Object.entries(options).map(([key,label]) =>
    el('option', { value:key }, label)));
  node.value = value;
  return node;
}

export function gradeBadge(def) {
  const grade = skillGrade(def);
  if (!grade) return null;
  return el('span', { class:'dao-grade', style:'color:' + grade.color,
    title:'依据基础威力、范围与附加机制评定，不额外增加伤害' }, grade.name);
}

export function designControls() {
  const options = [
    ['术法类型', ['剑法','刀法','掌法','法术','秘术','神通']],
    ['五行灵属', Object.values(elements)],
    ['招式定位', ['单体爆发','群攻','控制','持续伤害','吸血','护盾','治疗','解毒']],
    ['演出风格', ['凌厉','华丽','清逸','幽冥','神圣','古朴']]
  ];
  const picks = options.map(([,items]) => select(Object.fromEntries(['随缘', ...items].map(v => [v,v])), '随缘'));
  const random = el('button', { class:'ghost small', onclick() {
    picks.forEach((node,i) => { node.selectedIndex = 1 + Math.floor(Math.random() * options[i][1].length); });
  } }, '随机搭配');
  return {
    node: el('div', { class:'dao-controls' },
      el('div', {class:'dao-row'}, el('strong', {}, '择法定意'), random),
      el('div', {class:'dao-grid'}, ...picks.map((node,i) => field(options[i][0], node)))),
    prompt: () => picks.map((node,i) => options[i][0] + '：' + node.value).join('，')
  };
}

export function skillStudio(state, original, { rename = false } = {}) {
  const effect = effectForSkill(state, original.name, original);
  const self = skillRole(original) === 'support';
  const c = original.choreography || {};
  const name = el('input', { class:'input', value:original.name, maxlength:12 });
  const desc = el('textarea', { class:'input', rows:2, maxlength:120 }, original.desc || '');
  const primary = el('input', { type:'color', value:effect.color });
  const accent = el('input', { type:'color', value:c.accent || '#fff2c9' });
  const circle = select(circles, c.circle || (self ? 'lotus' : 'rune'));
  const path = select(paths, c.path || 'straight');
  const residue = select(residues, c.residue || 'ring');
  const projectile = select({orb:'灵球',blade:'飞剑',bolt:'光弹',none:'无弹道'},effect.projectile);
  const visual = select({'':'自动匹配'}, '');
  for (const [element,label] of Object.entries(elements)) {
    const group = el('optgroup', {label:label + '属性'});
    for (const [id,meta] of Object.entries(SKILL_VISUALS)) {
      if (meta.element === element) group.append(el('option', {value:id}, meta.label));
    }
    if (group.children.length) visual.append(group);
  }
  visual.value = effect.visual || '';
  const screen = el('div', { class:'dao-screen', 'aria-hidden':'true' });
  const error = el('div', {class:'dao-error', role:'alert'});
  const title = el('strong');
  const stats = el('div', {class:'dao-summary'});
  const fields = el('div', {class:'dao-grid'},
    field('演出模组',visual), field('起手法阵',circle),
    self ? null : field('弹道形态',projectile), self ? null : field('飞行轨迹',path),
    field('命中余韵',residue), field('主色',primary), field('辅色',accent));
  let changedFx = false;
  let timer;
  const read = () => {
    const next = { ...original, name:rename ? name.value.trim() : original.name,
      desc:desc.value.trim(), effect:{ ...original.effect, color:primary.value } };
    if (visual.value) next.visual = visual.value;
    else delete next.visual;
    if (original.choreography || changedFx) {
      next.choreography = { circle:circle.value, path:path.value, residue:residue.value, accent:accent.value };
      if (!self) next.effect.projectile = projectile.value;
    }
    return next;
  };
  function play() {
    clearTimeout(timer);
    if (!screen.isConnected) return;
    const def = read();
    const arena = el('div', {class:'dao-arena'},
      ...['enemy','player'].map(side => el('div', {class:'combatant ' + side},
        el('span', {class:'combatant-avatar'}, side === 'player' ? '我' : '靶'))));
    screen.replaceChildren(arena);
    if (def.name) animateSkill(arena, def.name, true, state, def, {silent:true});
  }
  function update() {
    title.textContent = rename ? name.value : original.name;
    error.textContent = rename ? draftNameError(state, name.value.trim()) : '';
    clearTimeout(timer);
    timer = setTimeout(play, 180);
  }
  const statsFor = d => [elements[d.element] || '光', skillRole(d) === 'support' ? '自身' :
    skillTarget(d) === 'all' ? '群攻' : '单体', '威力 ' + d.active.power, '耗灵 ' + d.active.cost,
    mechanismText(d) || '冷却 ' + (d.cooldown || 0) + ' 回合'].join(' · ');
  stats.textContent = statsFor(original);
  const others = (state.player.skills || []).map(n => [n, getSkillDef(state,n)]);
  const compare = el('div', {class:'dao-summary'});
  const choices = others.filter(([n,d]) => d?.active && n !== original.name);
  const picker = select(Object.fromEntries([['','选择已习术法'], ...choices.map(([n]) => [n,n])]), '');
  picker.onchange = () => {
    const d = choices.find(([n]) => n === picker.value)?.[1];
    compare.textContent = d ? skillGrade(d).name + ' · ' + statsFor(d) : '';
  };
  const node = el('section', { class:'dao-studio' },
    el('div', { class:'dao-row' }, gradeBadge(original), title,
      el('button', {class:'ghost small', onclick:play}, '重演')),
    screen, stats, original.lineage ? el('div',{class:'dao-summary'},lineageText(original)) : null,
    choices.length ? field('对照已习术法', picker) : null, compare,
    rename ? field('术法名', name) : null, error, field('招式意境', desc), fields);
  fields.addEventListener('input', () => { changedFx = true; update(); });
  name.addEventListener('input', update);
  update();
  return { node, read, valid() {
    update();
    if (error.textContent) name.focus();
    return !error.textContent;
  }};
}
