import { el } from '../util/dom.js';
import { narrativeFields, narrativePrefs, lengthRange } from '../game/narration.js';

export function narrationSettings(initial, tokenInput) {
  const controls = {};
  const fields = Object.entries(narrativeFields).map(([key,[title,...options]]) => {
    const select = el('select', {class:'input', id:'narration-' + key},
      ...options.map(value => el('option', {value}, value)));
    controls[key] = select;
    return el('label', {class:'field'}, el('span', {}, title), select);
  });
  const words = el('input', {class:'input',type:'number',min:100,max:3000,step:50});
  const wordField = el('label', {class:'field'}, el('span', {}, '目标字数（100～3000）'), words);
  const summary = el('span',{class:'prose-summary'});
  const note = el('small', {class:'field-hint'});
  function read() {
    const values = Object.fromEntries(Object.entries(controls).map(([k,n])=>[k,n.value]));
    return narrativePrefs({...values, words:words.value});
  }
  function refresh() {
    const p = read();
    const range = lengthRange(p);
    wordField.classList.toggle('hidden',p.length !== '自定义');
    summary.textContent = [p.style,p.pace + '节奏', range ? range.join('～') + ' 字' : '预设篇幅'].join(' · ');
    const budget = Number(tokenInput.value) || 1200;
    note.textContent = range ? '正文目标约 ' + range.join('～') + ' 字，采用上方最大 Tokens 限制。' +
      (budget < range[1] * 1.6 ? '当前上限偏低，长文或结算可能被截断，可酌情调高。' : '') :
      '人称与篇幅可沿用预设。自选篇幅时采用上方最大 Tokens 限制。';
  }
  function load(raw) {
    const p = narrativePrefs(raw);
    for (const [k,node] of Object.entries(controls)) node.value=p[k];
    words.value=p.words;
    refresh();
  }
  const node = el('details', {class:'prose-options'},
    el('summary', {}, '叙事偏好', summary),
    el('div', {class:'prose-fields'}, ...fields.slice(0,3), wordField, ...fields.slice(3)),
    note,
    el('small', {class:'field-hint'}, '偏好从下次推演起生效。危险度、奇遇与感情线只影响描写。关闭行动选项后仍可自由输入。'),
    el('div',{class:'prose-actions'},
      el('button',{class:'ghost small',onclick:()=>load({style:'凡人修仙',person:'第二人称',length:'详细',polish:'增强',pace:'慢热'})},'凡人慢热'),
      el('button',{class:'ghost small',onclick:()=>load({})},'恢复默认')));
  node.addEventListener('input',refresh);
  tokenInput.addEventListener('input',refresh);
  load(initial);
  return {node,read,load};
}
