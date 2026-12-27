import {stoneText} from '../game/mythic.js';
import { runeRecipes } from '../game/runes.js';
import { runeRoom } from './runes.js';
import { forgeRoom } from './forge.js';
import { danRoom } from './alchemy.js';
import { grades as pillGrades, formulas, furnace, pillDef } from '../game/alchemy.js';
import { el } from '../util/dom.js';
import { CRAFT_RECIPES, craftItem, craftOdds, maxCraftTimes } from '../game/economy.js';
import { countItem } from '../game/state.js';
import { EQUIP_QUALITIES, EQUIP_QUALITY_ORDER, getItemDef } from '../game/stats.js';
import { artInfo } from '../game/proficiency.js';

const arts = { alchemy: '炼丹', forge: '炼器', talisman: '画符' };
const recipesFor = (state,kind) => [...runeRecipes(state),...formulas(state).reverse(),...CRAFT_RECIPES].filter(r => r.kind === kind);
const recordFor = (state, r) => state.player.craftBook?.[r.id];
const row = (...children) => el('div', { class: 'atelier-row' }, ...children);
const note = text => el('div', { class: 'atelier-note' }, text);
const button = (text, onclick, active = false) => el('button', {
  class: active ? 'ghost selected' : 'ghost', onclick, 'aria-pressed': String(active)
}, text);

export function workshopDoors(state, open) {
  const all = [...runeRecipes(state),...formulas(state),...CRAFT_RECIPES];
  const book = state.player.craftBook;
  return el('section', { class: 'atelier' },
    row(el('strong', {}, '百艺工坊'), note(`已制 ${all.filter(r => book?.[r.id]).length} / ${all.length} 方`)),
    row(...Object.entries(arts).map(([kind, name]) => {
      const recipes = recipesFor(state,kind);
      return el('button', { class: 'atelier-door', onclick: () => open?.(kind) },
        el('strong', {}, name), note(artInfo(state.player.proficiency?.[kind]).levelName),
        el('small', {}, `${recipes.filter(r => maxCraftTimes(state, r)).length} / ${recipes.length} 可制`));
    })),el('button',{class:'ghost',onclick:()=>open?.('guild')},'百艺问道 · 委托、传承、大会与店铺'));
}

export function workshop(state, kind, selection, changed, switchMode) {
  const root = el('section', { class: 'atelier' });
  const dan = kind === 'alchemy';
  const recipes = recipesFor(state,kind).map(r=>dan?furnace(state,r,selection.manual).recipe:r);
  const order = dan ? Object.keys(pillGrades) : EQUIP_QUALITY_ORDER;
  const gradeName = q => dan ? pillGrades[q][0] : EQUIP_QUALITIES[q].name;
  const info = artInfo(state.player.proficiency?.[kind]);
  const show = () => root.replaceWith(workshop(state, kind, selection, changed, switchMode));
  const odds = Object.entries(dan ? furnace(state,recipes[0],selection.manual).odds : craftOdds(state,kind)).filter(([,v])=>v>0).map(([grade, chance]) =>
    gradeName(grade) + ' ' + Number((chance * 100).toFixed(1)) + '%');
  const known = recipes.filter(r => recordFor(state, r)).length;
  root.append(el('button',{class:'ghost small',onclick:()=>{selection.result='';switchMode('guild');}},'百艺问道 · 委托与经营'));
  root.append(
    row(...Object.entries(arts).map(([key, name]) => button(name, () => {
      if (key === kind) return;
      Object.assign(selection, { times: 1, filter: '全部', result: '' });
      switchMode(key);
    }, key === kind))),
    ...(kind==='talisman' ? [runeRoom(state,selection,recipes,show,changed)] : []),
    ...(kind==='forge' ? [forgeRoom(state,selection,show,changed)] : []),
    ...(dan ? [danRoom(state,selection,show,changed)] : [])
  );
  if ((kind==='talisman' && selection.runePage) || (dan && selection.edit) || (kind==='forge' && selection.forgePage)) return root;
  root.append(
    el('div', { class: 'atelier-info' },
      row(el('strong', {}, info.levelName), note('熟练度 ' + info.exp)),
      el('div', { class: 'art-track' }, el('div', { class: 'art-fill', style: 'width:' + info.percent + '%' })),
      note(info.nextName ? `距${info.nextName}还需 ${info.toNext} 点 · 每次 +1，单批最多 +6` : '已臻化境'),
      el('div', {}, odds.join(' · ')),
      !dan && note(kind === 'forge' ? '每件独立定品，品质影响装备属性。' : '按每次收成评品。上品多得 1，极品多得 2，同名成品合并。')),
    row(el('strong', {}, '配方图鉴'), note(`已制 ${known} / ${recipes.length}`)),
    row(...['全部','可制','未制'].map(f => button(f, () => {
      selection.filter = f;
      show();
    }, (selection.filter || '全部') === f))),
    row(el('span', {}, '批量'), ...[1,3,5,10].map(n => button('×' + n, () => {
      selection.times = n;
      show();
    }, selection.times === n)))
  );
  if (selection.result) root.append(el('div', { class: 'atelier-result', role: 'status' }, selection.result));
  const visible = recipes.filter(r => selection.filter === '可制' ? maxCraftTimes(state,r) > 0 :
    selection.filter === '未制' ? !recordFor(state,r) : true);
  if (!visible.length) root.append(note(selection.filter === '可制' ? '材料或灵石不足，切换「全部」查看缺口。' : '本门配方均已制过。'));
  for (const recipe of visible) {
    const record = recordFor(state, recipe);
    const best = order.findLast(q => record?.grades[q]);
    const max = maxCraftTimes(state, recipe);
    const actual = Math.min(max, selection.times);
    const cost = actual || 1;
    const needs = recipe.inputs.map(input => [getItemDef(state,input.id)?.name || input.id,
      countItem(state,input.id), input.qty * cost]);
    needs.push(['灵石', state.player.stones, recipe.stones * cost]);
    const submit = el('button', {
      class: 'primary', disabled: !actual,
      onclick: () => {
        submit.disabled = true;
        const result = craftItem(state, recipe.id, selection.times, dan ? selection.manual : null);
        selection.result = result.message;
        if (!result.ok) return show();
        const grades = order.map(q => {
          const n = result.items.filter(item => item.quality === q).length;
          return n ? gradeName(q) + ' ×' + n : '';
        }).filter(Boolean);
        selection.result = grades.join(' · ') + ' ｜ ' + result.message;
        changed();
      }
    }, actual ? arts[kind] + ' ×' + actual : '不足');
    root.append(el('article', { class: 'atelier-card', dataset: { recipe: recipe.id } },
      row(el('strong', {}, recipe.name), best ? el('span', { style: 'color:' + (EQUIP_QUALITIES[best]?.color || '#eac685') },
        '最佳 · ' + gradeName(best)) : note('未制')),
      note(recipe.desc),
      dan && el('details',{},el('summary',{},'凡品 · '+pillDef(recipe,'common').desc),
        ...order.filter(q=>q!=='common').map(q=>note(gradeName(q)+' · '+pillDef(recipe,q).desc))),
      el('div', { class: 'atelier-cost' }, ...needs.map(([name, have, need]) =>
        el('span', { class: have < need ? 'short' : '' }, `${name} ${name==='灵石'?stoneText(state.player):have}/${need}`))),
      row(note(actual ? `可制 ${max} 次 · 本批至少得 ${actual * (recipe.fixed?.qty || 1)}` : '所列为单次用量'), submit),
      record && note(`累计制作 ${record.times} 次 · 收获 ${record.total} 件`)));
  }
  return root;
}
